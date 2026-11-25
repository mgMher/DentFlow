import { call, put, select, takeLatest } from 'redux-saga/effects';
import { AxiosResponse } from 'axios';
import api from '../../api/axios';
import { httpActions } from '../http';
import { apiErrorCode, apiErrorMessage } from '../../utils/apiError';
import {
    ChartType,
    DentalChart,
    SurfaceState,
    ToothHistory,
    ToothStatus,
    ToothSurface,
    TreatmentEntry,
    TreatmentEntryStatus,
} from '../../types';

// ── Action Types ──────────────────────────────────────────────────────────────

const GET_CHART = 'GET_CHART';
const GET_CHART_SUCCESS = 'GET_CHART_SUCCESS';
const SET_CHART_TYPE = 'SET_CHART_TYPE';
const UPDATE_TOOTH = 'UPDATE_TOOTH';
const ERUPT_TOOTH = 'ERUPT_TOOTH';
const GET_TOOTH_HISTORY = 'GET_TOOTH_HISTORY';
const GET_TOOTH_HISTORY_SUCCESS = 'GET_TOOTH_HISTORY_SUCCESS';
const ADD_ENTRY = 'ADD_ENTRY';
const COMPLETE_ENTRY = 'COMPLETE_ENTRY';
const VOID_ENTRY = 'VOID_ENTRY';
const GET_ENTRIES = 'GET_ENTRIES';
const GET_ENTRIES_SUCCESS = 'GET_ENTRIES_SUCCESS';
const UPDATE_TEETH = 'UPDATE_TEETH';
const ADD_DIAGNOSIS = 'ADD_DIAGNOSIS';
const RESOLVE_DIAGNOSIS = 'RESOLVE_DIAGNOSIS';
const REMOVE_DIAGNOSIS = 'REMOVE_DIAGNOSIS';

export interface EntriesQuery {
    patientId: string;
    page?: number;
    limit?: number;
    status?: TreatmentEntryStatus;
    includeVoided?: boolean;
}

export interface ToothUpdate {
    toothNumber: number;
    status?: ToothStatus;
    surfaces?: SurfaceState[];
    /** F20: replaces the tooth's marks. */
    conditions?: string[];
    notes?: string;
}

export interface NewTreatmentEntry {
    teeth: number[];
    treatmentName: string;
    treatmentId?: string;
    status: TreatmentEntryStatus;
    resultStatus?: ToothStatus;
    dentistId?: string;
    date?: string;
    surfaces: ToothSurface[];
    notes?: string;
    cost?: number;
    /** F17: units (one per tooth by default). */
    quantity?: number;
    currency?: string;
    /** F15: the visit it was done in. */
    appointmentId?: string;
    /** F20: a planned entry joins this draft plan (default: the newest draft, else a new "Current plan"). */
    planId?: string;
}

// ── Actions ───────────────────────────────────────────────────────────────────

export const dentalRecordsActions = {
    /** `chartType` only applies when the chart is created on first open. */
    getChart: (payload: { patientId: string; chartType?: ChartType }) => ({ type: GET_CHART, payload }),
    setChartType: (payload: { patientId: string; chartType: ChartType }) => ({ type: SET_CHART_TYPE, payload }),
    updateTooth: (payload: { patientId: string; data: ToothUpdate }) => ({ type: UPDATE_TOOTH, payload }),
    /** Mixed chart: a permanent tooth erupted (or `undo` it). */
    eruptTooth: (payload: { patientId: string; toothNumber: number; undo?: boolean }) => ({ type: ERUPT_TOOTH, payload }),
    getToothHistory: (payload: { patientId: string; toothNumber: number }) => ({ type: GET_TOOTH_HISTORY, payload }),
    clearToothHistory: () => ({ type: GET_TOOTH_HISTORY_SUCCESS, payload: null }),
    addEntry: (payload: { patientId: string; data: NewTreatmentEntry }) => ({ type: ADD_ENTRY, payload }),
    completeEntry: (payload: { patientId: string; entryId: string }) => ({ type: COMPLETE_ENTRY, payload }),
    voidEntry: (payload: { patientId: string; entryId: string; reason: string }) => ({ type: VOID_ENTRY, payload }),
    getEntries: (payload: EntriesQuery) => ({ type: GET_ENTRIES, payload }),
    /** F20: several teeth at once (a state, marks). */
    updateTeeth: (payload: { patientId: string; teeth: ToothUpdate[] }) => ({ type: UPDATE_TEETH, payload }),
    addDiagnosis: (payload: { patientId: string; teeth: number[]; code: string; notes?: string }) => ({ type: ADD_DIAGNOSIS, payload }),
    resolveDiagnosis: (payload: { patientId: string; diagnosisId: string; resolved: boolean }) => ({ type: RESOLVE_DIAGNOSIS, payload }),
    removeDiagnosis: (payload: { patientId: string; diagnosisId: string }) => ({ type: REMOVE_DIAGNOSIS, payload }),
};

