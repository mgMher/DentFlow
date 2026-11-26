# Backend e2e tests

Jest tests that boot the whole API in-process (the same pipes, filters and
`/api` prefix as `main.ts`, via `src/app.setup.ts`) on a random port and call
it over HTTP.

```bash
# needs a local MongoDB (brew services start mongodb-community, or docker compose up mongodb)
npm run test:e2e
npm run test:e2e -- appointments      # one file
```

- Each file gets its own database, `dentflow_e2e_<random>`, dropped when the file finishes.
- `env.ts` sets `MONGO_URI` and the JWT secrets before anything loads, so `.env` is never used. It refuses any
  Mongo host other than `127.0.0.1`, `localhost`, `::1` or `mongodb` (the compose service); point
  `E2E_MONGO_URI` at another local server if needed.
- Rate limits are off except in the one test that checks registration's limit.
- No seed needed: every file registers its own clinics.
- Email never leaves the test (no SMTP; messages land in `MailService.outbox`), and two-factor is not required unless a test turns it on.

| File | Covers |
|---|---|
| `auth.e2e-spec.ts` | forged, expired and wrong-secret tokens, stale role, refresh rotation and reuse detection, tabs refreshing at once, logout / logout-all, change password, deactivation, demotion, lockout, register rate limit |
| `tenant-isolation.e2e-spec.ts` | another clinic cannot read, change or reference any record by id in the URL or the body; nothing leaks into its lists and reports |
| `payments.e2e-spec.ts` | parallel payments never overpay, parallel voids, pay vs void, pay vs cancel, edit vs issue, invoice status lifecycle, roles, unique invoice numbers |
| `appointments.e2e-spec.ts` | dentist / room / patient clashes, blocked time, hours, booking and move races, series, status lifecycle and its races |
| `patients.e2e-spec.ts` | shared family email, archive with cancel, status race, 404 for unknown patients |
| `account-security.e2e-spec.ts` | password reset by email (unknown emails, one-time and expiring links, clinic language, devices signed out), two-factor setup / sign-in / codes once / backup codes / trusted devices / off, required for admins with setup at sign-in and admin reset, device list and single sign-out, admin sign-out everywhere, audit without secrets |
| `audit.e2e-spec.ts` | who / when / IP for every write, old → new values (patient details one level deep, tooth, invoice amounts in a USD clinic, settings, staff role, catalogue price, reschedule), masked photo, sign-ins and failed ones, document views, nothing for reads / refresh / failed writes, filters and paging, who may read it, tenancy, entries cannot be changed |
| `family.e2e-spec.ts` | guardians as linked patients or contacts, main contact, edit / remove / promote, refusals (self, twice, loops, too many, no phone, other clinic, renaming a linked one), children and siblings, family account and one payment over the family's invoices with the rest to credit, roles, tenancy, audit |
| `fiscal.e2e-spec.ts` | fiscal receipt numbers: with the payment and later, one number for a multi-invoice payment, duplicates refused, change / clear, validation, mistakes left out and refunds flagged, the day report's count, date filter, roles, tenancy, audit |
| `exports.e2e-spec.ts` | Excel read back (sheets, header, real numbers and dates, formula-looking text kept as text), CSV (BOM, quoting, apostrophe on formula-looking text, sections), validation, sign-in, not audited |
| `commission.e2e-spec.ts` | rates (default and per dentist), live month from collected money, dentist's own view, only ended months approved, frozen rates, refund after approval settled once in the next approval, reopen rules, audit, tenancy |
| `mixed-dentition.e2e-spec.ts` | new mixed chart, switching types keeps what was charted, eruption and undo with history kept, refusals, roles, audit |
| `perio.e2e-spec.ts` | new exam from the chart (missing, implants, mixed), tooth-by-tooth saving and figures, validation, comparison with the previous exam, details, removal with a reason, roles, audit on the patient history, tenancy |
| `platform.e2e-spec.ts` | platform admins vs clinic staff, clinics list and use, trial and end date (warning, read-only, extend), suspension, support views (permission, read-only, logged once per screen, withdrawn), sign-in help, platform admins, the platform log |
| `appointment-editing.e2e-spec.ts` | F14: editing before the visit (patient, dentist, chair, time, treatments, notes; names in the log), a busy or archived new patient, started / finished visits locked except notes and treatments, cancelled not editable, "arrived" (dashboard waiting list, undo, cancel), starting early that day, later day refused, patients without birth date and gender |
| `visits.e2e-spec.ts` | F15: visit summary (alerts, balance, booked treatments not done yet, accepted plan items only), work recorded in or completed into the visit, money hidden from assistants, another patient's visit refused; the clinical note (who may write, logged old → new, not for cancelled visits); note templates (clinic vs own, who may change them); finishing (dentist → draft, reception → issued, nothing left to bill, no invoice, later day, assistants refused) |
| `invoices-across-visits.e2e-spec.ts` | F16: one invoice for two visits (visits and line dentists stored), visit billing states, unbilled list with its visit, account and debtors unbilled totals, reception's unbilled-work list; typed lines naming a visit / dentist (another patient's visit and non-dentists refused); a draft's visits follow its lines; a visit split over invoices; commission per line's dentist |
| `quick-fixes.e2e-spec.ts` | F17: a plan item priced per tooth (quantity from the teeth, set by hand, refused at 0), chart work on two teeth in the unbilled total and the visit's invoice line; a dentist's dashboard activity is their own, without money |
| `treatments-catalog.e2e-spec.ts` | F19: a new clinic's Armenian catalogue (sections, numbered codes, units, catalogue order, search by English / Russian name, category filter), a Russian clinic's, category add / rename / reorder / hide / delete (in use refused, duplicate name, dentist refused, another clinic's refused), quantity by unit (tooth / jaw / visit) on plan items and chart work, the migration of an old catalogue (names, categories, units, chart work renamed, runs once) |
| `chart-plans.e2e-spec.ts` | F20: planned chart work into the newest draft or a new "Current plan" (named plan of another patient refused, presented plan refused, admin must name the dentist, done from the chart), `plannedTeeth`; residual root / impacted clear surfaces, temporary surface finding, marks with one mobility grade; several teeth at once; ICD-10 list, diagnoses on several teeth, unknown code / tooth not on chart / receptionist refused, resolve and reopen, history with names, remove; the migration of planned entries without a plan |
| `clinic-setup.e2e-spec.ts` | F22: legal name, ՀՎՀՀ, bank, logo and invoice prefix (checked, admins only), staff invited by link (72-hour email, copy, resend invalidates, joining clears it and is logged, admin-set password cancels it), clinic break (must be inside hours; booking refused unless overridden; slots skip it), closed days (sorted, once each, booked visits reported, booking refused, no slots), Armenia's holidays, the setup checklist |
| `invoice-documents.e2e-spec.ts` | F22: whole-invoice discount (percent after line discounts, sum, changed on a draft, removed, too large), teeth column (from the chart entry or typed, FDI only), number prefix with the running counter, sending (issued only, email in the clinic's language, same link on copy, other address, no email refused, audit without the token), the patient's page (letterhead, nothing else about the patient, payments show, withdrawn, expired) |
| `patient-card.e2e-spec.ts` | F21: treating dentist (set, non-dentist refused, cleared, filled by the first completed visit and kept), list rows with next visit and balance (debt, credit, none; hidden from assistants), card summary, debt filter, recall (booked / recent / never seen left out), birthdays today / week / month, dentist filter, admin-only export with its audit entry |
| `documents.e2e-spec.ts` | upload and download with identical bytes, type from the file's bytes (PNG / PDF / DICOM, a renamed program refused), empty and oversize files, teeth and kind checks, filters, who may edit and remove, removal keeps the file, tenancy — files go to a temporary `UPLOAD_DIR` removed afterwards |
| `cash-report.e2e-spec.ts` | day report totals, per method and cashier, mistakes left out, refunds on their day, closing / double close / change after closing / reopen, debtors net of credit with age groups and filters, roles, tenancy |
| `account.e2e-spec.ts` | patient account: oldest-first allocation, explicit splits and their validation, advance payments, applying / splitting / returning / refunding credit, statement order and balance, reports adding up, concurrent payments and credit use, roles, tenancy |
| `reminders.e2e-spec.ts` | settings and secrets, children's reminders to the main guardian (F8), Telegram linking and /stop, the day-before and hours-before runs (channels, opt-out, blocked bot, failures, never twice, never at night or for late bookings), the clinic template, Telegram confirm / cancel buttons, tenancy, test messages — against a local fake Telegram / Twilio |
| `schedule-slots.e2e-spec.ts` | free start times (hours, blocked time, dentist / room / patient bookings, own time when moving, day off, no hours, past times), validation, tenancy, moving between rooms and clearing the room, calendar by room |
| `treatment-plans.e2e-spec.ts` | roles, draft items and totals, present → accept (per item) → done → completed, invoice = estimate, stale acceptance, accept race, revise, decline, cancel, duplicate, tenancy |

The smoke suites in `test/smoke/` overlap with these; they run against an
already running API and are handy for checking a deployed environment.
