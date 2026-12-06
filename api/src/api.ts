// doPost: { token, action, clientId?, params } → { ok: true, data } | { ok: false, error: { code, message, fields? } }
import { AppError } from './sheet';
import { bootstrap } from './bootstrap';

type Handler = (params: Record<string, unknown>) => unknown;

const ACTIONS: Record<string, Handler> = {
  bootstrap,
};

const json = (body: unknown) => ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);

export function doPost(e: GoogleAppsScript.Events.DoPost) {
  try {
    let body: { token?: unknown; action?: unknown; params?: Record<string, unknown> };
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
    return json({ ok: true, data: ACTIONS[action](body.params ?? {}) });
  } catch (err) {
    if (err instanceof AppError) return json({ ok: false, error: { code: err.code, message: err.message, fields: err.fields } });
    console.error(err);
    return json({ ok: false, error: { code: 'INTERNAL', message: String((err as Error)?.message ?? err) } });
  }
}