// ── Service ───────────────────────────────────────────────────────────────────

const base = (patientId: string) => `/dental-records/${patientId}`;

const service = {
    getChart: (patientId: string, chartType?: ChartType) =>
        api.get(`${base(patientId)}/chart`, { params: chartType ? { chartType } : {} }),
    setChartType: (patientId: string, chartType: ChartType) =>
        api.patch(`${base(patientId)}/chart-type`, { chartType }),
    updateTooth: (patientId: string, data: ToothUpdate) => api.patch(`${base(patientId)}/tooth`, data),
    eruptTooth: (patientId: string, toothNumber: number, undo?: boolean) =>
        api.patch(`${base(patientId)}/${undo ? 'unerupt' : 'erupt'}`, { toothNumber }),
    getToothHistory: (patientId: string, toothNumber: number) =>
        api.get(`${base(patientId)}/tooth/${toothNumber}/history`),
    addEntry: (patientId: string, data: NewTreatmentEntry) => api.post(`${base(patientId)}/treatment-entry`, data),
    completeEntry: (patientId: string, entryId: string) =>
        api.patch(`${base(patientId)}/treatment-entry/${entryId}/complete`, {}),
    voidEntry: (patientId: string, entryId: string, reason: string) =>
        api.patch(`${base(patientId)}/treatment-entry/${entryId}/void`, { reason }),
    getEntries: ({ patientId, ...params }: EntriesQuery) =>
        api.get(`${base(patientId)}/treatment-history`, { params }),
    updateTeeth: (patientId: string, teeth: ToothUpdate[]) => api.patch(`${base(patientId)}/teeth`, { teeth }),
    addDiagnosis: (patientId: string, data: { teeth: number[]; code: string; notes?: string }) => api.post(`${base(patientId)}/diagnoses`, data),
    resolveDiagnosis: (patientId: string, id: string, resolved: boolean) => api.patch(`${base(patientId)}/diagnoses/${id}/resolve`, { resolved }),
    removeDiagnosis: (patientId: string, id: string) => api.delete(`${base(patientId)}/diagnoses/${id}`),
};

const unwrap = (res: any) => res.data?.data ?? res.data;

// ── Sagas ─────────────────────────────────────────────────────────────────────

/** After any change: the chart, the open tooth's timeline and the entries list all refresh. */
function* refreshAfterChange(patientId: string) {
    yield put({ type: GET_CHART, payload: { patientId } });
    const state: DentalRecordsState = yield select((s: any) => s.dentalRecords);
    if (state.toothHistory && state.toothHistory.patientId === patientId) {
        yield put({
            type: GET_TOOTH_HISTORY,
            payload: { patientId, toothNumber: state.toothHistory.toothNumber },
        });
    }
    if (state.entries.query?.patientId === patientId) {
        yield put({ type: GET_ENTRIES, payload: state.entries.query });
    }
}

/**
 * Wraps a write: loading/error/success bookkeeping, and on a concurrent-edit
 * conflict the chart is reloaded so the user sees the other person's change.
 */
