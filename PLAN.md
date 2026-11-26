# DentFlow — Cleanup & Feature Plan

Written 2026-09-30 after a full read of every file in backend + frontend (26k lines, 12 modules).
Work top to bottom. Tick a box when the fix is done **and** its row in `TEST-CASES.md` is added.

**Severity:** `P0` security / data loss / wrong money · `P1` feature broken or wrong data · `P2` UX / edge case · `P3` cleanup

---

## 1. Where the project really is

Honest summary: **the UI looks finished, but most modules below Patients/Staff are only half wired.**
Many pages call endpoints with the wrong fields, read fields the backend never returns, or load only
the first 20 records. There were **zero automated tests**, and TypeScript `strict` was off on both sides.

*Update 2026-10-30, after Phases 0–8:* every module is cleaned; 121 backend e2e tests (jest), 7 API smoke
suites (341 checks) and 22 unit tests pass; `strict` is on in backend and frontend.

| Module | State | Worst problem |
|---|---|---|
| Auth | Works on the happy path | **P0** — `.env` JWT secrets are ignored; tokens are signed with the public `dev-access-secret`, so anyone can forge an admin token for any clinic |
| Clinic settings | Half works | Room edit and room delete are both broken; subscription is editable by the clinic |
| Patients | ✅ Cleaned | "Active" stat always 0; founding admin has no staff profile |
| Staff | ✅ Cleaned | Two ways around the "last admin" guard; deactivated staff keep access 24h |
| Appointments | ✅ Cleaned | Week/day view per chair not built yet (F2) |
| Schedule | ✅ Cleaned | — |
| Treatments catalog | ✅ Cleaned | — |
| Dental chart | ✅ Cleaned | FDI, per-surface, planned/done; mixed dentition and periodontal chart (F12) |
| Billing | ✅ Cleaned | Fiscal receipts (F10) and deposits (F4) not built |
| Reports | ✅ Cleaned | Export / commission (F11) not built |
| Dashboard | ✅ Cleaned | Activity is rebuilt from records until the audit log (F7) |
| Notifications | ✅ Cleaned | In-app only; SMS / Telegram reminders are F3 |

---

## 2. Decisions needed before we start (please answer)

| # | Question | My recommendation |
|---|---|---|
| D1 | Tooth numbering | **FDI** (11–48 adult, 51–85 child) — it is the standard in Armenia/Russia. Current US numbering needs a migration |
| D2 | Money storage | Store **integer amounts** (AMD has no minor unit; USD/RUB in cents). Fixes rounding bugs forever |
| D3 | Multi-currency | **One currency per clinic** for now (from clinic settings). Invoices/payments must match it. Reports never sum different currencies |
| D4 | Patient email unique per clinic? | **Drop the unique rule**, keep a warning — families share one email for their kids |
| D5 | Role matrix | See §5. Needs your yes/no per row |
| D6 | Adult ↔ pediatric chart | Keep a **snapshot** of the old chart instead of deleting it (later: mixed dentition) |

---

## 3. Cleanup order — module by module

Why this order: Phase 0 builds the shared pieces every later module needs (tenant check, timezone,
patient picker, error toasts, role gating). Billing comes after the chart because invoices must be
built from treatment entries. Reports come after billing because they read billing data.

### Phase 0 — Foundation (cross-cutting, must go first) — ✅ done 2026-10-28, branch `fix/phase-0-foundation`

- [x] **P0** JWT config read lazily after `.env`; startup refuses weak/missing/identical secrets when `MODE=PROD` (`config/jwt.config.ts`)
- [x] **P0** `ClinicRefsService` (`common/clinic-refs`) — every body id checked against the caller's clinic in appointments (create/update/recurring), billing (invoice create/update), dental records (entry + first chart creation). Archived/deceased patients can't be booked or billed
- [x] **P1** Exception filter: Mongoose `ValidationError`/`CastError`/`E11000`/`BSONError` → 400/409 with a `code`; every status gets a fallback `code`
- [x] **P2** `ParseObjectIdPipe` on every `:id` param (18 routes added)
- [x] **P1** AuthGuard re-reads the user each request: deactivated, demoted or moved users lose access immediately. Access TTL default 15 min. Dropped the second `access-token` header channel
- [x] **P1** axios: one shared refresh for parallel 401s; no refresh/redirect for `/auth/*` (login errors now readable)
- [x] **P1** `ProtectedRoute` loads profile + clinic after reload, with a retry screen instead of an endless spinner
- [x] **P1** Toasts are event-based (`store/http/toasts.ts`): no re-fired old toasts, load errors stay for the page to render, every saga error translated via `apiErrorMessage` (52 new keys × 3 languages), success toasts for treatments/billing/settings
- [x] **P1** Role gating: `utils/permissions.ts` (mirrors backend `@Roles`), `usePermission()`, `RequirePermission` route guard, sidebar filter. Reports + Settings gated. *Button-level gating is done per module in its phase.*
- [x] **P1** Timezone: backend `common/utils/clinic-time.util.ts` (+ 8 unit tests, DST-safe); frontend `utils/dates.ts` replaces 7 UTC "today" bugs. *Backend queries switch to it module by module.*
- [x] **P1** `<PatientPicker>` (server-side search, archived/deceased disabled) in the appointment and invoice forms
- [x] **P1** Login: password checked before "deactivated" (no account enumeration); translated codes `invalidCredentials` / `accountDeactivated` / `accountEmailTaken`
- [x] **P1** `seed.ts`: real schemas and collections, replaces only its own demo clinic, refuses `MODE=PROD`
- [x] **P3** Production Dockerfile (multi-stage, `node dist/main`, non-root) + `.dockerignore`; compose keeps watch mode via `target: build`
- [x] Treatments search regex escaped (was a 500 / ReDoS) — shared `escapeRegex`, `errorBody` moved to `common/utils`
- [ ] **Not verified at runtime yet** — needs a MongoDB to boot against (see TEST-CASES §12)
- [ ] ~~One shared `Currency` enum~~ → moved to Phase 5 (billing owns it)

### Phase 1 — Auth & Clinic settings — ✅ done 2026-10-28 (same branch, not committed yet)

- [x] **P1** Register creates the founder's `UserProfile` + startup backfill for existing founders (`AuthService.onModuleInit`)
- [x] **P1** Register cleans up clinic/user/profile on failure; duplicate race → 409 `accountEmailTaken`; seeds the default treatment catalogue
- [x] **P1** Rate limits (`@nestjs/throttler` v4, per IP, auth routes only) + per-account lockout (5 wrong passwords → 15 min, `accountLocked`)
- [x] **P1** Per-device sessions (`auth_sessions`, SHA-256 hashed refresh tokens, rotation with reuse detection + 30 s two-tab grace, max 10 per user). Guard rejects revoked sessions. Legacy plaintext `refreshToken` fields removed at startup
- [x] **P1** Logout revokes only this device; new "Sign out of all devices"
- [x] **P1** `subscription` removed from the clinic update DTO
- [x] **P1** Settings: empty email/phone accepted (clears the field); phone validated + normalised
- [x] **P1** Settings: room edit (PATCH) and deactivate/reactivate (were calling create / delete-template)
- [x] **P2** One password policy (8–72) shared by register, staff create, change, reset; login form no longer blocks old short passwords
- [x] **P2** Working hours: HH:mm, open days end after start, no duplicate days (server + inline in the form); IANA timezone validated; full timezone list
- [x] **P2** Dark-mode switch removed from Settings (theme and UI language are per user, in the header); "Appearance" → "Language & currency" with clinic defaults only
- [x] **P2** Hardcoded English labels replaced; template table shows translated type/channel
- [x] **P2** Settings never renders forms without the real clinic (load error → retry), so Save can't overwrite real hours with defaults
- [x] **P2** "Forgot password?" explains to ask the admin (self-service email reset = F9)
- [x] **NEW** Change password (self, signs out other devices) and admin "Reset password" on the staff page (signs the member out everywhere, clears lockout)
- [x] **P2** `ClinicGuard` enforces `Clinic.isActive` (60 s cache) → `clinicInactive`
- [x] **P3** `useHttpState` callbacks stable (`useCallback`)
- [x] **P0 (found while testing)** Every schema reference (`clinicId`, `patientId`, … 40 fields) was declared `type: Types.ObjectId`, which @nestjs/mongoose 9 + Mongoose 7 silently turn into `Mixed`: nothing was cast, API-written docs stored string ids, seeded/old docs ObjectIds, and each query only matched one kind. Schemas now use `Schema.Types.ObjectId`; one-off startup repair `common/migrations/objectid-repair.service.ts` converts stored strings (recorded in `migrations`)
- [x] **P1** Patient stats aggregate cast fixed ("Active" was always 0)
- [x] **P1** Refresh tokens get a `jti` — two issued in the same second were identical, defeating rotation
- [x] **P2** Error filter passes message parameters (e.g. lockout `minutes`)
- [x] **P2** Layout: `minWidth: 0` on `<main>` — every page scrolled sideways at ~1024 px
- [x] Verified end-to-end on local MongoDB: 57 API checks (scratchpad `smoke.mjs`) + browser pass of login, settings, rooms, change password, patient picker
- [ ] Deploy note: everyone signs in once after this ships (old tokens have no session id)
- [ ] PROD: create the TTL index by hand — `db.auth_sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })` (autoIndex is off in PROD); set `TRUST_PROXY=1` behind the load balancer

### Phase 2 — Patients & Staff — ✅ done 2026-10-28 (not committed yet)

- [x] **P1** Patient stats aggregate cast (done in Phase 1)
- [x] **P1** `isActive` removed from `PATCH /users/:id` (only `/status`, with its guards); `null` on required fields rejected (`IsOptionalNotNull`) for staff and patients
- [x] **P2** Startup fixes run once per database (`common/migrations/run-once.ts`, `migrations` collection): patient status backfill, phone normalisation (now also emergency phones, bulk write, logs ids not numbers), appointment dentist repoint, founder backfill, token cleanup
- [x] **P2** New staff start with the clinic's opening hours
- [x] **P2** Specialization: backend `@IsIn` the same 8 values as the UI; legacy free text still shown in the select
- [x] **P2** Multi-word search ("Armen Hakobyan"); `_id` sort tie-breaker
- [x] **P2** Duplicate check: `GET /patients/duplicates` — exact name + birth date, phone or email; opens matches in a new tab; excludes the patient being edited
- [x] **D4** Patient email no longer unique (families); index dropped by a one-off migration
- [x] **P2** List pages keep the search box mounted while loading (patients, staff)
- [x] **P2** Emergency phone without a name / policy without a provider → inline error instead of silently dropped
- [x] **P2** Archive/deceased patient or deactivate dentist: dialog shows upcoming appointments and can cancel them (`UpcomingAppointmentsService`)
- [x] **D5 (patients)** Roles: assistants read only; receptionists edit demographics but not medical history (403 `medicalHistoryForbidden`, fields read-only in the form) or status; buttons hidden per role on patient and staff pages
- [x] **P3** `PatientCreatePage` + `PatientEditPage` → one `PatientEditor` (1 271 → 755 lines); status removed from the edit form (audited dialog only)
- [x] **P3** `PatientDetailPage`: profile tab → `PatientProfileTab`, status → shared `PatientStatusDialog` (1 402 → ~900 lines). Chart / appointments / billing tabs are extracted in Phases 4 / 3 / 5, where they are rewritten anyway
- [x] **P3** `DELETE /patients/:id` and `/restore` removed (deceased → inactive bug); `updateStatus` conditional on the status read (409 `patientStatusChanged`)
- [x] **P3** "New this month" in the clinic timezone (`ClinicRefsService.timezoneOf`)
- [x] **P3** Photo/avatar limit 150k chars with explicit 300 kb body limit (was an unreachable 2 MB and a bare 413); avatar format validated; staff phones normalised
- [x] **P3** Dead code removed (`formatPhone`, `deleteStaff`, `PATIENT_STATUS_COLORS`, `PaginatedResponse`); `StatusChip` `sx` merge; `EmptyState` action icon; `PageHeader` wraps; emergency-contact label; formatted staff phone
- [ ] Deferred: one login per person across clinics (auth email is global) — needs a membership model (not part of F13, which added platform admins without a clinic)
- [x] Verified on local MongoDB: 33 new API checks (`smoke2.mjs`) + Phase 0/1 suite; browser: duplicate warning, status dialog with appointment count

### Phase 3 — Appointments & Schedule — ✅ done 2026-10-28 (not committed yet)

