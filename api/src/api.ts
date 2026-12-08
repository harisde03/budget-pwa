// doPost: { token, action, clientId?, params } → { ok: true, data } | { ok: false, error: { code, message, fields? } }
import { AppError } from './sheet';
import { bootstrap, summaryGet } from './bootstrap';
import { copyMonth, setPlanned } from './budget';
import { BLOCKS, create, list, remove, update } from './entries';
import { loanCreate, loanDelete, loansGet, loanSettle, loanUpdate } from './loans';

type Handler = (params: Record<string, unknown>, clientId: unknown) => unknown;

const ACTIONS: Record<string, Handler> = {
  bootstrap,
  'summary.get': summaryGet,
  'transactions.list': list,
  'budget.setPlanned': setPlanned,
  'budget.copyMonth': copyMonth,
  'loans.get': loansGet,
  'loan.create': loanCreate,
  'loan.update': loanUpdate,
  'loan.delete': loanDelete,
  'loan.settle': loanSettle,
};
for (const b of BLOCKS) {
  ACTIONS[`${b}.create`] = (p, cid) => create(b, p, cid);
  ACTIONS[`${b}.update`] = (p) => update(b, p);
  ACTIONS[`${b}.delete`] = (p) => remove(b, p);
}

const json = (body: unknown) => ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);

export function doPost(e: GoogleAppsScript.Events.DoPost) {
  try {
    let body: { token?: unknown; action?: unknown; clientId?: unknown; params?: Record<string, unknown> };
    try {
      body = JSON.parse(e.postData?.contents ?? '');
    } catch {
      throw new AppError('VALIDATION', 'Body must be JSON');
    }
    const token = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    if (!token || typeof body?.token !== 'string' || body.token !== token) throw new AppError('UNAUTHORIZED', 'Missing or wrong token');
    const action = String(body.action);
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, action))
      throw new AppError('VALIDATION', `Unknown action "${action}"`, { action: 'unknown' });
    const params = body.params && typeof body.params === 'object' ? body.params : {};
    return json({ ok: true, data: ACTIONS[action](params, body.clientId) });
  } catch (err) {
    if (err instanceof AppError) return json({ ok: false, error: { code: err.code, message: err.message, fields: err.fields } });
    console.error(err);
    return json({ ok: false, error: { code: 'INTERNAL', message: String((err as Error)?.message ?? err) } });
  }
}
