import assert from 'node:assert/strict';
import test from 'node:test';

const origin = 'https://our-acc-journey.vercel.app';
const email = 'owner@gmail.com';
const env = {
  ADMIN_GOOGLE_EMAIL: email,
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  ADMIN_SESSION_KEY: Buffer.alloc(32, 42).toString('base64url'),
  ADMIN_SPREADSHEET_ID: 'survey_file',
};

async function setup(profile = { email, email_verified: true, sub: 'owner-id' }, sheetStatus = 200) {
  const { createAdminHandler } = await import('../api/admin.mjs');
  const calls = [];
  const handler = createAdminHandler(env, async (input, options) => {
    const url = new URL(input);
    calls.push({ url, options });
    if (url.hostname === 'oauth2.googleapis.com') {
      return Response.json({ access_token: 'private-google-token', expires_in: 3600 });
    }
    if (url.hostname === 'openidconnect.googleapis.com') return Response.json(profile);
    if (url.hostname === 'sheets.googleapis.com') {
      if (sheetStatus !== 200) return Response.json({}, { status: sheetStatus });
      if (url.pathname.includes('/values/')) {
        const olderRows = Array.from({ length: 50 }, (_, index) => [`기존 ${index + 1}`]);
        return Response.json({ values: [['기록', '비고'], ...olderRows, ['최근', '<script>']] });
      }
      return Response.json({ properties: { title: 'ACC' }, sheets: [
        { properties: { title: '추천+설문', sheetId: 0, index: 0, sheetType: 'GRID' } },
        { properties: { title: "방문'기록", sheetId: 4, index: 1, sheetType: 'GRID' } },
      ] });
    }
    throw new Error(`unexpected upstream: ${url.hostname}`);
  });
  const call = (query, init) => handler(new Request(`${origin}/api/admin?${query}`, init));
  const cookie = (response, name) => response.headers.getSetCookie()
    .find((value) => value.startsWith(`${name}=`))?.split(';')[0];
  async function login(stateOverride) {
    const start = await call('action=login');
    const url = new URL(start.headers.get('location'));
    const state = stateOverride ?? url.searchParams.get('state');
    const callback = await call(`code=code&state=${state}`, {
      headers: { cookie: cookie(start, '__Host-oaj-oauth') },
    });
    return { start, url, callback, session: cookie(callback, '__Host-oaj-admin') };
  }
  return { calls, call, login };
}

test('anonymous access cannot fetch records or call Google', async () => {
  const { call, calls } = await setup();
  for (const action of ['workbook', 'rows&tab=0']) {
    const response = await call(`action=${action}`);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  assert.equal(calls.length, 0);
});

test('deployment without credentials keeps login and data closed', async () => {
  const { createAdminHandler } = await import('../api/admin.mjs');
  const handler = createAdminHandler({});
  for (const action of ['login', 'workbook']) {
    const response = await handler(new Request(`${origin}/api/admin?action=${action}`));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'setup' });
  }
});

test('OAuth rejects mismatched state before sending the code to Google', async () => {
  const { login, calls } = await setup();
  const { callback, session } = await login('wrong-state');
  assert.equal(callback.headers.get('location'), '/admin?error=signin');
  assert.equal(session, undefined);
  assert.equal(calls.length, 0);
});

test('only the configured, verified Google account can obtain a session', async () => {
  for (const profile of [
    { email: 'someone@gmail.com', email_verified: true, sub: 'other' },
    { email, email_verified: false, sub: 'owner-id' },
  ]) {
    const { login } = await setup(profile);
    const { callback, session } = await login();
    assert.equal(callback.headers.get('location'), '/admin?error=account');
    assert.equal(session, undefined);
  }
});

test('owner can read every record page through an encrypted session using the fixed workbook', async () => {
  const { call, calls, login } = await setup();
  const { url, session, callback } = await login();
  assert.equal(callback.headers.get('location'), '/admin');
  assert.equal(url.searchParams.get('redirect_uri'), `${origin}/api/admin`);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.match(url.searchParams.get('scope'), /spreadsheets\.readonly/);
  assert.match(callback.headers.getSetCookie().find((value) => value.startsWith('__Host-oaj-admin=')),
    /Secure; HttpOnly; SameSite=Lax/);
  assert.ok(!session.includes('private-google-token'));
  const headers = { cookie: session };
  const workbook = await (await call('action=workbook', { headers })).json();
  assert.deepEqual(workbook.tabs.map(({ id, title }) => [id, title]), [[0, '추천+설문'], [4, "방문'기록"]]);
  const latest = await (await call('action=rows&tab=4&page=1&spreadsheet=ignored', { headers })).json();
  assert.equal(latest.total, 51);
  assert.deepEqual(latest.headers, ['기록', '비고']);
  assert.deepEqual(latest.rows[0], ['최근', '<script>']);
  assert.equal(latest.rows.length, 50);
  const oldest = await (await call('action=rows&tab=4&page=2', { headers })).json();
  assert.deepEqual(oldest.rows, [['기존 1']]);
  const upstream = calls.filter(({ url: target }) => target.pathname.includes('/values/'))[0];
  assert.equal(decodeURIComponent(upstream.url.pathname), "/v4/spreadsheets/survey_file/values/'방문''기록'");
  assert.equal(upstream.options.headers.Authorization, 'Bearer private-google-token');
  const tampered = await call('action=workbook', { headers: { cookie: `${session.slice(0, -12)}invalid` } });
  assert.equal(tampered.status, 401);
});

test('a Google Sheets permission failure is distinct from a website login failure', async () => {
  const { call, login } = await setup(undefined, 403);
  const { session } = await login();
  const response = await call('action=workbook', { headers: { cookie: session } });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'sheet_access');
});

test('logout clears the secure session cookie only for a same-origin POST', async () => {
  const { call } = await setup();
  const crossOrigin = await call('action=logout', {
    method: 'POST', headers: { origin: 'https://elsewhere.example' },
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.headers.get('set-cookie'), null);
  assert.equal((await call('action=logout')).status, 404);
  const logout = await call('action=logout', { method: 'POST', headers: { origin } });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /^__Host-oaj-admin=; Path=\/; Max-Age=0; Secure; HttpOnly/);
});