- [x] **P0** Body ids verified against the clinic (Phase 0 helper, now inside one `assertRefs`)
- [x] **P1** Calendar returns the list shape (`startTime`, populated `patientId`…) with an overlap range; cancelled hidden unless asked
- [x] **P1** List: date range / dentist / patient / status / page on the server, `limit` ≤ 100, stable sort
- [x] **P1** Status: validated DTO + transition table (`TRANSITIONS`); completed is final; in progress / completed / no-show only once the visit has started (30 min grace); rebooking a cancelled / no-show re-checks the slot; conditional update against concurrent clicks
- [x] **P1** Booking rules (`ScheduleService.assertDentistAvailable` + `findClash`): dentist, room **and** patient overlaps; blocked time never overridable; dentist's working hours (fallback: clinic hours) with an explicit "book anyway" override
- [x] **P1** Double booking under concurrency: post-insert recheck, the later document yields (3 parallel requests → exactly 1 booking)
- [x] **P1** Availability and "today" in the clinic timezone; empty intervals dropped (no free slot past closing)
- [x] **P1** Recurring series: generated on the clinic calendar (same local time, month-end clamped), max 52 / one year, `seriesId`, skipped dates returned with a reason code, "cancel this and following"
- [x] **P1** Detail page: never shows the previous appointment; error / not-found state; response of every action replaces the view
- [x] **P2** `treatmentIds` from the catalogue (duration follows), no hardcoded English title (`title` optional, label derived)
- [x] **P2** One populate list everywhere (room / treatments no longer lost after a status change)
- [x] **P2** Status chip keys (`in_progress` / `no_show`) via `statusKey`
- [x] **P2** Structured cancel reasons + note + who/when; system reasons when a patient / dentist leaves
- [x] **P2** Blocked times: overlap range (multi-day vacations shown), roles (dentists: own time only, assistants: view), confirm delete, warning when a block covers booked visits; `isRecurring` removed (never implemented)
- [x] **P2** Rooms: unique name per clinic (409 `roomNameTaken`), buttons gated, Save disabled while saving
- [x] **P2** Patient page appointments tab → `PatientAppointmentsTab` with its own store slice, pagination and "Book appointment"
- [x] **P2** Walk-ins: scheduled → in progress / completed allowed; reschedule dialog (shared `AppointmentFormDialog`)
- [x] **P3** `status` / recurring fields removed from the create DTO; `CancelAppointmentDto`; patient fixed on update
- [x] **UX** Booking dialog: free-time chips from the availability API, treatments autocomplete, duration presets, repeat; month title in the UI language
- [x] Verified on local MongoDB: 48 booking-rule checks (`smoke3.mjs`) + browser (calendar, booking dialog with free time, detail actions, cancel dialog)
- [ ] Not built yet (feature list): week / day view per chair with drag-to-reschedule (F2), reminders (F3), waitlist, buffer time between visits

### Phase 4 — Treatments catalog & Dental chart — ✅ done 2026-10-29 (not committed yet)

