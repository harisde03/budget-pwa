import { Injectable, signal } from '@angular/core';
import { S } from './strings';

export type Connection = { url: string; token: string };

/** Server codes (UNAUTHORIZED, VALIDATION, …) plus client ones: OFFLINE, BAD_RESPONSE, UNCONFIGURED. */
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const KEY = 'budget.connection';
/** Writes take 3-8 s; past this the connection is treated as gone. A retried create is safe (clientId). */
const TIMEOUT_MS = 45_000;

function load(): Connection | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class Api {
  readonly connection = signal<Connection | null>(load());

  save(c: Connection | null) {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
    this.connection.set(c);
  }

  /** POST { token, action, clientId?, params } as text/plain, so the browser sends no CORS preflight. */
  async call<T>(action: string, params: object = {}, opts: { clientId?: string; conn?: Connection | null } = {}): Promise<T> {
    const conn = opts.conn === undefined ? this.connection() : opts.conn;
    if (!conn) throw new ApiError('UNCONFIGURED', S.errors['UNCONFIGURED']);
    let res: Response;
    try {
      res = await fetch(conn.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: conn.token, action, clientId: opts.clientId, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'TimeoutError') throw new ApiError('TIMEOUT', S.errors['TIMEOUT']);
      throw new ApiError('OFFLINE', S.errors['OFFLINE']);
    }
    // The Angular service worker turns a network failure into a 504 instead of rejecting.
    if (res.status === 504) throw new ApiError('OFFLINE', S.errors['OFFLINE']);
    let body: { ok: boolean; data?: T; error?: { code: string; message: string; fields?: Record<string, string> } };
    try {
      body = await res.json();
    } catch {
      throw new ApiError('BAD_RESPONSE', S.errors['BAD_RESPONSE']);
    }
    if (!body.ok) {
      const e = body.error ?? { code: 'INTERNAL', message: S.errors['generic'] };
      throw new ApiError(e.code, S.errors[e.code] ?? e.message, e.fields);
    }
    return body.data as T;
  }
}