function* write(action: any, fallbackKey: string, request: () => Promise<any>) {
    yield put(httpActions.removeError(action.type));
    yield put(httpActions.appendLoading(action.type));
    try {
        const res: AxiosResponse = yield call(request);
        yield put(httpActions.removeLoading(action.type));
        yield put(httpActions.appendSuccess(action.type));
        return res;
    } catch (err: any) {
        const code = apiErrorCode(err);
        yield put(httpActions.removeLoading(action.type));
        yield put(httpActions.appendError(action.type, apiErrorMessage(err, fallbackKey), code));
        if (code === 'chartChanged' || code === 'recordChanged') {
            yield put({ type: GET_CHART, payload: { patientId: action.payload.patientId } });
        }
        return null;
    }
}

function* read(action: any, fallbackKey: string, request: () => Promise<any>, success: (data: any) => any) {
    yield put(httpActions.removeError(action.type));
    yield put(httpActions.appendLoading(action.type));
    try {
        const res: AxiosResponse = yield call(request);
        yield put(success(unwrap(res)));
        yield put(httpActions.removeLoading(action.type));
    } catch (err: any) {
        yield put(httpActions.removeLoading(action.type));
        yield put(httpActions.appendError(action.type, apiErrorMessage(err, fallbackKey), apiErrorCode(err)));
    }
}

function* getChartSaga(action: any) {
    const { patientId, chartType } = action.payload;
    yield call(read, action, 'errors.loadDentalChart', () => service.getChart(patientId, chartType), (chart) => ({
        type: GET_CHART_SUCCESS,
        payload: chart,
    }));
}

function* setChartTypeSaga(action: any) {
    const { patientId, chartType } = action.payload;
    const res: AxiosResponse | null = yield call(write, action, 'errors.changeChartType', () => service.setChartType(patientId, chartType));
    if (res) {
        yield put({ type: GET_CHART_SUCCESS, payload: unwrap(res) });
        yield put({ type: GET_TOOTH_HISTORY_SUCCESS, payload: null });
    }
}

function* updateToothSaga(action: any) {
    const { patientId, data } = action.payload;
    const res: AxiosResponse | null = yield call(write, action, 'errors.updateTooth', () => service.updateTooth(patientId, data));
    if (res) {
        yield put({ type: GET_CHART_SUCCESS, payload: unwrap(res) });
        yield put({ type: GET_TOOTH_HISTORY, payload: { patientId, toothNumber: data.toothNumber } });
    }
}

function* eruptToothSaga(action: any) {
    const { patientId, toothNumber, undo } = action.payload;
    const res: AxiosResponse | null = yield call(write, action, 'errors.updateTooth', () =>
        service.eruptTooth(patientId, toothNumber, undo),
    );
    if (res) {
        yield put({ type: GET_CHART_SUCCESS, payload: unwrap(res) });
        yield put({ type: GET_TOOTH_HISTORY_SUCCESS, payload: null });
    }
}

function* getToothHistorySaga(action: any) {
    const { patientId, toothNumber } = action.payload;
    yield call(
        read,
        action,
        'errors.loadToothHistory',
        () => service.getToothHistory(patientId, toothNumber),
        (history) => ({ type: GET_TOOTH_HISTORY_SUCCESS, payload: { ...history, patientId } }),
    );
}

function* entryWriteSaga(action: any) {
    const { patientId } = action.payload;
    const request =
        action.type === ADD_ENTRY
            ? () => service.addEntry(patientId, action.payload.data)
            : action.type === COMPLETE_ENTRY
              ? () => service.completeEntry(patientId, action.payload.entryId)
              : () => service.voidEntry(patientId, action.payload.entryId, action.payload.reason);
    const fallback = { [ADD_ENTRY]: 'errors.addEntry', [COMPLETE_ENTRY]: 'errors.completeEntry', [VOID_ENTRY]: 'errors.voidEntry' }[
        action.type as string
    ] as string;
    const res: AxiosResponse | null = yield call(write, action, fallback, request);
    if (res) yield call(refreshAfterChange, patientId);
}