- [x] **P0** `setChartType` no longer wipes anything (D6): the current teeth go to `archivedCharts`, switching back restores them; `@Roles(admin, dentist)`
- [x] **P0** Dentist / treatment / appointment ids checked against the clinic (Phase 0 helper; catalogue defaults via `ClinicRefsService.getTreatment`)
- [x] **P1** `@Roles(super_admin, clinic_admin, dentist)` on every chart and entry write (`CHART_EDITORS`); receptionist / assistant view only, UI shows "View only"
- [x] **P1** Odontogram rewritten (`components/dental/`): FDI rows as the dentist faces the patient (lower arch no longer mirrored), five-part surface diagram per tooth
- [x] **P1 / D1** FDI numbering (`tooth-numbering.ts`, 5 unit tests); one-off migration converts charts, tooth history and entries from Universal (`2026-10-dental-fdi-numbering`, idempotent per document)
- [x] **P1** Per-surface findings: `surfaces: [{ surface, status: decayed / filled / sealant }]`; old surface lists migrated (decayed tooth → caries, otherwise filling). Paint-brush surface editor in the drawer
- [x] **P1** Entries are `planned` or `done`; done applies `resultStatus` to the chart (filling turns the treated surfaces from caries to filling, extraction → missing, crown/implant clear surfaces). `PATCH …/treatment-entry/:id/complete`; chart is updated before the entry is stored / the entry is rolled back if the chart save fails
- [x] **P1** `teeth: number[]` — none (exam, X-ray, cleaning), one, or several (bridge); any FDI tooth, mixed dentition allowed
- [x] **P1** Chart tab checks `chart.patientId` (no previous patient's teeth); create-chart race reads the winner instead of a 500
- [x] **P1** Catalogue: server-side search / category / active filter / pages (20/50/100, `limit` ≤ 100); real total; `PATCH /treatments/:id/reactivate`
- [x] **P1** Pickers load active items only (`GET_ACTIVE_TREATMENTS`); search regex escaped (Phase 0)
- [x] **P2** Entries record `createdBy`, `completedBy`; void (`PATCH …/void`, reason ≥ 3) instead of delete, hidden unless "Show voided"; tooth history shows who changed it and "via treatment"
- [x] **P2** Concurrent chart edits: optimistic concurrency, reload + re-apply up to 5 times (different teeth both survive), then 409 `chartChanged` and the UI reloads the chart. `VersionError` → 409 `recordChanged` globally
- [x] **P2** Unique catalogue code per clinic (partial unique index, upper-cased, 409 `treatmentCodeTaken`); existing duplicates renamed `-2`, `-3` by migration. Seed URL fixed (`/treatments/seed-defaults`) + "Add the standard catalogue" on an empty catalogue
- [x] **P2** Names shown in the UI language (`localizedTreatmentName`, also `references.treatmentName`); empty optional fields clear on edit; dialog stays open until the server accepts
- [x] **P2** Odontogram: every tooth a keyboard button with a spoken label, focus ring, theme colours (dark mode), distinct colours + letter marks (not colour alone)
- [x] **P2** Patient "Treatments" tab (`PatientTreatmentsTab`): plan + record, filters, pagination, mark done, void, add without a tooth
- [x] **P3** Orphan `DentalChartPage` + `/patients/:id/chart` route deleted; one copy of the maps in `utils/dental.ts`; old `Odontogram` / `ToothTreatmentForm` removed
- [x] **D5 (catalogue)** Only the clinic admin edits the catalogue (dentists could before) — `CATALOG_EDITORS`
- [x] **NEW** Catalogue items carry `toothStatus` ("tooth becomes"), prefilled into entries; default items backfilled by code
- [x] Verified on local MongoDB: 53 checks (`test/smoke/04-dental-treatments.mjs`) + suites 01–03 + legacy-data migration + browser (FDI chart, surface editor, planned → done, treatments tab, void, catalogue, dark mode)
- [ ] Voiding an entry does not undo its chart change (by design; correct the tooth by hand). Revisit with the audit log (F7)
- [ ] Catalogue grid view dropped (table only, with search and paging)

### Phase 5 — Billing — ✅ done 2026-10-29 (not committed yet)

- [x] **P0** Patient / appointment / treatment ids checked against the clinic (Phase 0 helper); billed chart entries must be this patient's
- [x] **P0** Payment: balance check, amount and status in **one conditional update** (pipeline update, no transaction — the local Mongo is standalone; works on Atlas too). Payment insert failing puts the invoice back. 3 parallel payments on a 13 500 balance → exactly 2 accepted
- [x] **P0 / D3** One currency per clinic: invoices take the clinic's currency (another → 400 `currencyMismatch`), payments must match the invoice. Shared `Currency` enum (`common/utils/money.util.ts`) replaces five copies
- [x] **P1** Invoice number: atomic per-clinic, per-year counter (`counters` collection) → `INV-2026-00042`; 5 parallel creates → 5 unique numbers
- [x] **P1** Lifecycle draft → issued → partial / paid; `pending` migrated to `issued`; "overdue" computed (issued/partial past due date in the clinic's today) — `isOverdue` on every invoice and `status=overdue` filter. Payments need an issued invoice; zero total can't be issued
- [x] **P1** Cancel only with nothing paid (`invoiceHasPayments`), with a reason, who and when. Drafts: anyone who bills; issued: admin. Refund / void a payment (admin, `refund` or `mistake`, reason) — stays on record, balance goes back
- [x] **P1 / D5** `@Roles`: admin + receptionist bill; dentist views; assistant none (403, menu hidden); refunds and revenue admin only
- [x] **P1** Search works on the server: invoice number, patient name (multi-word, shared `patientSearchClauses`) or phone
- [x] **P1** `<PatientPicker>` in the invoice form (Phase 0); `?patientId=` pre-fills it from the patient page
- [x] **P1** Lines from the catalogue (localized name, price when in the invoice currency) or **from done treatment entries** (`GET /billing/patients/:id/unbilled-treatments`); an entry is on at most one live invoice (`TreatmentEntry.invoiceId`, claimed all-or-none, 409 `treatmentAlreadyBilled`), released when the line is removed or the invoice cancelled; a billed entry can't be voided
- [x] **P1** Line discount shown as % (was formatted as money)
- [x] **P2 / D2** Integer money in the smallest unit (dram, cents); API keeps major units; amounts finer than the currency → 400 `amountPrecision`; exact remaining balance accepted; one-off migration (`2026-10-billing-integer-money`, per-document marker) — 0.10 + 0.20 USD pays 0.30 exactly
- [x] **P2** Detail page: shows only the invoice in the URL; every action's response replaces it; dialogs close when the server says yes and show errors inline
- [x] **P2** Labels: "Full name", "Reference" (was "Amount #"), "Payments", "Unit price", "Discount %", "Received by"
- [x] **P2** Print: app chrome hidden, clinic letterhead (name, address, phone, email) printed above the invoice
- [x] **P2** Currency from the clinic (read-only in the form); appointment picker loads only the patient's (Phase 3)
- [x] **P2** Patient billing tab (`PatientBillingTab`): billed / paid / balance / overdue per currency without drafts or cancelled, unbilled treatments count, "Create invoice", paginated list
- [x] **NEW** Edit drafts (`/billing/:id/edit`), Issue button, status tabs incl. Draft / Issued / Overdue / Cancelled
- [x] Verified on local MongoDB: 53 checks (`test/smoke/05-billing.mjs`) + suites 01–04, legacy-data migration (USD decimals → cents, `pending` → `partial`), browser (invoice from treatments, totals, issue, payment, list)
- [x] **For Phase 6:** reports divide minor units back and skip voided payments (done in Phase 6)
- [ ] Not built: e-HDM fiscal receipt (F10), deposits / one payment across invoices (F4), PDF export (print-to-PDF works)

### Phase 6 — Reports & Dashboard — ✅ done 2026-10-29 (not committed yet)

- [x] **P1** Reports page rewired: range presets (this month, last month, 30 days, this year, custom), day / week / month grouping, every number from an endpoint that returns it; responses for another range are never shown
- [x] **P1** Dashboard reads the fields the backend returns: today (non-cancelled), active patients + new this month, open / overdue invoices, month revenue; upcoming appointments populated
- [x] **P1** Recent activity built from the records (new patients, bookings, treatments done, invoices issued, payments) with who and when, newest first, clickable — until the audit log (F7)
- [x] **P1** `GET /reports/dashboard` open to every role; each part only for roles that see it elsewhere (revenue: admins; invoices: billing viewers); dentists get their own appointments
- [x] **P0** Revenue in the clinic currency only (D3), minor units divided back (D2); legacy payments in another currency listed apart, never added
- [x] **P1** Date ranges are clinic days in the clinic timezone, end date included; `$dateTrunc` / `$dateToString` with timezone; periods zero-filled (`report-periods.ts`, unit-tested)
- [x] **P1** One revenue definition: **collected** = payments received in the period, not voided. Per dentist and per treatment split those payments over the invoice lines they paid (dentist from the treatment entry, else the invoice appointment), so the parts add up to the total. Invoiced and outstanding shown beside it, labelled as such
- [x] **P1 / D5** Reports: admins all; dentists their own appointments, row and treatments without money; revenue admin only. `/billing/revenue` removed (one definition, in `/reports/revenue`)
- [x] **P2** `ReportQueryDto`: `YYYY-MM-DD` dates (defaults: 1st of this month → today), `groupBy`; start after end → 400 `invalidDateRange`; > 400 periods or 10 years → 400 `reportRangeTooLong`
- [x] **P3** `getPatientStats` filter used (new patients in the range); unused `/billing/invoices/overdue` removed (the list's `status=overdue` replaces it)
- [x] Staff → Performance tab reads the new report (this year; collected for admins); shown to a dentist on their own profile only
- [x] Verified on local MongoDB: 57 checks (`test/smoke/06-reports-dashboard.mjs`) + suites 01–05, browser (admin dashboard and reports, grouping and presets, dentist views)
- [ ] Not built: CSV / Excel export and dentist commission (F11), daily cash report (F5), comparison with the previous period
- [ ] Mobile: the sidebar is a permanent drawer and covers the page on phones (all pages, pre-existing)

### Phase 7 — Notifications — ✅ done 2026-10-29 (not committed yet)

- [x] **P1** Notifications are created — always to staff, never to the person who acted, never to inactive or other-clinic users, and a failure never breaks the action (`NotificationsService.notify`):
  - booked (one per series, with its count), moved (old → new time), dentist changed (both dentists), confirmed, cancelled (with reason) → the dentist
  - patient archived / deceased with visits cancelled → each affected dentist, once, with the count
  - dentist deactivated with visits cancelled → admins and receptionists ("patients to call")
  - payment received → admins; payment refunded / voided → the cashier who took it
- [x] **P1** Typed notifications store `type` + `data` (patient, time, amount, count, reason…) and who did it; the app words them in the reader's language. Old free-text ones still show as stored
- [x] **P1** Read, mark-read, delete only touch the caller's own notifications (`recipientId`); anyone else's → 404 `notificationNotFound`
- [x] **P2** `isRead=false` returns unread only (query strings were cast with `Boolean("false") === true`); `isRead=maybe` → 400
- [x] **P2** Header bell: real unread count, refreshed every minute while the tab is visible and when the user comes back; polling errors are silent
- [x] **P2** Page: All / Unread tabs, pages of 20, click marks read and opens the appointment / invoice / patient, delete with confirmation, "Delete read", "Mark all read"; mark-read updates the row in place
- [x] Notifications expire after 180 days (TTL index); `CreateNotificationDto` removed (nothing posts notifications)
- [x] Verified on local MongoDB: 39 checks (`test/smoke/07-notifications.mjs`) + suites 01–06, browser (bell, page, open, delete read)
- [ ] Not built: patient reminders by SMS / Telegram (F3), overdue-invoice and tomorrow's-diary digests (need a scheduled job), per-user notification settings, live push (polling only)

### Phase 8 — Safety net — ✅ done 2026-10-30 (not committed yet)

- [x] Backend e2e tests (`npm run test:e2e`, `test/e2e/`): the real app (`src/app.setup.ts`, shared with `main.ts`) on a random port against a throwaway local database per file, dropped afterwards; refuses any non-local Mongo. 121 tests:
  - auth/refresh (14): forged/expired/wrong-secret tokens, stale role, rotation and reuse detection, parallel refresh, logout / logout-all, change password, deactivation, demotion, lockout, register rate limit
  - tenant isolation (69): clinic B reads, changes or references none of clinic A's records by id in the URL or the body, and nothing of A's appears in B's lists and reports
  - payments (13): parallel payments never overpay, parallel voids, pay vs void, pay vs cancel, edit vs issue, invoice status lifecycle, roles, invoice numbers
  - appointments (21): dentist / room / patient clashes, blocked time, hours, six-way booking race, move races, series, the full status lifecycle and its races
  - patients (4): shared family email, archive + cancel upcoming, status race, 404 for unknown patients
- [x] **P1** Bugs the tests found, fixed:
  - Three tabs refreshing with one token at once forked the session: the third looked like a stolen token and the session was revoked (everyone signed out). Inside the 30 s grace window the previous token now gets the token its rotation issued (kept AES-GCM-encrypted on the session for that window), so all tabs converge on one token
  - Moving an appointment, or restoring a cancelled one, only checked the slot *before* writing: two moves (or a move and a new booking) into one slot both succeeded. The write is now re-checked afterwards and rolled back on a clash, like new bookings already were
  - An appointment edit didn't re-check status or time when writing: it could move an appointment cancelled meanwhile, or undo a reschedule made between read and write → `409 appointmentChanged`
  - The patient email unique index was still declared in the schema, so autoIndex rebuilt it on every fresh database after the Phase 2 migration had run: siblings sharing a parent's email got `409 duplicateValue` on new installs. Declaration removed; a second one-off migration drops it where it was rebuilt
  - Four per-patient reads (`/patients/:id/upcoming-appointments`, billing summary, unbilled treatments, treatment history) answered 200 with empty data for an unknown or other-clinic patient; now `404 patientNotFound` like the rest (no data was exposed)
- [x] TypeScript `strict` on in both projects (backend keeps `strictPropertyInitialization` off: DTOs and schemas are filled by decorators). Backend: 7 fixes; frontend: 34 saga `yield`s typed as `AxiosResponse`
- [x] Checklist run in hy / ru / en (see TEST-CASES §21): translation audit (keys in code and all enum-driven keys exist in all three languages, no placeholder mismatches, every backend error code translated, no hard-coded English in JSX), and a browser walk of all 18 routes and their 27 tabs in each language — no raw keys, no `undefined` / `NaN` / `Invalid Date`, no console errors
- [x] Smoke suite fixes: 01 expects the new rotation behaviour; 02 no longer fails when "in 9 days" falls on a weekend
- [ ] Not done: the 323 manual rows were not each clicked through by hand — API behaviour is covered by e2e + smoke, the UI-only rows (dialog details, toasts, layout) still need a person; 177 explicit `any` remain in the frontend (mostly saga `action: any`); the backend has no ESLint config

---

## 4. New features (after cleanup), in priority order

| # | Feature | Why |
|---|---|---|
| F1 | ✅ Treatment plan (planned → accepted → done) with printable estimate — built 2026-11-12, see below | Core dental workflow; drives billing |
| F2 | ✅ Week / day calendar per dentist or chair, drag-to-reschedule, slot picker from availability — built 2026-11-12, see below | Reception works in day view |
| F3 | ✅ Appointment reminders (SMS / Telegram) using existing templates — built 2026-11-12, see below | #1 no-show reducer |
| F4 | ✅ Patient account: running balance, prepayment, one payment across invoices — built 2026-11-12, see below | Real clinics take deposits |
| F5 | ✅ Daily cash report (Z-report) by method and cashier; debtors list — built 2026-11-12, see below | End-of-day routine |
| F6 | ✅ X-rays / documents per patient and per tooth (file store, not base64) — built 2026-11-12, see below | Every clinic needs it |
| F7 | ✅ Audit log: who changed what (patient data, chart, payments, settings) — built 2026-11-12, see below | Medical + money data |
| F8 | ✅ Guardian / family links for children — built 2026-11-13, see below | Pediatric patients |
| F9 | ✅ Password reset by email, 2FA for admins, "log out everywhere" — built 2026-11-15, see below | Security basics |
| F10 | ✅ e-HDM fiscal receipt (Armenia) — manual recording built 2026-11-15, see below | Legal requirement for cash |
| F11 | ✅ Export reports to Excel/CSV; dentist commission from collected revenue — built 2026-11-15, see below | Owners ask for it |
| F12 | ✅ Periodontal chart, mixed dentition — built 2026-11-16, see below | Specialist clinics |
| F13 | ✅ Platform super-admin (list clinics, support) — built 2026-11-16, see below | Needed to run the SaaS |
| F14 | ✅ Appointment editing, quick new patient, "Arrived" status — built 2026-11-21, see below | Reception can't fix a booking or book a new caller |
| F15 | ✅ Visit panel: chart, work done today, clinical note, finish → bill — built 2026-11-23, see below | Visit, chart and invoice are not one flow |
| F16 | ✅ Invoices from unbilled work across visits — built 2026-11-23, see below | One invoice per visit only |
| F17 | ✅ Quick fixes: plan price × teeth, raw codes, typos and wording, Monday-first week, empty settings tab, own activity — built 2026-11-25, see below | Small things that look unfinished |
| F18 | ✅ Tables and phone layout: actions never cut off, cards on phones — built 2026-11-25, see below | Actions hidden behind sideways scrolling |
| F19 | ✅ Treatments in the clinic's language, Armenian default catalog with numbered codes, the clinic's own categories, price per tooth / jaw / visit — built 2026-11-26, see below | English name required, US codes |
| F20 | ✅ Chart: planned work always in a plan, tooth drawings, several teeth at once, new states and marks, ICD-10 diagnoses — built 2026-11-26, see below | Two "planned" lists; abstract squares |
| F21 | ✅ Patient card (balance, next / last visit, treating dentist, quick actions) and patient list (age, balance, next visit, filters: debt, recall, birthday, dentist; admin export) — built 2026-11-26, see below | Reception works from the card |
| F22 | ✅ Invoices (whole-invoice discount, teeth column, number prefix, sent by email / private link) and clinic setup (logo, legal name, ՀՎՀՀ, bank on printed documents; staff invite links; clinic break and closed days; setup checklist) — built 2026-11-27, see below | Documents and onboarding |

### F1 — Treatment plans — ✅ built 2026-11-12, branch `feat/f1-treatment-plans`

Decisions (agreed 2026-11-12): several plans per patient (options); optional stages; acceptance per item; dentists and admins build and price plans, reception also records the patient's answer, assistants view.

- [x] **Model.** `TreatmentPlan` (title, responsible dentist, status, clinic currency, notes, valid-until day, revision, history). Its items are the patient's planned treatment entries (`planId`, `stage`, `discount`, `planAccepted`), so they show on the chart and tooth drawer, are marked done with the usual action (which updates the chart) and are billed like any done entry
- [x] **Lifecycle.** draft → presented (estimate given, valid 30 days by default) → accepted (declined items voided and kept as "declined"; prices locked) → completed automatically when every accepted item is done. Declined and cancelled are final and take the open items off the chart; done work stays. Revise sends presented / accepted back to draft; duplicate copies any plan into a new draft (option B, or to re-offer a declined plan)
- [x] **Safety.** Every item write bumps `revision`; acceptance must name the revision the patient was shown, otherwise `409 planChanged`. Status changes are conditional updates (two people accepting at once: one wins). Items only change in a draft (`planNotEditable`)
- [x] **Money.** Per-item percent discount, rounded exactly as an invoice line rounds it; the invoice editor carries the agreed discount onto the line, so the invoice total equals the estimate (checked to the dram). Prices in the clinic currency; `100.5 AMD` refused (`amountPrecision`)
- [x] **UI.** Patient → "Treatment plans" tab (cards: status, total, discount, progress, validity; `?tab=plans` links back to it); plan page with stage groups and subtotals, add / edit / remove items (catalogue pick fills name, price and result), present, record acceptance with per-item ticks and a live total, decline / cancel with reason, revise, copy, mark done, history; printable estimate (clinic letterhead, patient, dentist, validity, items by stage, totals, notes, disclaimer, signature lines). Treatments tab links each plan item to its plan
- [x] Tests: `test/e2e/treatment-plans.e2e-spec.ts` (15); all 136 e2e and 22 unit tests pass; browser in en / hy / ru (create → items → present → accept with one declined → done → completed; invoice from the done items = estimate total; phone width)
- [ ] Not built: treatment-plan PDF (print-to-PDF works), patient e-signature, per-plan discount ("apply 10% to all"), notifications when a plan is accepted, plans in reports (acceptance rate, planned vs done revenue), adding existing loose planned entries to a plan

### F2 — Day / week schedule — ✅ built 2026-11-12, branch `feat/f2-schedule-views` (stacked on F1)

Decisions (agreed 2026-11-12): day view has a column per dentist or per room (switch); week view shows one dentist or room; drags are confirmed before saving; the booking form offers free start times for the visit length.

- [x] **Views.** Appointments page: Day / Week / Month / List (remembered per browser; Day by default). Day and week are a time grid (react-big-calendar, already a dependency, now used) in the clinic's hours ±1 h, 15-minute rows; closed hours and days shaded; the dentist's blocked time shown as hatched blocks; a current-time line; colours by status; click an appointment to open it. Week starts Monday; dates and weekdays in hy / ru / en
- [x] **Drag to reschedule.** Scheduled and confirmed appointments can be dragged to another time, another dentist's or room's column (including "No room") or resized; a dialog shows old → new time, dentist and room and asks first. The server's checks apply as usual (clash, blocked time, hours — with "Move anyway" for hours); the dentists are notified (Phase 7)
- [x] **Book from the grid.** Click (30 min) or drag over free time to open the booking form with date, start, length, dentist or room filled in
- [x] **Slot picker.** `GET /schedule/slots?dentistId&date&duration[&treatmentRoomId&patientId&excludeAppointmentId&step]` returns the start times where the visit fits: dentist's hours (clinic hours as fallback; 08:00–20:00 when none are set), outside blocked time, clear of the dentist's, the room's and the patient's bookings, not in the past. The booking / reschedule form shows them as chips (the chosen one highlighted); the time fields stay editable
- [x] **Fixes on the way.** A rescheduled appointment can now be taken out of its room (`treatmentRoomId: null`; the form used to keep the old room when "None" was chosen); the calendar API filters by room
- [x] Tests: `test/e2e/schedule-slots.e2e-spec.ts` (10); all 146 e2e and 22 unit tests pass; browser (day by dentist and by room, week by room, drag with confirm, refused drag into a blocked hour, book from a click with the slot picker, hy / ru / en, phone width)
- [ ] Not built: touch dragging on phones/tablets (the library's drag works with a mouse; on touch, open the appointment and reschedule there), dentists' own hours shading per column (the grid shades clinic hours; the slot picker and server use each dentist's hours), recurring blocked times, a waitlist, buffer time between visits, per-clinic slot step (fixed at 15 min)

### F3 — Appointment reminders — ✅ built 2026-11-12, branch `feat/f3-reminders` (stacked on F2)

Decisions (agreed 2026-11-12): Telegram first, SMS as fallback; SMS through a pluggable provider with Twilio first (plus "log only" for testing); a reminder the day before at a set time and optionally N hours before; Telegram buttons let the patient confirm or cancel.

- [x] **Engine.** A job every minute (`@nestjs/schedule`) finds due reminders per clinic: the day before from the set time (08:00–20:00, catching up if the server was down), and optionally N hours before. Never at night (21:00–08:00); never for visits booked after the reminder would have gone out; scheduled / confirmed visits only. Each reminder is logged *before* sending under a unique (appointment, rule) key, so it goes out once even with two servers or overlapping runs
- [x] **Channels.** Telegram when the patient linked it, otherwise SMS, otherwise logged as "not sent" with the reason. A patient who blocked the bot is unlinked and gets the SMS instead. Twilio adapter (REST, form-encoded); "log only" provider writes to the delivery log
- [x] **Telegram.** Each clinic connects its own bot (token checked with Telegram's getMe). Patients link once through a one-time link from their profile (copy, or send by SMS; valid 30 days); /stop unlinks. Webhook at `/api/telegram/webhook/:clinicId` with Telegram's secret header when `PUBLIC_API_URL` is set; `TELEGRAM_POLLING=1` for local development
- [x] **Answers.** "I will come" confirms the appointment; "I can't come" cancels it (reason "patient request", note "Telegram") and notifies the dentist, admins and reception; the buttons are replaced by the outcome. Only the patient's own chat can answer, and only while the visit is open and in the future
- [x] **Text.** The clinic's "appointment reminder" SMS template in the clinic language, edited in Settings → Reminders; the built-in hy / ru / en text otherwise. Placeholders {{patient}} {{date}} {{time}} {{dentist}} {{clinic}} {{address}} {{phone}} (the older {{patientName}} / {{dentistName}} work too)
- [x] **Secrets.** Bot and Twilio tokens are stored AES-GCM-encrypted with `SECRETS_KEY` (required in production) and never returned by the API; phone numbers are masked in the log
- [x] **UI.** Settings → Reminders (on/off, timing, SMS provider, Telegram bot, reminder text, test message, last 100 reminders); patient profile card (channel, opt-out, link / unlink Telegram); appointment page shows the reminders sent and the patient's answer
- [x] Tests: `test/e2e/reminders.e2e-spec.ts` (16) against a local fake Telegram / Twilio; all 162 e2e and 22 unit tests pass; browser (settings, connect bot, real cron run sending 3 SMS through the fake Twilio, appointment history, patient card, Telegram link; hy / ru / en)
- [ ] Not built: email reminders; SMS replies (one-way); a local Armenian SMS gateway (add as another adapter); retries for failed sends; per-patient language (uses the clinic language); confirmation / cancellation / payment-receipt messages (templates exist, nothing sends them yet); QR code for the Telegram link
- [ ] Deploy: set `SECRETS_KEY` and `PUBLIC_API_URL`; HTTPS is required for Telegram webhooks

### F4 — Patient account — ✅ built 2026-11-12, branch `feat/f4-patient-account` (stacked on F3)

Decisions (agreed 2026-11-12): money on account is a payment with no invoice (the patient's credit), counted as collected the day it arrives; applying it to an invoice later is not new income. One payment fills open invoices oldest first by default, amounts changeable per invoice, the rest to credit. Credit is applied on purpose ("Apply credit"), not automatically. Voiding applied credit "as a mistake" returns it to credit; refunding credit is admin only.

- [x] **Account.** `GET /billing/patients/:id/account`: owed on open invoices, credit, balance (owed − credit), open invoices oldest first, unused credit. Clinic currency only (D3)
- [x] **One payment, several invoices.** `POST /billing/patients/:id/payments` with an amount and optional per-invoice parts (`[]` = all on account). Each invoice is paid with the same conditional update as a single payment; if any part fails (balance changed meanwhile) the parts already applied are taken back and nothing is recorded (`409 invoiceBalanceChanged`). Parts share a `receiptId`; admins are notified once
- [x] **Credit.** `POST /billing/invoices/:id/apply-credit` pays an open invoice from credit, oldest first, splitting a credit when only part is used (claim from credit, then add to invoice — both conditional, undone if the invoice refuses). Voiding applied credit as a mistake returns it to credit; `PATCH /billing/patients/:id/credits/:paymentId/void` refunds unused credit (admins)
- [x] **Statement.** `GET /billing/patients/:id/statement`: invoices issued and cancelled, payments (to an invoice, on account, from credit) and voids, oldest first with a running balance that ends at the account balance
- [x] **Reports.** Money on account counts as collected; the revenue report shows how much of it is still on account; dentist performance puts it in "unassigned" so the parts still add up; dashboard and notifications link it to the patient's billing
- [x] **UI.** Patient → Billing: account card (owed / credit / balance), money on account with Refund (admins), "Take payment" / "Advance payment" dialog with an oldest-first split you can change and the part going to credit shown live, collapsible statement. Invoice page: "Apply credit (amount)"
- [x] **Fixed on the way.** A payment dated today was stored at midnight and showed before the invoices it paid; today's payments now carry the actual time, and same-moment lines list the charge first
- [x] Tests: `test/e2e/account.e2e-spec.ts` (19) — allocation, validation, advance payments, applying / splitting / returning / refunding credit, statement, reports adding up, two cashiers at once, credit spent twice at once, roles, tenancy; all 181 e2e and 22 unit tests pass; browser (take payment over two invoices with the rest to credit, apply credit from the invoice page, statement; hy)
- [ ] Not built: printed receipt for a multi-invoice payment; automatic use of credit when an invoice is issued; credit in another currency; interest / late fees; patient-facing statement print

### F5 — Day report and debtors — ✅ built 2026-11-12, branch `feat/f5-cash-report` (stacked on F4)

Decisions (agreed 2026-11-12): a day is the clinic's calendar day. Money received that day counts on it, except payments later voided as mistakes (they never happened); refunds count on the day the money went back, under whoever gave it back. Whoever takes payments may close the day; an admin may reopen it. Debtors are open invoices minus credit; age is counted from the due date, or the issue date when there is none, while "overdue" stays as on the invoice list (a due date that has passed).

- [x] **Day report.** `GET /billing/cash-report?date=`: received, refunded, net, payment count, the part on account; per method (cash / card / transfer) and per cashier; the cash that should be in the drawer (cash in − cash refunded); every payment and refund of the day (payments later refunded are marked)
- [x] **Closing the day.** `POST /billing/cash-report/close` with the cash counted: stores a snapshot (expected, counted, difference, received, refunded, count, note, who) — one per clinic day; the report flags anything dated that day that changes afterwards. `DELETE /billing/cash-report/:date/close` reopens (admins). A day cannot be closed before it starts
- [x] **Debtors.** `GET /billing/debtors?overdueOnly&minAmount&sort=amount|age`: each patient's owed, credit, net, invoice count, oldest debt and its age in calendar days, overdue flag, last payment; totals by age (≤30, 31–60, 61–90, >90 days)
- [x] **UI.** Billing gets Invoices · Day report · Debtors tabs (for those who take payments). Day report: day picker, four totals, by method, by cashier, close with counted cash (difference shown live) or the closing with reopen for admins, payments and refunds lists, print. Debtors: filters, total owed and age groups, table linking to each patient's billing
- [x] Tests: `test/e2e/cash-report.e2e-spec.ts` (14); all 195 e2e and 22 unit tests pass; browser (day of cash / card / transfer / advance / refund; close 500 short; debtors with an old overdue invoice; hy)
- [ ] Not built: per-cashier shifts / opening float; blocking payments dated into a closed day (they are flagged instead); CSV / Excel export (F11); reminders to debtors (could reuse F3)

### F6 — Patient documents and X-rays — ✅ built 2026-11-12, branch `feat/f6-documents` (stacked on F5)

Decisions (agreed 2026-11-12): files go to local disk under `UPLOAD_DIR` behind a small storage service (S3 or similar can replace it later without touching the rest), and are served only through the API with the user's token, never as public links. JPEG, PNG, WebP and PDF are shown in the browser; DICOM is accepted but download-only (open it in the X-ray software). Up to 20 MB per file (`DOCUMENTS_MAX_MB`). Every staff member may view and upload; the uploader or a dentist / admin may correct the details; dentists and admins remove, with a reason, and the file is kept. No server-side thumbnails: the browser scales the images.

- [x] **Storage.** `UPLOAD_DIR/<clinic>/<yyyy>/<mm>/<random id>`, written to a temporary file and renamed, so a half-written file never shows; the path never comes from the user's file name; SHA-256 kept with each file. The record is created after the file is stored, and the file is deleted again if that fails
- [x] **Type from the bytes.** The file's first bytes decide its type (a renamed `.exe` is refused, a PNG called `.jpg` is stored as PNG); the browser's claimed type and the name are ignored. Empty files and files over the limit are refused (`fileRequired`, `413 fileTooLarge`)
- [x] **API.** `POST /patients/:id/documents` (multipart: file, kind, title, teeth "36,37", date, notes); `GET /patients/:id/documents?kind&tooth` newest first; `GET /documents/:id`; `GET /documents/:id/file` streams it with its type, size and name; `PATCH /documents/:id`; `DELETE /documents/:id` with `{ reason }`. The storage path is never returned. Other clinics get 404 for everything
- [x] **Kinds.** X-ray, photo, consent form, referral, lab result, other; teeth as FDI numbers (`invalidTooth`)
- [x] **Removing.** Hidden from the record with who, when and why; the file stays on disk (it is part of the medical record)
- [x] **UI.** Patient → "Documents & X-rays" tab (`?tab=documents`): filter by kind and tooth, a grid of previews (images shown, PDF / DICOM as icons), upload button. Upload dialog: drop or choose one or more files, kind (guessed from the file), date, title, teeth, notes, progress; with several files a failure names the file and keeps the rest for a retry. Viewer: image (click to zoom to full size) or PDF in the page, ← / → through the list, details, download, edit, remove with a reason; full screen on phones. Tooth drawer on the chart: the tooth's files and "Add" with the tooth filled in
- [x] Tests: `test/e2e/documents.e2e-spec.ts` (7); all 202 e2e and 22 unit tests pass; browser (receptionist uploads an X-ray for 36 / 37, a PDF and a photo at once, a fake `.jpg` refused; viewer, PDF, arrows; dentist corrects a kind and title, removes with a reason; filters; tooth drawer; hy / ru / en; phone width)
- [x] **Fixed on the way.** The API client sends JSON by default, which turned the upload form into JSON; uploads now go as multipart
- [ ] Not built: DICOM viewing in the browser; server-side thumbnails (large X-rays load in full for the grid); S3 / object storage; virus scanning; a per-clinic storage quota; patient photos still base64 on the patient (could move to this store); including documents in an export
- [ ] Deploy: put `UPLOAD_DIR` on a persistent, backed-up volume (outside the container); without it, files are lost on redeploy

### F7 — Audit log — ✅ built 2026-11-12, branch `feat/f7-audit-log` (stacked on F6)

Decisions (agreed 2026-11-12): every write is logged, with old → new values for the important records; sign-ins (and failed ones) and opening patient documents are logged too, but not ordinary page views; admins see the whole clinic's log, dentists a patient's history, reception and assistants neither; entries are kept forever and cannot be edited or deleted.

- [x] **Capture.** A global interceptor logs every successful write by a signed-in user as `area.action` (e.g. `patients.update`, `billing.voidPayment`; 76 actions over 13 areas): who (account, name and role at the time), when, IP and browser, the record, the patient it belongs to, and a few identifying values (invoice number, amount and currency, reason, title…). Failed requests change nothing and are not logged. Every controller must be given an area or marked "not logged" — a unit test fails otherwise
- [x] **Old → new.** For patient details and medical history (one level into objects: `medicalHistory.allergies`), patient status, the chart (per tooth: status, surfaces, notes), appointments (time, dentist, room, status), invoices (status, total, paid — in normal units, not cents), documents, staff (role, active, hours), clinic details / hours / settings, catalogue prices, rooms, message templates and reminder settings: the record is read before and after the change and each changed field kept. Photos and secrets (bot / Twilio tokens, passwords) only say "changed"; long values are cut
- [x] **Explicit events.** Sign-in, failed sign-in (wrong password / locked / deactivated; an unknown email belongs to no clinic and is not logged), registration — logged by the auth service. A patient's "I will come" / "I can't come" in Telegram is logged with the patient as the actor. Opening a document's file is logged (`@AuditView`)
- [x] **Not logged.** Reads, token refresh, my own notifications, the Telegram webhook itself, background reminder sends (they have their own delivery log)
- [x] **Append-only.** No API to change or delete entries; the model refuses updates and deletes
- [x] **API.** `GET /audit?from&to&userId&area&patientId&before&limit` (admins; clinic days; newest first; `before` pages); `GET /patients/:id/history` (admins and dentists)
- [x] **UI.** "Audit log" in the menu for admins: filters (dates, who, area, patient), entries grouped by day with the action, the person and role, the patient (link), details and each change as old → new in the user's language (statuses, roles, tooth states, surfaces, payment methods translated), "show older". Patient → "History" tab for admins and dentists
- [x] Tests: `test/e2e/audit.e2e-spec.ts` (14) and audit checks in the reminders tests (masked token, Telegram answers); `audit.config.spec.ts` (6 unit); all 216 e2e and 28 unit tests pass; every patient-related action in the test suite is linked to its patient; browser (receptionist / dentist / admin, filters, paging, hy / ru / en, phone width)
- [ ] Not built: export of the log (CSV, F11); the dashboard's recent activity still rebuilds from records (could read the log now); logging page views of patient records; a retention period (kept forever by decision); undo from the log. (The platform-wide log came with F13.)
- [ ] Note: the log only covers changes made through the API from now on — nothing before this release, and not direct database edits or migrations

### F8 — Family links — ✅ built 2026-11-13, branch `feat/f8-family-links` (stacked on F7)

Decisions (agreed 2026-11-13): a guardian is another patient of the clinic or a contact who is not a patient (name, phone, relationship); a patient can have up to 4, one of them the main contact. While a patient is under 18, reminders go to the main guardian. Accounts stay separate, but a guardian can pay for the family in one payment. Registering someone under 18 opens a guardian section with a warning; saving without a guardian is allowed.

- [x] **Model.** `guardians` on the patient: a linked patient (`patientId`) or a contact (`name`, `phone`), a relationship (mother, father, grandparent, sibling, legal guardian, other) and `isPrimary`. Links live on the child only; a guardian's children and a child's siblings are found from them (indexed), so the two sides can never disagree. The first guardian is the main one; a new main one replaces the old; removing the main one promotes the next
- [x] **Rules.** Not yourself, not twice, no loops (a child can't become their own parent's guardian), at most 4, contacts need an Armenian phone, only patients of the same clinic; a linked guardian's name and phone are corrected on their own record (`guardianIsPatient`). A normal patient edit cannot change guardians
- [x] **API.** `GET /patients/:id/family` (guardians with the linked patient's details, children, siblings, age, under 18) for all staff; `POST /patients/:id/guardians`, `PATCH|DELETE /patients/:id/guardians/:guardianId` for those who edit patients
- [x] **Age.** Full years by calendar date in the clinic's time zone; 18 on the birthday; 29 February counts from 1 March
- [x] **Reminders.** Under 18 with a guardian, reminders (and test messages) go to the main guardian: a linked patient's Telegram, else their phone; a contact's phone (SMS). The text still names the child; the log records which guardian got it. The guardian's own Telegram may answer "I will come" / "I can't come" for the child; the audit log records the guardian as the one who answered. A deceased guardian is skipped. From 18, the patient's own channels again
- [x] **Billing.** `GET /billing/patients/:id/family-account`: the patient and the children they are the guardian of, each one's owed / credit and the totals, open invoices together oldest first. `POST /billing/patients/:id/payments` with `family: true` pays those invoices too (oldest first or split by hand): each invoice is paid on its own patient's account with `paidBy` = the guardian; the rest is the payer's credit. An ordinary payment still cannot touch a child's invoice
- [x] **UI.** New-patient form: "Parents and guardians" (asks for one under 18, warns if none, "use the guardian's phone"); they are added right after the patient is saved, which then opens the new patient's page. Profile: Family card (guardians with main contact and Telegram mark, edit / make main / remove, children with age, siblings, "under 18" chip, warning when a minor has no guardian); the reminders card says who gets a minor's reminders. Billing: Family card on a guardian with each member's balance and "Take payment for the family" (invoices labelled with whose they are). Reminder history shows "to <guardian>". Audit log: guardian changes old → new, in the user's language
- [x] Tests: `test/e2e/family.e2e-spec.ts` (14), 3 reminder tests (routing to a linked guardian's Telegram, a contact's phone, an adult's own phone, and the profile card's routing; the guardian answering; another chat refused), `age.util.spec.ts` (4); all 233 e2e and 32 unit tests pass; browser (register a child with a patient father and a contact mother, family card, father's children, family payment with the rest to credit, edit / make main, history, hy / ru / en, phone width)
- [ ] Not built: spouse / other adult links (only guardian → child); a guardian's consent signature; age-based rules for the patient's own phone (still required — "use the guardian's phone" fills it); a family payment shows on the payer's audit history, not on each child's; family discounts; one statement for the whole family; merging duplicate guardians entered as contacts who later become patients

### F9 — Account security — ✅ built 2026-11-15, branch `feat/f9-account-security` (stacked on F8)

Decisions (agreed 2026-11-15): email goes out through SMTP set on the server (any provider); without it, emails are written to the server log. Two-factor sign-in uses an authenticator app with 10 backup codes; it is required for admins (set up at the next sign-in) and optional for other staff; a browser can be trusted for 30 days. People see their signed-in devices and can sign out one; admins can sign a staff member out everywhere.

- [x] **Email.** `MailService` (nodemailer): `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`. Without `SMTP_HOST` the message is logged; outside production the last 50 are kept in memory (tests read links from there)
- [x] **Password reset.** "Forgot password?" → email → one-time link (`CLIENT_URL/reset-password?token=…`), valid 60 minutes, a newer link replaces the older; only its SHA-256 is stored. The answer is the same whether or not the email has an account. The email is in the clinic's language. A new password clears a lockout, signs out every device and forgets trusted devices
- [x] **Two-factor (TOTP).** RFC 6238 (SHA-1, 6 digits, 30 s, ±1 step), in-house and checked against the RFC test vectors; QR code from `qrcode`. The secret is sealed with `SECRETS_KEY`. Setup shows the same unconfirmed secret until the first code confirms it (so a reload or a double request can't swap it). Each code is accepted once; 10 backup codes (stored hashed, each once, case and dashes ignored), regenerable with a code. Wrong codes count toward the account lockout
- [x] **Sign-in.** A correct password returns a 10-minute challenge instead of tokens when a code is needed (`POST /auth/login/2fa`) or, for a required role without an app yet, when setup is needed (`/auth/login/2fa/setup`, `/auth/login/2fa/enable` → tokens + backup codes once). "Don't ask on this device for 30 days" stores a token in the browser (its hash on the account, at most 10); "log out everywhere", a password reset and an admin reset forget them. `TWO_FACTOR_REQUIRED_ROLES` (default `super_admin,clinic_admin`; `none` to switch off)
- [x] **Devices.** `GET /auth/sessions` (browser, IP, last used, this device), `DELETE /auth/sessions/:id` (your own only). Admins: `POST /users/:id/sign-out-everywhere`, `POST /users/:id/reset-two-factor` (lost phone; not your own)
- [x] **UI.** Login: "Forgot password?" page and the reset page; the code step (app code or backup code, trust this device) and, for admins, the setup step (QR, key to type, first code, backup codes with copy / download). Header → "Account security": two-factor on / off / new backup codes, change password, devices with "sign out" and "sign out everywhere". Staff page → "Security": sign out of all devices, reset two-factor. Audit log: every step (setup, on / off, backup codes, device signed out, reset requested / done, failed code, staff actions); never secrets or codes
- [x] **Fixed on the way.** The Armenian "Forgot password?" had a question mark at both ends
- [x] Tests: `test/e2e/account-security.e2e-spec.ts` (15), `totp.util.spec.ts` (4); all 248 e2e and 36 unit tests pass; browser (admin forced setup with QR and first code, backup codes, sign in with a backup code and trusting the device, then no code; staff security menu; forgot → email in the log → reset → sign in; optional two-factor on / off for a receptionist; hy / ru / en; phone width)
- [ ] Not built: email templates per clinic / HTML email; SMS or email codes as a second factor; passkeys / WebAuthn; "remember me" length per clinic; notifying the person by email when their password or two-factor changes; listing a staff member's devices for admins
- [ ] Deploy: set SMTP, `MAIL_FROM` and `CLIENT_URL` (the https address of the web app); `SECRETS_KEY` must stay the same or two-factor secrets can't be read (everyone would need an admin reset). Locally, admins are asked to set up two-factor at their next sign-in; set `TWO_FACTOR_REQUIRED_ROLES=none` in a developer's `.env` to skip it

### F10 — Fiscal receipts (manual) — ✅ built 2026-11-15, branch `feat/f10-fiscal-receipts` (stacked on F9)

Decision (agreed 2026-11-15): no automatic integration for now. Clinics print fiscal receipts on their own cash register (ՀԴՄ) and staff record each receipt's number against the payment; DentFlow shows which payments still have none. Just a number field and a missing list — no "what to ring up" guidance and no return-receipt tracking.

- [x] **Model.** `fiscalNumber` (+ when and by whom) on payments. One receipt covers every part of a payment spread over several invoices or put on account (same `receiptId`), so a number is set on all parts at once. Digits, letters, dashes, slashes and spaces (trimmed and collapsed), up to 40. A number already recorded on another receipt of the clinic is refused (`409 fiscalNumberUsed`)
- [x] **API.** Optional `fiscalNumber` when recording a payment (`POST /billing/invoices/:id/payments`, `POST /billing/patients/:id/payments`); `PATCH /billing/payments/:id/fiscal` `{ fiscalNumber | null }`; `GET /billing/fiscal-receipts?status=missing|recorded|all&from&to` — receipts newest first (payments grouped as one receipt; mistakes left out, refunded ones flagged) with counts. Those who take payments only (admins, reception). Changes are in the audit log (old → new)
- [x] **Day report.** Counts the day's receipts without a number (`totals.fiscalMissing`) and shows each payment's number
- [x] **UI.** Payment dialogs (invoice and patient account) have an optional "Fiscal receipt number". Invoice page: a column with the number or "Add number". Billing → "Fiscal receipts" tab: without / with a number / all, date range, add or change in place. Day report: a warning with "Fill in" that opens the list for that day
- [x] **Fixed on the way.** The invoice page's payment dialog sent today's date, so payments taken today were stored at midnight (the patient-account dialog had this fixed in F4); it now lets the server stamp the time
- [x] Tests: `test/e2e/fiscal.e2e-spec.ts` (9); all 257 e2e and 36 unit tests pass; browser (number with a payment, add later from the invoice and from the list, duplicate refused, day report warning → fill in; hy / ru / en; phone width)
- [ ] Not built: issuing receipts automatically. Research notes for when it is wanted (2026-11-15):
  - **Clinic's own ՀԴՄ device**: SRC integration spec v0.7.3 — TCP to the device on the clinic network (it checks the caller's IP), 12-byte header `D5 80 D4 B4 D5 84 00 05 <op> 00 <len>`, JSON encrypted with 3DES-ECB-PKCS7 (key = first 24 bytes of SHA-256(device password), then the session key from operator login), strictly increasing `seq`; ops include login (2), print receipt (4), return (6), X/Z reports (9). A cloud server can't reach it directly: needs a small bridge at the clinic. Reference implementation: github.com/lobotomoe/hdm-am
  - **Cloud fiscalisation**: e.g. vcr.am — REST (`X-API-Key`), `POST /api/v1/sales`, `/sales/refund`, `/prepayments`; one-time SRC certificate (CSR filed in file-online.taxservice.am); no hardware
  - Activity code for dental services in the 875-N classifier: 86.23 (confirm with the accountant, with the clinic's tax regime — VAT / turnover tax / micro-enterprise)

### F11 — Report export and dentist commission — ✅ built 2026-11-15, branch `feat/f11-export-commission` (stacked on F10)

Decisions (agreed 2026-11-15): Excel (.xlsx) and CSV; the Reports page tables are exportable (the commission tab lives on that page, so it exports too). Commission is one % per dentist (a clinic default, overridable per dentist) of the money collected for their work. Months are live until an admin approves them; approved months are frozen and later changes (refunds, voids) are settled as an adjustment in the next approved month. Admins see every dentist, a dentist sees their own.

- [x] **Export.** `POST /exports` writes the tables the page shows (headers already in the user's language) as an Excel workbook (exceljs: a sheet per table, bold frozen header, filter, number / money / % / date formats, real numbers and dates) or one CSV (UTF-8 with BOM so Excel shows Armenian, tables one after another; text that looks like a formula is prefixed with an apostrophe). Limits: 12 sheets, 40 columns, 5000 rows. Reads nothing from the database (so it can't leak data the user can't already see); not audited
- [x] **Reports page.** "Export" → Excel / CSV: summary, collected by period, by payment method, appointments, dentists (with unassigned), treatments — for the chosen dates; dentists get only their own sections
- [x] **Commission.** Same attribution as the dentist report (payments split over the invoice lines they paid; a line's dentist is the treatment's, else the appointment's). `GET /commission/rates`, `PUT /commission/rates` (admins); `GET /commission/:month` (live or approved; admins all, a dentist their own row and lines); `POST /commission/:month/approve` (ended months only), `DELETE /commission/:month/approve` (latest approved month only; gives back what it settled). Rates are frozen with the approved month. An approved month shows how much it has changed since, and the next approval settles it (each change once). Money not tied to a dentist earns nothing and is shown separately. Approvals, reopenings and rate changes are in the audit log ("Commission" area)
- [x] **UI.** Reports → "Commission" tab: month picker, status (live / not approved / approved with who and when), dentist rows (collected, rate, commission, adjustment, to pay) and totals, the work paid for (invoice, patient, line, collected, commission), Approve / Reopen and Rates (admins), Export
- [x] **Fixed on the way.** Month names via date-fns (the browser's Intl had no Armenian month names)
- [x] Tests: `test/e2e/exports.e2e-spec.ts` (4, reading the .xlsx back), `test/e2e/commission.e2e-spec.ts` (8); all 269 e2e and 36 unit tests pass; browser (export of the reports page as Excel and CSV in Armenian, rates, approve October, dentist's own view; hy / ru / en; phone width)
- [ ] Not built: billing / patients / audit exports (not chosen); commission by treatment category or fixed amounts; deducting lab or material costs; paying commission (marking it paid); PDF export

### F12 — Periodontal chart and mixed dentition — ✅ built 2026-11-16, branch `feat/f12-perio-mixed` (stacked on F11)

Decisions (agreed 2026-11-16): a mixed-dentition chart is one row of positions, each showing the primary tooth or its permanent successor; the periodontal chart is the full one (six sites a tooth: depth, recession, bleeding, pus, plaque; mobility, furcation, missing, implant); exams are kept by date, compared with the previous one and printable; dentists, admins and assistants record them (assistants often probe), everyone who sees the chart can read them, dentists and admins remove them.

- [x] **Mixed chart.** Third chart type `mixed`. A new one has the 20 primary teeth and the four first permanent molars. Switching type (any direction) archives the current chart as before and reuses, tooth by tooth, what was recorded on it, then the last chart of the target type, then a healthy tooth — an untouched default permanent chart no longer fills a child's chart with permanent teeth. `PATCH /dental-records/:patientId/erupt` `{toothNumber}`: the primary predecessor leaves the chart for `replacedTeeth` with its history (molars 6–8 are just added); `PATCH …/unerupt` undoes it (the permanent tooth is set aside, the primary one comes back; erupting again restores the same record). Both audited ("erupted: no → yes")
- [x] **Suggested type by age** for a new chart: under 6 primary, 6–12 mixed, 13+ permanent
- [x] **Periodontal exams.** Collection `perio_exams`: date (clinic day, not in the future), dentist (the recorder if a dentist; others may name one), who typed it, notes, teeth with six sites in DB B MB DL L ML order (PD 0–15, recession −5..15, bleeding, pus, plaque), mobility 0–3, furcation 0–3, missing, implant. A new exam takes the chart's teeth (permanent, primary or mixed) with missing teeth and implants already marked. `GET/POST /patients/:id/perio-exams`, `GET /perio-exams/:id` (with the previous exam and figures for both), `PUT /perio-exams/:id/teeth/:toothNumber` (one tooth, atomic — two people on different teeth don't clash), `PATCH /perio-exams/:id`, `DELETE /perio-exams/:id` (with a reason; kept). Figures: mean depth, mean attachment loss (depth + recession), % bleeding and plaque over all sites of present teeth, sites ≥ 4 and ≥ 6 mm, mobile teeth, teeth with furcation. Audited ("Periodontal chart" area), each tooth's change as `16 · Depth: 3 2 3 / 3 2 4 → …`
- [x] **UI.** Chart tab → "Dental chart | Periodontal chart". Mixed chart: primary teeth smaller with coloured numbers, dashed empty places for teeth not yet erupted; in the tooth drawer "Permanent 11 erupted", "Erupted" for an empty place, "Undo: bring back primary 51". Perio: upper jaw (buccal, palatal) and lower jaw (lingual, buccal), each tooth's sites distal → mesial on the patient's right and mesial → distal on the left; type a depth and the cursor moves on ("1" waits for 10–15; a pasted run fills several sites), arrows move, Backspace clears, Space cycles bleeding → bleeding + pus → pus and toggles plaque; tooth number → missing / implant. Saved tooth by tooth as you type. Depths 4–5 amber, 6+ red; attachment loss worked out. Compare: the previous exam's depths under each site, red / green when 2 mm deeper / shallower, figures side by side with arrows. Print: landscape, patient and exam heading, the rest of the page hidden
- [x] Tests: `test/e2e/mixed-dentition.e2e-spec.ts` (6), `test/e2e/perio.e2e-spec.ts` (9), `perio-summary.spec.ts` (2); all 284 e2e and 38 unit tests pass; browser (mixed chart for an 8-year-old, eruption and undo, empty place, perio entry by keyboard, colours, autosave, comparison, removal, history; hy / ru / en; phone width)
- [ ] Not built: a chart drawing of the gum line / attachment level (numbers only); voice entry; perio for a single quadrant or selected teeth only; per-site furcation (one grade a tooth); risk assessment (e.g. staging and grading); a reminder for the next perio recall

### F13 — Platform admin console — ✅ built 2026-11-16, branch `feat/f13-platform-admin` (stacked on F12)

Decisions (agreed 2026-11-16): support may look inside a clinic only read-only and only while one of its admins allows it, every screen logged in the clinic's own log; sign-up stays open with a 30-day trial whose end the platform admin sets; a week before the end clinic admins are warned, after it the clinic is read-only until extended; the console also helps clinic admins sign in, keeps a platform-wide log, shows usage figures and manages platform admins.

- [x] **Platform admins.** `super_admin` now means a platform admin: an account with no clinic (the user's `clinicId` is required for every other role). The first one is created on the server: `npm run platform:admin -- email First Last` prints a one-time link (24 h) to choose the password; more are added from the console (an emailed link, 24 h). Two-factor is required for them by default (F9 setting). They can't open clinic pages (403) and clinic staff can't open the console (403 `platformOnly`). Removing one signs them out; not yourself, never the last one
- [x] **Route kinds** (`common/decorators/access.decorators.ts`, checked by `ClinicGuard`): `@Platform()` console routes, `@NoClinic()` your own account (auth), `@AllowWhenReadOnly()` (auth, notifications, exports, support access), `@AllowInSupport()` (sign out, exports). Clinic state (suspended, end date, support access) is read through `ClinicStatusService`, cached a minute and cleared on every change
- [x] **Clinics.** `GET /platform/clinics` (search, state: active / trial / ending / ended / suspended) with use: staff, patients, appointments and invoices in 30 days, documents and their size, last sign-in. `GET /platform/clinics/:id` adds admins (two-factor, locked) and staff by role. `PATCH …/subscription` plan, status and last day (end of that day in the clinic's timezone; `null` no end). `POST …/suspend` (reason; everyone signed out, sign-in refused with `clinicInactive`, reminders stop) and `…/reactivate`
- [x] **Trial and end date.** A new sign-up gets `plan: trial`, 30 days. Past the last day every write is refused with `subscriptionEnded` (reads, exports, own account and support access still work); clinics without an end date (all existing ones) are never read-only. Banners: "ends on … (n days left)" for admins in the last week, "ended — read-only" for everyone
- [x] **Support views.** A clinic admin allows support for 1, 4, 24 or 72 hours (`PUT/DELETE /clinics/current/support-access`, Settings → Subscription and support, and a banner with "Turn off"). The platform admin opens a read-only view (`POST /platform/clinics/:id/support-session`): a separate access token (at most an hour, never past the permission, no refresh) in which they are a clinic admin who cannot write (`supportReadOnly`). Every screen is logged once per 10 minutes as `support.view` (section, record, patient) by "DentFlow support: name"; turning access off ends open views at once. The view lives in that browser tab only (sessionStorage) with a banner and "Exit support view"
- [x] **Helping admins sign in.** Send a clinic admin a reset link (they choose the password; we never see it); turn off their two-factor for a lost phone (signed out, lockout cleared, set up again at next sign-in)
- [x] **Logs.** Platform actions about a clinic are in that clinic's log too ("DentFlow: name", e.g. "Last day: 01.01.2027 → 15.11.2026"). `GET /platform/audit` (all / platform admins / sign-ins, one clinic) shows platform admins' actions and sign-ins, support views, and sign-ins in every clinic, with the clinic's name. Audit entries may now have no clinic (platform-level), and actors can be `platform` or `support`
- [x] **UI.** Platform admins land on `/platform`: Clinics (filters with counts, table), clinic page (subscription with +30 days / +1 year / no end, support view, suspend / reactivate, use, admins with reset link and two-factor off, details, link to the clinic's log), Platform log, Platform admins, Account security. No notifications bell; the clinic is never loaded for them
- [x] **Fixed on the way.** Dates like 2026-02-31 were accepted (`Date.parse` rolls them into March): new `isCalendarDate` used for perio exam dates and end dates. Three older e2e tests (account, audit, fiscal) took "today" in UTC and failed between midnight and 4 a.m. Yerevan time; they use the clinic's day now
- [x] Tests: `test/e2e/platform.e2e-spec.ts` (15), `isCalendarDate` unit test; all 299 e2e and 39 unit tests pass; browser (first admin from the command and its link, allowing support as a clinic admin, the read-only view and its refusal, exit, the platform log, last day in the past → clinic banners and refused change, suspension, adding an admin; en / ru / hy; phone width)
- [ ] Not built: billing the clinics (plans are labels; payment is outside DentFlow); one login across clinics; platform admin roles (all platform admins can do everything); support views of a suspended clinic; a notice to the clinic by email when its trial ends; deleting a clinic and its data

---

## 4b. Product review 2026-11-21 — backlog

A full walk of the product in Armenian as a new clinic (demo clinic «Արարատ Դենտալ» left in the dev database; logins in the git-ignored `.env.local`). Each part works, but they don't join into one visit. Phases, in order:

- **Phase 1 — visit flow** (F14–F16 below): edit appointments, quick new patient, "Arrived", the visit panel (chart, work done, clinical note, finish → bill), invoices from unbilled work of several visits.
- **Phase 2 — polish:** plan price × teeth (implant on 36 and 46 billed once — a bug); tables wider than the screen (actions cut off on staff, services, blocked times; cards on phones); chart "planned" ↔ treatment plans as one thing; treatments named in the clinic's language (English required today, US CDT codes in the default catalog); raw codes shown (`trial`, `meeting`/`vacation`/`break` in the log) and typos («Նոտաներ», «Օրոնել», «Սկսբի», «ձևանմուսներ», «Պացիենտ»/«Հիվանդ»); booking: duration from treatments, teeth, patient alerts, no data loss on Esc, no confirm on every status click; patient card: allergy alert, balance, quick actions, list columns and filters, duplicates; chart: tooth pictures, several teeth at once, more conditions, ICD-10; dentist on a new chart record = the visit's dentist; invoice: tooth and dentist per line, invoice discount, edit, send, number prefix; staff invited by link; commission per category; breaks and holidays; Monday-first week everywhere; logo, ՀՎՀՀ and bank details; empty Notifications settings tab; dentist sees only their own activity; setup checklist for a new clinic.
- **Phase 3 — Armenia:** e-HDM fiscal receipts (real); Viber reminders, a platform Telegram bot, local SMS; Idram / TelCell / ArCa QR, split payment, gift certificates; expenses and cash out.
- **Phase 4 — new modules:** prescriptions; printable consent forms; lab orders; recalls (6-month check-up); waitlist; online booking; materials stock; more reports (by dentist and service, no-shows, chair use, referral sources).

### F14 — Appointment editing, quick new patient, "Arrived" — ✅ built 2026-11-21, branch `feat/f14-appointment-editing`

Decisions (agreed 2026-11-21): free editing before the visit starts; after it starts or ends only notes and planned treatments; quick patient needs first name, last name and phone, birth date optional everywhere; a new "Arrived" status and starting a visit any time that day.

- [x] **Edit an appointment.** "Edit" on the appointment page opens the booking form filled in (it was "Reschedule", without the patient). Scheduled, confirmed or arrived: patient, dentist, chair, time, planned treatments, notes (`PATCH /appointments/:id` takes `patientId`; the new patient must be bookable and free then). Changing only the patient or chair does not ask about the dentist's hours again. Started or finished: only notes and planned treatments; the rest greyed in the form and refused by the API (`appointmentLocked`; sending unchanged values is fine). Cancelled / no-show: not editable. An emptied note is now cleared (it used to be kept)
- [x] **Names in the log.** A changed patient, dentist or chair is logged by name ("Petrosyan Ani → Avagyan Hayk"), not as ids (also for older reschedules' dentist and chair)
- [x] **Quick new patient** in the booking form: "+ New patient «typed text»" at the end of the search list → surname, name (filled from what was typed; digits go to the phone), phone, optional birth date → created and selected. A phone that is already a patient's (any format) shows them with "Use this patient". Birth date and gender are optional in the API and the full form (gender no longer preselected; both can be cleared); the profile shows "-"
- [x] **Arrived.** Status `arrived` (from scheduled / confirmed; "Undo arrival" goes back to confirmed and clears the time; an arrived patient who left can be cancelled, a no-show can't be set). `arrivedAt`, `startedAt`, `completedAt` are recorded and shown ("Arrived 02:09 · Started 02:10"). Calendar: violet with "Waiting since 02:09"; dashboard: "Waiting now" list (longest wait first, `waitingAppointments`, `today.waiting`). Arrival holds the slot like a booking. A patient's own Telegram cancel still works only on an open booking
- [x] **Start any time that day.** Arrived / in progress / completed may be set any time on the appointment's own day in the clinic's timezone (was: from 30 minutes before); a later day is refused (`appointmentNotToday`); no-show only once the booked time has come
- [x] Booking form: the length follows the treatments picked (a calendar slot only suggests one; a length picked by hand stays); Esc or a click outside a filled form asks "Discard changes?" (Keep editing / Discard)
- [x] Status buttons: only "Mark completed" and "No-show" ask "are you sure?"; the next step is the filled button; confirmed → scheduled reads "Mark as not confirmed" (was "Book again at this time")
- [x] Tests: `test/e2e/appointment-editing.e2e-spec.ts` (8); two older expectations in `appointments.e2e-spec.ts` follow the new rules; browser walk in Armenian (quick patient with the duplicate-phone warning, length from treatments, discard guard, arrived on calendar and dashboard, patient change while waiting, early start, locked edit, patient without birth date)
- [ ] Not built (F15): the visit panel over the calendar — the appointment still opens as a page. The waiting list has no sound or push notice for the dentist

### F15 — Visit panel — ✅ built 2026-11-23, branch `feat/f15-visit-panel` (stacked on F14)

Decisions (agreed 2026-11-21 and 2026-11-23): the visit happens in a side panel over the calendar; finishing shows today's work with "Create invoice now" ticked — issued when admin or reception finishes, a **draft for reception** when a dentist does; the booking's planned treatments are offered but recorded only when the dentist confirms them; a structured clinical note written by dentists, assistants and admins, changeable later with every change in the audit log; templates: clinic-wide (admins) plus each clinician's own.

- [x] **Side panel.** Clicking an appointment on the day / week grid, a month cell or a list row opens the visit on the right (full width on phones) instead of leaving the calendar; "Open as page" goes to `/appointments/:id`, which shows the same content (links from the patient's visits, the dashboard, notifications). Closing with an unsaved note asks first. Whatever changes in the panel reloads the calendar behind it
- [x] **Header:** patient (link to the card), age, phone; red allergy chips, condition and medication chips; "Owes …" / "Prepaid …" for roles that see money; date, time, dentist, chair; status buttons (Confirm, Patient arrived, Start, Finish visit, No-show, Undo arrival), Edit, Cancel
- [x] **Visit tab — work done in this visit:** the visit's done chart entries with teeth, dentist, price and "billed". **Could be done today:** the booking's planned treatments not recorded yet ("Record" opens the treatment form with it picked, the visit's dentist and day) and items of accepted plans plus loose planned chart items ("Done" completes them into this visit). "+ Add work" for anything else. Then the booking details, visit times, the visit's invoices (number, status, paid / total) and reminders
- [x] **Chart tab:** the odontogram; a tooth opens its drawer on top; a treatment recorded there joins the visit (`appointmentId`, the visit's dentist and day)
- [x] **Clinical note tab:** complaint, examination findings, diagnosis, treatment done, recommendations (`PUT /visits/:id/note`; not for cancelled / no-show visits, `visitNotHeld`); "Saved 10:32 · name"; changes logged with old → new text and shown in the patient's history. Templates: "From template" fills empty parts and adds to filled ones (never wipes text); "Save as template" (own; admins choose own or clinic); "Manage templates" removes own (admins also clinic ones) — `/note-templates`, `templateAdminsOnly`, `templateNotYours`. "Print visit record": clinic, patient, date, dentist, the note, the work done (no prices), signature lines, in its own print window
- [x] **Finish visit** (`POST /visits/:id/finish`): completes the visit (same rules as the status change) and, when ticked, bills its unbilled work in one invoice — lines "Filling (36, 37)" priced like the invoice form (own price with the plan's discount, else the catalogue's). Admin / reception: issued, then "Open invoice and take payment"; dentist: a draft ("Draft INV-… is ready for reception"). Work without a price leaves a draft. Then "Book next visit" opens the booking form for the same patient and dentist. A finished visit with unbilled work shows "Bill the work"
- [x] **API:** `GET /visits/:appointmentId` (appointment, patient alerts, balance and money only for billing viewers, work, suggestions, note, invoices); `PATCH /dental-records/:patientId/treatment-entry/:id/complete` takes `appointmentId` and `dentistId`; new collections `visit_notes` (one per appointment) and `note_templates`; audit areas `visits` and `settings` (templates)
- [x] Tests: `test/e2e/visits.e2e-spec.ts` (6); browser walk in Armenian as a dentist (panel from the calendar, alerts, start, record a booked filling on 36 with surfaces, complete an accepted plan item, chart shows 36 filled, tooth drawer over the panel, note with unsaved-close guard, template saved and listed, finish → draft invoice, book next visit, phone width)
- [ ] Not built: e-signature of the visit record; diagnosis codes (ICD-10) as a list (free text for now); reception is not notified of a new draft invoice (it is in Billing → Draft); prescriptions and consent forms (phase 4)

### F16 — Invoices from unbilled work — ✅ built 2026-11-23, branch `feat/f16-invoices-across-visits` (stacked on F15)

Decision (agreed 2026-11-21): an invoice takes any done, unbilled work of the patient from any of their visits; each line keeps its own visit, tooth and dentist; a visit can be split across invoices.

- [x] **Invoice ↔ visits.** `appointmentIds` (every visit its lines come from; old invoices migrated from `appointmentId`, which stays for the single-visit case). Each line stores its `appointmentId` and `dentistId`: a chart line takes its entry's, a typed line may name a visit of this patient (checked) and a dentist. A draft's visits follow its lines when edited
- [x] **Invoice form:** the "Visit" field is gone; after the patient is chosen, **Unbilled work** lists their done, unbilled work by visit ("Visit 22.11 · Dentist"; work without a visit last) — tick lines or a whole visit (half-ticked shows), "Add 2 · 45,000 ֏". Chart lines show their visit under the description; a typed line has a small "Visit (for the dentist's commission)" choice. `/billing/new?patientId=…&appointmentId=…` starts with that visit ticked
- [x] **Invoice page:** "Visits (2)" with links; each line shows who did it (the line's dentist, else its visit's)
- [x] **Commission** goes by line: the line's dentist, else its chart entry's, else its visit's, else the invoice's only visit's — one invoice billing two dentists' visits pays each their own lines
- [x] **Billing state of a visit:** `GET /billing/patients/:id/visit-billing` (billed / partly / unbilled); a column on the patient's visits, a chip in the visit panel (`billing` in `GET /visits/:id`, which also finds invoices by any of their visits)
- [x] **Unbilled totals:** the patient's account shows "Not billed yet (n items)" with its value next to the balance (not part of it); Debtors gets a "Not billed" column and a "Work done, not billed yet" list (`GET /billing/unbilled-work`, oldest first) with "Create invoice" per patient. Valued like the invoice form (own price less the plan discount, else the catalogue's)
- [x] Tests: `test/e2e/invoices-across-visits.e2e-spec.ts` (4); browser walk in Armenian (two visits by two dentists, one visit fully and one partly into one invoice, a typed line on a visit, invoice page with visits and dentists, patient visits with billed / partly chips, account "not billed yet", debtors list)
- [ ] Not built: invoice-level discount, VAT, editing an issued invoice (phase 2); a dentist per line chosen on chart lines (it is the entry's dentist)

### Phase 2 — polish (F17–F22), agreed 2026-11-24

Order: fixes first. Decisions: the treatment's name in the clinic's language is the main one (English and Russian optional; the default catalog rewritten in Armenian with clinic codes); the chart gets real tooth drawings (an outline per tooth type with the five surfaces clickable on the crown). The details of each feature are agreed when it starts.

- **F17 — quick fixes:** a plan item on several teeth is priced per tooth (implant on 36 and 46 = 2 × price, quantity shown); raw codes translated everywhere (`trial`, `meeting`/`vacation`/`break` in the log, others found on the way); typos and wording («Նոտաներ» → «Նշումներ», «Օրոնել», «Սկսբի», «ձևանմուսներ», one word for "patient"); the week starts on Monday everywhere; the empty "Notifications" settings tab fixed or removed; dentists see only their own activity on the dashboard
- **F18 — tables and phone layout:** every list's actions are never cut off (a row menu at the start or a sticky last column), wide tables become cards on phones; staff, services, blocked times, invoices, debtors, appointments list, patients
- **F19 — treatments:** the clinic-language name required, others optional; the default catalog in Armenian with clinic codes and realistic prices; clinic-made categories; price per unit (tooth / jaw / visit); the name shown in one language only
- **F20 — chart:** chart "planned" items and treatment plans become one list (a planned item belongs to a plan, "Current plan" by default); tooth drawings; select several teeth and set them at once; more conditions (fracture, periapical lesion, residual root, temporary filling, impacted, mobility, abrasion); diagnoses from an ICD-10 dental list (K00–K08)
- **F21 — patient card:** header with allergy alerts, balance, next visit and quick actions (book, bill, take payment, call); patients list with age, balance, next and last visit, dentist, filters (debt, not seen for 6+ months, birthday) and export
- **F22 — invoices and clinic setup:** invoice-level discount, tooth column, configurable number prefix, sending the invoice (email / link); clinic logo, legal name, ՀՎՀՀ and bank details on printed documents; staff invited by link (they set their own password); breaks and clinic holidays; a setup checklist for a new clinic


### F17 — Quick fixes — ✅ built 2026-11-25, branch `feat/f17-quick-fixes`

Decisions (agreed 2026-11-25): a quantity per item, set to the number of teeth and editable; «Պացիենտ» everywhere in Armenian; the empty Notifications settings tab removed (reminder texts stay in Settings → Reminders).

- [x] **Price × teeth.** Treatment entries (plan items and chart work) have `quantity` (1–100): one per tooth when created (36 + 46 → 2), editable for a bridge or a whole jaw; older entries keep 1, so old totals don't change. Plan totals, the item's net, the estimate ("350,000 × 2"), the unbilled value, invoice lines made from chart work (quantity carried) and the visit's "Finish" all use price × quantity. The plan item dialog and the chart treatment form have a Quantity field that follows the teeth until typed by hand
- [x] **Raw codes:** plan names (`trial`, `professional`…) shown translated in Settings and the platform console and log; blocked-time reasons in the audit log ("Պատճառ: Ճաշ")
- [x] **Armenian wording:** «Հիվանդ» → «Պացիենտ» in every form (not «հիվանդություն», nor "the patient is ill"); «Նոտաներ» → «Նշումներ», «Օրոնել» → «Որոնել», «Սկսբի» → «Սկզբի», «ձևանմուսներ» → «ձևանմուշներ»
- [x] **Monday first:** clinic working hours and each dentist's availability are listed Monday → Sunday (the calendar already started on Monday)
- [x] **Settings:** the empty "Notifications" tab removed
- [x] **Dashboard for dentists:** "Recent activity" shows their own appointments and treatments only — no new patients, invoices or payments of the clinic
- [x] Tests: `test/e2e/quick-fixes.e2e-spec.ts` (3); one F15 expectation follows per-tooth pricing (a filling on 36 and 37 is two units); browser walk (plan item on 36 + 46 → quantity 2, 700,000 ֏; settings tabs and Monday-first hours; audit reason; dentist dashboard)

### F18 — Tables and phone layout — ✅ built 2026-11-25, branch `feat/f18-tables-phone`

Decisions (agreed 2026-11-25): row actions in a sticky last column; cards on phones; every main list goes through one shared component (editors and reports only get sticky actions and their own sideways scroll); the whole row opens what it stands for.

- [x] **One list component** (`components/ui/DataTable.tsx`). On screens 600px and wider it shows a table; the actions column is pinned to the right with a soft shadow, so it never scrolls out of view. The column header is kept for screen readers only. Narrow screens drop the less important columns first (`hideBelow`).
- [x] **Cards on phones.** Below 600px each row becomes a card. The card shows the title, the status chip at top right, a second line, 2–4 facts as "label: value", and the actions at the bottom. Pagination stays, without the rows-per-page picker.
- [x] **Whole row opens.** A click anywhere on the row or card opens its page or dialog: patient, staff member, invoice, appointment (the visit panel), clinic, service (the edit dialog, for those who may edit). Controls inside the row still work on their own, and selecting text doesn't open the row. Ctrl/⌘-click or a middle click opens a new tab, and Enter opens the row from the keyboard.
- [x] **Converted lists:**
  - patients, staff, services, rooms and blocked times;
  - invoices, debtors and unbilled work;
  - fiscal receipts, plus the cash report's payments, refunds and its by-method and by-cashier tables;
  - appointments (the list view and the day list under the month);
  - the patient card's visits, invoices and treatments;
  - the platform's clinics, admins and a clinic's admins;
  - the clinic rooms list in Settings and the reminders log.
- [x] **Sticky actions only.** These stay tables and scroll sideways inside their own box, with the actions pinned (`utils/tableSx.ts`) and hidden on paper:
  - the invoice editor's lines;
  - the invoice's lines and payments;
  - the treatment plan's items;
  - the patient's account statement and the take-payment dialog;
  - the reports and commission tables.
- [x] **Phone fixes:**
  - stat tiles are compact;
  - page titles are smaller;
  - the language picker shows only the flag;
  - the calendar's month row wraps ("Today" was cut off);
  - the Telegram token field fits the screen;
  - debtors' phone numbers are formatted.
- [x] **Platform pages:** the "Remove admin", "Send reset" and "Reset two-factor" text buttons are now icon buttons with tooltips.
- [x] **Tests:** no API change, and all e2e and unit tests still pass. Browser walk at 375 and 800px on 20 pages: no page scrolls sideways, no actions cell is cut off, cards open their row (an appointment opens the visit panel), and the invoice editor keeps its delete button pinned.

### F19 — Treatments in the clinic's language — ✅ built 2026-11-26, branch `feat/f19-treatments-armenian` (stacked on F18)

Decisions (agreed 2026-11-26): a treatment shows its name in the clinic's language everywhere (not the viewer's); each clinic has its own categories; a price is per tooth, per jaw or per visit; the default catalogue uses codes numbered by section.

- [x] **One name.** `name` is now the name in the clinic's language, the only one shown: catalogue, pickers, plans, chart, invoices, reports. English, Russian and Armenian translations (`nameEn`, `nameRu`, `nameHy`, whichever aren't the clinic's language) are optional and used only for search. The catalogue no longer lists the other names under each item.
- [x] **The clinic's own categories** (`treatment_categories`, `GET/POST /treatments/categories`, `PATCH/DELETE /treatments/categories/:id`, `PUT /treatments/categories/order`). The admin adds, renames, moves up or down, hides (not offered for new treatments; its treatments stay) and deletes them. A category with treatments can't be deleted (`categoryInUse`); names are unique per clinic regardless of case (`categoryNameTaken`); another clinic's category is refused (`categoryNotFound`). A treatment may have no category; it then goes last. The catalogue is sorted by category order, then code (101 before 1001), then name, and filters by category.
- [x] **Price unit** (`unit`: `tooth` / `jaw` / `visit`). It sets the quantity of a plan item or chart entry from its teeth: one per tooth; one per jaw touched (upper or lower, baby teeth included); always one per visit. A quantity typed by hand still wins. The forms show the rule under Quantity ("One per jaw touched"), and the catalogue shows the price with its unit ("10,000 ֏ / jaw").
- [x] **Default catalogue** (`default-catalog.ts`): 63 treatments in 9 sections:
  - diagnostics and consultations (100s), fillings (200s), root canals (300s), surgery (400s), prosthetics (500s), implants (600s), orthodontics (700s), hygiene and whitening (800s), children (900s);
  - realistic Yerevan prices in AMD, durations, what each does to a tooth;
  - names in the clinic's language with the other two as translations. A new clinic gets it on registration, and "Add the standard catalogue" adds it to an empty one.
- [x] **Existing clinics** (one-off migration `2026-11-treatment-clinic-catalog`):
  - each clinic gets the ten old categories as its own, named in its language;
  - each treatment points at one, and gets a unit by its old code (examination, panoramic X-ray, cleaning, fluoride, whitening, braces → per visit; scaling → per jaw; everything else per tooth);
  - its Armenian name (Russian for a Russian clinic) becomes the main one, with the English name kept as `nameEn`;
  - plan items and chart work still carrying the old English name follow; invoices keep what was printed;
  - codes and prices are not touched. The demo seed uses the new catalogue.
- [x] **Phone:** price, quantity and discount in the plan item dialog and the chart's treatment form no longer squeeze into one row on phones.
- [x] Tests: `test/e2e/treatments-catalog.e2e-spec.ts` (5). One F15 test now picks a per-tooth item (the first catalogue item is a per-visit consultation). Browser walk in Armenian on a copy of the local dev database: the migration on 53 clinics (1,070 treatments, none left without a category or unit); the catalogue, edit dialog, category manager (add, move, hide, delete), a per-jaw plan item (16 + 26 → 1, + 36 → 2, 20,000 ֏) and cards at 375px.
- [ ] Not built: pickers grouped by category; translations shown in the treatment list; a catalogue import from a spreadsheet; per-canal pricing for root canals (the default items are per number of canals)

### F20 — Chart and plans — ✅ built 2026-11-26, branch `feat/f20-chart-plans` (stacked on F19)

Decisions (agreed 2026-11-26): tooth drawings are a side view by tooth type plus the five-surface crown view; residual root and impacted are whole-tooth states, temporary filling a surface finding, fracture / periapical lesion / abrasion / mobility (I–III) marks that combine; ICD-10 diagnoses per tooth and in the visit note; several selected teeth can get a state, a mark, a diagnosis or one planned treatment.

- [x] **Planned work is always in a plan.** Planning from the chart, the tooth drawer or the visit adds the item to a plan:
  - the draft plan picked in the form;
  - otherwise the patient's newest draft;
  - otherwise a new draft «Ընթացիկ պլան» (titled in the clinic's language).
  It is priced like a plan item; with no price given it takes the catalogue's. A presented or accepted plan can't take items (`planNotEditable`). An admin starting a new plan must name its dentist (`planDentistRequired`). A planned item can still be marked done straight from the chart.
- [x] **Plan links:** the treatment list and the tooth drawer show which plan a planned item is in, with a link to it. The chart response now carries `plannedTeeth`, and those teeth get a dot by their number.
- [x] **Migration** (`2026-11-planned-entries-into-plans`): planned chart work recorded before F20 (no plan) goes into one draft «Ընթացիկ պլան» per patient.
- [x] **Tooth drawings** (`ToothSideView`): each tooth is drawn from the side by its type:
  - incisor, canine, premolar; a molar with 3 roots in the upper jaw and 2 in the lower; the upper first premolar with 2 roots;
  - roots point up in the upper jaw and down in the lower;
  - drawn next to the five-surface crown view, on the chart (above or below it) and in the drawer.
  States show on the drawing: a crown or bridge filled, a veneer band, a root canal line in each root, an implant's screw instead of the root, a residual root (crown outline only), an impacted tooth (lower in the bone, tilted, dashed), a missing tooth (faded, crossed).
- [x] **New states and marks:**
  - states: `residual_root` and `impacted` (they clear the surfaces, like missing / crown / implant);
  - surface finding: `temporary` (temporary filling);
  - marks (`conditions`, checked): fracture (zigzag), periapical lesion (circle at each root tip), abrasion (line on the edge), mobility I / II / III (the grade beside the root; one at a time, `oneMobilityGrade`).
  Changing a tooth's state to missing, crown, residual root and the like clears its surfaces. The drawer has a Marks section, and the chart legend shows the marks and the planned dot.
- [x] **Several teeth at once:** turn on "Select several", or Shift / Ctrl / ⌘-click teeth. A bar then shows the chosen teeth with four actions:
  - set a state (`PATCH /dental-records/:patientId/teeth`);
  - add a mark (a new mobility grade replaces the old one);
  - add a diagnosis;
  - plan a treatment on all of them (the treatment form, starting as planned, with the plan picker).
- [x] **ICD-10 diagnoses (K00–K08)**, 68 codes in 9 blocks, with names in Armenian, Russian (МКБ-10) and English (`GET /dental-records/diagnosis-codes`).
  - Each tooth has its own diagnoses: code, date, dentist and a note (`POST /dental-records/:patientId/diagnoses` on one or several teeth).
  - A diagnosis can be marked resolved and made current again (`PATCH …/diagnoses/:id/resolve`), or removed when entered by mistake (`DELETE …/diagnoses/:id`, `diagnosisNotFound`).
  - Only clinicians can change diagnoses.
  - The picker searches by code or by any of the three names, grouped by block.
  - The visit note's Diagnosis field has an "Add an ICD-10 code" picker that adds "K02.1 Դենտինի կարիես" as a line; the text stays free.
- [x] Tests: `test/e2e/chart-plans.e2e-spec.ts` (5); the F19 migration test names a dentist for its planned item. Browser walk in Armenian as a dentist:
  - several teeth: set missing, add fracture and mobility II, add a diagnosis, plan a zirconia crown on 46 + 47 (a new «Ընթացիկ պլան», 220,000 ֏, dots on the chart, plan link in the drawer);
  - drawings of every new state and mark;
  - diagnosis search, resolve, remove;
  - ICD-10 lines in the visit note;
  - 375px.
- [ ] Not built: bridges drawn across teeth (each tooth is coloured on its own); a printed chart with the drawings; diagnoses on the invoice or the printed visit record; the whole chart doesn't grow on phones (it scales to fit, as before)

### F21 — Patient card and list — ✅ built 2026-11-26, branch `feat/f21-patient-card` (stacked on F20)

Decisions (agreed 2026-11-26): a treating dentist on the patient, filled by the first completed visit when empty; the recall list is "last visit 6+ months ago and nothing booked" (never-seen patients left out); birthday filter today / this week / this month; only admins export, and each export is logged.

- [x] **Treating dentist** (`Patient.dentistId`):
  - set on the patient form or on the card, and checked to be one of the clinic's dentists;
  - `null` clears it;
  - when a visit is completed and the patient has none, that visit's dentist fills it; a later visit with someone else doesn't change it;
  - shown with the name on the card and in the list.
- [x] **Card header** (`GET /patients/:id/summary`), below the allergy alert:
  - balance: open invoices less money on account. "Owes 70,000 ֏" in red, "In credit" in green, "Settled" otherwise; links to the Billing tab; hidden from assistants;
  - the next visit with its dentist (links to the visit);
  - the last visit;
  - the treating dentist (editable inline).
  Quick actions:
  - **Book a visit**: the booking form with the patient and treating dentist filled in;
  - **Invoice**: `/billing/new?patientId=…`;
  - **Take payment**: the payment dialog on the patient's account;
  - **Call**: a `tel:` link.
- [x] **Patient list:**
  - each row from `GET /patients` now carries `nextVisit` and, for billing viewers, `balance` and `currency`;
  - columns: name, age, phone, balance, next visit, last visit, treating dentist, status; email and gender moved to the card;
  - cards on phones show age, phone, balance, next and last visit.
- [x] **Filters** (query `dentistId`, `debt`, `recall`, `birthday`):
  - treating dentist;
  - "Owes money" (net debt > 0; billing viewers only, ignored for assistants);
  - "Not seen for 6+ months" (recall);
  - birthday today / this week (next 7 days) / this month, on the clinic's calendar; the age column then shows "turns 41";
  - a Reset chip.
- [x] **Export** (`GET /patients/export`, admins only, up to 5000 rows):
  - the whole filtered list to Excel or CSV, with name, age, date of birth, phone, email, balance, next visit, last visit, treating dentist and status;
  - every export is written to the audit log ("Exported the patient list") with the row count and the filters.
- [x] Tests: `test/e2e/patient-card.e2e-spec.ts` (5). Browser walk in Armenian as admin:
  - list columns;
  - debt, recall and this-week birthday filters;
  - Excel export and its audit entry (8 rows);
  - card summary, book (prefilled), take payment, call;
  - 375px for the card and list.
- [ ] Not built: sorting by balance or next visit; a "never visited" recall list; SMS / Telegram greetings from the birthday list; picking the export's columns

### F22 — Invoices and clinic setup — ✅ built 2026-11-27, branch `feat/f22-invoices-setup` (stacked on F21)

Decisions (agreed 2026-11-26): the invoice goes to the patient as a private read-only link (emailed, or copied to send by Viber / WhatsApp / Telegram), valid 30 days and revocable — no PDF attachment; new staff get an invite link (72 hours) and choose their own password, while an admin can still set one; a clinic break per weekday plus a list of closed days, with Armenia's public holidays one click away; one whole-invoice discount as a percent or a sum, and numbers `<prefix>-<year>-<counter>` with the prefix in settings.

- [x] **Whole-invoice discount** (`invoiceDiscountType` `percent` | `amount`, `invoiceDiscountValue`):
  - applied after line discounts; `invoiceDiscount` is what it came to and is part of `discountTotal`;
  - a percent over 100 or a sum over the invoice is refused (`invoiceDiscountTooLarge`);
  - editable on drafts (value 0 removes it); shown as "Invoice discount (10%)" on screen, in print and on the patient's page;
  - commission needs no change: it splits what was paid by each line's share.
- [x] **Teeth column**: `InvoiceItem.teeth` (FDI only). A line billing a chart entry takes the entry's teeth (the description no longer carries them); typed lines get a "36, 46" field. A one-off migration (`2026-11-invoice-line-teeth`) fills older lines from their entries.
- [x] **Number prefix**: `Clinic.invoicePrefix` (1–10 letters or digits, any script; default `INV`). The yearly counter keeps running when the prefix changes; old invoices keep their numbers.
- [x] **Sending the invoice** (issued, part-paid or paid only):
  - `POST /billing/invoices/:id/share` makes or extends the link (30 days); `DELETE …/share` withdraws it at once; `POST …/send` emails it (to the patient's email or one typed) in the clinic's language;
  - the token is random (32 bytes), stored on the invoice (`select: false`), never in responses other than the link itself or in the audit log;
  - `GET /public/invoices/:token` (no sign-in, rate-limited): clinic letterhead, the patient's name and the invoice only; opening it sets `shareViewedAt`;
  - the page `/i/:token` shows in the clinic's language, prints cleanly, works at 375px;
  - the invoice page has **Send to patient**: email, copy link, withdraw, and "last sent to … / opened on … / works until …".
- [x] **Printed documents**: `Clinic.legalName`, `taxId` (ՀՎՀՀ, 8 digits), `bankName`, `bankAccount`, and `logo` (uploaded, shrunk in the browser to 600×200, PNG or JPEG data URL ≤ 300,000 chars). One `ClinicLetterhead` on the invoice (with bank), the treatment estimate, the visit record and the patient's page. Settings → Clinic profile → "Printed documents" with a live preview.
- [x] **Staff invited by link**:
  - `POST /users` without `password` creates the member with `invitedAt`, emails a 72-hour link (`/reset-password?token=…&invite=1`) and returns it so the admin can copy it;
  - `POST /users/:id/invite` sends a new link (the old one stops working); refused once they have joined (`alreadyJoined`);
  - choosing the password clears `invitedAt` and logs `auth.inviteAccepted`; an admin setting a password also cancels the invite;
  - the add-staff form defaults to "Send an invite link"; the list shows "Invited" with "Send invite again"; the member's page says since when.
- [x] **Clinic break and closed days**:
  - `WorkingHour.breakStart` / `breakEnd` (both or neither, inside the opening hours — `breakOutsideHours`);
  - `PUT /clinics/current/closed-dates` replaces the list (each day once, in order) and reports days that already have visits booked; `GET /clinics/current/holidays?year=` gives Armenia's 12 non-working holidays named in the clinic's language;
  - booking in the break or on a closed day is refused (`appointmentInClinicBreak`, `clinicClosedDay`) unless "Book anyway" (`allowOutsideHours`); free slots skip the break; a closed day has no slots;
  - the calendar shades the break and closed days in every column, with a banner on a closed day; the month view marks closed days.
- [x] **Setup checklist** (`GET /clinics/current/setup`, `PATCH` to hide): details, legal details, logo, opening hours, own prices, a colleague, a patient, a visit — on the admin dashboard with links, until all done or hidden.
- [x] Tests: `test/e2e/clinic-setup.e2e-spec.ts` (8), `test/e2e/invoice-documents.e2e-spec.ts` (9). Browser walk in Armenian as admin:
  - documents card (logo upload, ՀՎՀՀ check, preview), break hours (and the outside-hours error), 2027 holidays and a closed day over a booked visit;
  - calendar break and closed-day banner, booking refused in the break with "Book anyway";
  - invoice with teeth and a 10% discount (tooth 19 refused), number `ԱԴ-2026-00001`, email sent, the patient's page signed out in an English browser (still Armenian), 375px, withdrawn link;
  - staff invite → "Invited" → the member chooses a password and signs in → audit entries.
- [ ] Not built: a PDF attached to the email; sending the invoice by SMS or Telegram from DentFlow; per-dentist weekly breaks (dentists still block their own time); half-day holidays; Armenian Easter-related days (not public holidays); invites for platform admins via the same dialog

---

## 5. Proposed role matrix (D5)

| Area | Admin | Dentist | Receptionist | Assistant |
|---|---|---|---|---|
| Patients — demographics | edit | edit | edit | view |
| Patients — medical history, status | edit | edit | view | view |
| Appointments | all | own + view all | all | view |
| Dental chart / treatment entries | edit | edit | view | view |
| Treatment catalog | edit | view | view | view |
| Billing — invoices, payments | all | view | all | — |
| Billing — cancel, refund | yes | — | — | — |
| Reports / revenue | all | own performance | — | — |
| Staff | all | own profile | own profile | own profile |
| Clinic settings, rooms | edit | view | view | view |
| Blocked times | all | own | all | — |
