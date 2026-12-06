import { TestBed } from '@angular/core/testing';
import { Api, ApiError } from './api';
import { S } from './strings';

describe('Api.call', () => {
  const conn = { url: 'https://script.google.com/macros/s/x/exec', token: 't' };
  let api: Api;
  const reply = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body)));
  const fails = (p: Promise<unknown>) => p.then(() => null, (e: ApiError) => e);

  beforeEach(() => {
    localStorage.clear();
    api = TestBed.inject(Api);
  });
  afterEach(() => vi.restoreAllMocks());

  it('posts token, action and params as text/plain and returns data', async () => {
    const f = reply({ ok: true, data: { wallets: [] } });
    expect(await api.call('bootstrap', { month: '2026-12' }, { conn, clientId: 'c-1' })).toEqual({ wallets: [] });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(conn.url);
    expect((init!.headers as Record<string, string>)['Content-Type']).toMatch(/^text\/plain/);
    expect(JSON.parse(init!.body as string)).toEqual({ token: 't', action: 'bootstrap', clientId: 'c-1', params: { month: '2026-12' } });
  });

  it('maps server errors to their code and a UI string', async () => {
    reply({ ok: false, error: { code: 'UNAUTHORIZED', message: 'Missing or wrong token' } });
    const e = await fails(api.call('bootstrap', {}, { conn }));
    expect(e).toMatchObject({ code: 'UNAUTHORIZED', message: S.errors['UNAUTHORIZED'] });
  });

  it('keeps the server message and fields for codes without a UI string', async () => {
    reply({ ok: false, error: { code: 'VALIDATION', message: 'Bad amount', fields: { amount: 'zero' } } });
    expect(await fails(api.call('x', {}, { conn }))).toMatchObject({ code: 'VALIDATION', message: 'Bad amount', fields: { amount: 'zero' } });
  });

  it('reports network failure, non-JSON replies and a missing connection', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect((await fails(api.call('x', {}, { conn })))?.code).toBe('OFFLINE');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 504 }));
    expect((await fails(api.call('x', {}, { conn })))?.code).toBe('OFFLINE');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('<html>'));
    expect((await fails(api.call('x', {}, { conn })))?.code).toBe('BAD_RESPONSE');
    expect((await fails(api.call('x')))?.code).toBe('UNCONFIGURED');
  });

  it('stores and forgets the connection', () => {
    api.save(conn);
    expect(JSON.parse(localStorage.getItem('budget.connection')!)).toEqual(conn);
    api.save(null);
    expect(localStorage.getItem('budget.connection')).toBeNull();
    expect(api.connection()).toBeNull();
  });
});