/** F20: writes that answer with the chart; the open tooth's timeline follows. */
function* chartWriteSaga(action: any) {
    const p = action.payload;
    const request = {
        [UPDATE_TEETH]: () => service.updateTeeth(p.patientId, p.teeth),
        [ADD_DIAGNOSIS]: () => service.addDiagnosis(p.patientId, { teeth: p.teeth, code: p.code, notes: p.notes }),
        [RESOLVE_DIAGNOSIS]: () => service.resolveDiagnosis(p.patientId, p.diagnosisId, p.resolved),
        [REMOVE_DIAGNOSIS]: () => service.removeDiagnosis(p.patientId, p.diagnosisId),
    }[action.type as string] as () => Promise<any>;
    const res: AxiosResponse | null = yield call(write, action, 'errors.updateTooth', request);
    if (!res) return;
    yield put({ type: GET_CHART_SUCCESS, payload: unwrap(res) });
    const state: DentalRecordsState = yield select((s: any) => s.dentalRecords);
    if (state.toothHistory && state.toothHistory.patientId === p.patientId) {
        yield put({ type: GET_TOOTH_HISTORY, payload: { patientId: p.patientId, toothNumber: state.toothHistory.toothNumber } });
    }
}

function* getEntriesSaga(action: any) {
    const query: EntriesQuery = action.payload;
    yield call(read, action, 'errors.loadHistory', () => service.getEntries(query), (data) => ({
        type: GET_ENTRIES_SUCCESS,
        payload: { query, list: data?.data ?? [], total: data?.pagination?.total ?? 0 },
    }));
}

export function* watchDentalRecords() {
    yield takeLatest(GET_CHART, getChartSaga);
    yield takeLatest(SET_CHART_TYPE, setChartTypeSaga);
    yield takeLatest(UPDATE_TOOTH, updateToothSaga);
    yield takeLatest(ERUPT_TOOTH, eruptToothSaga);
    yield takeLatest(GET_TOOTH_HISTORY, getToothHistorySaga);
    yield takeLatest(ADD_ENTRY, entryWriteSaga);
    yield takeLatest(COMPLETE_ENTRY, entryWriteSaga);
    yield takeLatest(VOID_ENTRY, entryWriteSaga);
    yield takeLatest(GET_ENTRIES, getEntriesSaga);
    for (const type of [UPDATE_TEETH, ADD_DIAGNOSIS, RESOLVE_DIAGNOSIS, REMOVE_DIAGNOSIS]) yield takeLatest(type, chartWriteSaga);
}

// ── Reducer ───────────────────────────────────────────────────────────────────

interface DentalRecordsState {
    /** Whichever patient was opened last — screens must check `chart.patientId`. */
    chart: DentalChart | null;
    toothHistory: (ToothHistory & { patientId: string }) | null;
    /** One patient's entries; `query` is remembered so writes can refresh it. */
    entries: { query: EntriesQuery | null; list: TreatmentEntry[]; total: number };
}

const initialState: DentalRecordsState = {
    chart: null,
    toothHistory: null,
    entries: { query: null, list: [], total: 0 },
};

export const dentalRecordsReducer = (state = initialState, action: any): DentalRecordsState => {
    switch (action.type) {
        case GET_CHART_SUCCESS:
            return { ...state, chart: action.payload };
        case GET_TOOTH_HISTORY_SUCCESS:
            return { ...state, toothHistory: action.payload };
        case GET_ENTRIES:
            // Remember the query right away; a different patient starts empty.
            return {
                ...state,
                entries:
                    state.entries.query?.patientId === action.payload.patientId
                        ? { ...state.entries, query: action.payload }
                        : { query: action.payload, list: [], total: 0 },
            };
        case GET_ENTRIES_SUCCESS:
            return { ...state, entries: action.payload };
        default:
            return state;
    }
};
