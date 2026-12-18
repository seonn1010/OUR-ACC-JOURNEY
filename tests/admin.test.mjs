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

async function setup(profile = { email, email_verified: true, sub: 'owner-id' }, sheetStatus = 200, settings = {}) {
  const { createAdminHandler } = await import('../api/admin.mjs');
  const calls = [];
  const handler = createAdminHandler({ ...env, ...settings }, async (input, options) => {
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
  for (const action of ['workbook', 'rows&tab=0', 'stats']) {
    const response = await call(`action=${action}`);
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  assert.equal(calls.length, 0);
});

test('live statistics use Seoul dates, exclude team traffic, and preserve missing exposure counts', async () => {
  const { createAdminHandler } = await import('../api/admin.mjs');
  const today = '2026-12-07';
  const now = () => new Date('2026-12-07T02:00:00Z');
  const titles = ['추천+설문', '방문', '일별 노출'];
  const result = [
    [['결과 본 시각', '유입 경로', '익명 ID'], ['2026. 12. 7 오후 2:00:00', 'blog', 'v1'],
      ['2026-12-06T16:15:00Z', 'instagram', 'v2'], ['2026-12-07', 'blog', 'team1'],
      ['2026-12-06', 'community', 'v3'], ['2026-12-06', 'acc', 'v4']],
    [['방문 시각', '페이지', '익명 ID', '유입 경로'], [46363.4, 'vercel', 'v1', 'blog'],
      ['2026-12-06', 'vercel', 'v1', 'blog'], ['2026-12-07', 'vercel', 'v2', 'insta'],
      ['2026-12-07', 'vercel', 'team1', 'blog'], ['2026-12-07', 'vercel', 'v1', 'pages'],
      ['2026-12-06', 'vercel', 'v3', 'pages_community'], ['2026-12-07', 'vercel', 'v3', 'community'],
      ['2026-12-07', 'vercel', 'team1', 'field']],
    [['날짜', '채널', '노출'], ['2026-12-06', '블로그', 12], ['2026-12-06', 'blog', 14],
      ['2026-12-07', '인스타', 0], ['2026-12-07', 'blog', '']],
  ];
  const handler = createAdminHandler({ ...env, ADMIN_BLOG_SNAPSHOT: JSON.stringify({
    at: '2026-12-07 11:00', rows: [['2026-12-06', 22]],
  }) }, async (input) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'token', expires_in: 3600 });
    if (url.hostname === 'openidconnect.googleapis.com') return Response.json({ email, email_verified: true, sub: 'id' });
    if (url.pathname.endsWith('/values:batchGet')) {
      assert.deepEqual(url.searchParams.getAll('ranges'), titles.map((title) => `'${title}'`));
      assert.equal(url.searchParams.get('valueRenderOption'), 'UNFORMATTED_VALUE');
      return Response.json({ valueRanges: result.map((values) => ({ values })) });
    }
    return Response.json({ properties: { title: 'ACC' }, sheets: titles.map((title, index) => ({
      properties: { title, sheetId: index, index, sheetType: 'GRID' },
    })) });
  }, now);
  const route = `${origin}/api/admin`;
  const begin = await handler(new Request(`${route}?action=login`));
  const state = new URL(begin.headers.get('location')).searchParams.get('state');
  const temporary = begin.headers.getSetCookie()[0].split(';')[0];
  const end = await handler(new Request(`${route}?code=code&state=${state}`, { headers: { cookie: temporary } }));
  const session = end.headers.getSetCookie().find((value) => value.startsWith('__Host-oaj-admin=')).split(';')[0];
  const response = await handler(new Request(`${route}?action=stats`, { headers: { cookie: session } }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const stats = await response.json();
  assert.equal(stats.days.length, 30);
  assert.deepEqual(stats.days.slice(-3), ['2026-12-05', '2026-12-06', today]);
  assert.deepEqual(stats.channels.map(({ label }) => label), ['블로그', '인스타', '커뮤니티', '현장조사', '친구']);
  const [blog, insta, community, field] = stats.channels;
  assert.equal(blog.id, 'blog');
  assert.deepEqual(blog.visits.slice(-3), [null, 1, 1]);
  assert.deepEqual(blog.actions.slice(-2), [0, 1]);
  assert.deepEqual(blog.impressions.slice(-2), [22, null]);
  assert.deepEqual(stats.blogSource, { status: 'snapshot', at: '2026-12-07T02:00:00.000Z' });
  assert.equal(insta.id, 'insta');
  assert.deepEqual(insta.visits.slice(-2), [0, 1]);
  assert.deepEqual(insta.actions.slice(-2), [0, 1]);
  assert.deepEqual(insta.impressions.slice(-2), [null, 0]);
  assert.deepEqual(community.visits.slice(-3), [null, 1, 1]);
  assert.deepEqual(community.actions.slice(-3), [null, 1, 0]);
  assert.ok(field.visits.every((value) => value === null));
  assert.ok(field.actions.every((value) => value === null));
});

test('per-post Instagram tags count as Instagram and friend tags form their own late-starting channel', async () => {
  const { channelOfSource, dailyStatistics } = await import('../lib/admin-statistics.mjs');
  for (const tag of ['insta', 'insta-ep4', 'insta_story', 'insta-soup', 'INSTA-EP4']) assert.equal(channelOfSource(tag), 'insta');
  for (const tag of ['friends', 'friend']) assert.equal(channelOfSource(tag), 'friends');
  for (const tag of ['acc', 'acc_test', 'babalgame', 'test', 'pages', '직접', 'insta-', 'instant', '']) assert.equal(channelOfSource(tag), null);
  const tables = new Map([
    ['방문', [['방문 시각', '유입 경로', '익명 ID'], ['2026-12-04', 'pages', 'v0'], ['2026-12-05', 'insta', 'v1'],
      ['2026-12-06', 'insta-ep4', 'v2'], ['2026-12-06', 'friends', 'v3'], ['2026-12-07', 'friend', 'v4'], ['2026-12-07', 'friend', 'team1']]],
    ['추천+설문', [['결과 본 시각', '유입 경로', '익명 ID'], ['2026-12-04', 'pages', 'v0'], ['2026-12-07', 'friends', 'v3']]],
    ['일별 노출', [['날짜', '채널', '노출'], ['2026-12-06', 'insta', 50], ['2026-12-06', 'insta-ep4', 7]]],
  ]);
  const { channels } = dailyStatistics(tables, new Date('2026-12-07T02:00:00Z'), { status: 'none', at: null, rows: [] });
  const insta = channels.find(({ id }) => id === 'insta');
  assert.deepEqual(insta.visits.slice(-3), [1, 1, 0]);
  assert.deepEqual(insta.impressions.slice(-2), [50, null]);
  const friends = channels.find(({ id }) => id === 'friends');
  assert.deepEqual(friends.visits.slice(-4), [null, null, 1, 1]);
  assert.deepEqual(friends.actions.slice(-4), [null, null, 0, 1]);
});

test('field survey QR traffic starts its own daily series and excludes legacy ACC traffic', async () => {
  const { dailyStatistics } = await import('../lib/admin-statistics.mjs');
  const tables = new Map([
    ['방문', [['방문 시각', '유입 경로', '익명 ID'], ['2026-12-04', 'acc', 'v1'],
      ['2026-12-06', 'field', 'v2'], ['2026-12-07', 'field', 'v3']]],
    ['추천+설문', [['결과 본 시각', '유입 경로', '익명 ID'], ['2026-12-04', 'acc', 'v1'],
      ['2026-12-07', 'field', 'v3']]],
  ]);
  const { channels } = dailyStatistics(tables, new Date('2026-12-07T02:00:00Z'), { status: 'none', at: null, rows: [] });
  const field = channels.find(({ id }) => id === 'field');
  assert.deepEqual(field.visits.slice(-4), [null, null, 1, 1]);
  assert.deepEqual(field.actions.slice(-4), [null, null, 0, 1]);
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

test('a listed teammate signs in with their own Google identity and sheet access', async () => {
  const profile = { email: 'member@gmail.com', email_verified: true, sub: 'member-id' };
  const settings = { ADMIN_TEAM_GOOGLE_EMAILS: '\n MEMBER@GMAIL.COM, colleague@example.org ', ADMIN_GOOGLE_SUB: 'owner-id' };
  const { login, call } = await setup(profile, 200, settings);
  const { url, callback, session } = await login();
  assert.equal(url.searchParams.has('login_hint'), false);
  assert.equal(callback.headers.get('location'), '/admin');
  assert.ok(session);
  const workbook = await call('action=workbook', { headers: { cookie: session } });
  assert.equal(workbook.status, 200);
  assert.equal((await workbook.json()).email, profile.email);

  const other = await setup({ ...profile, email: 'other@gmail.com' }, 200, settings);
  assert.equal((await other.login()).callback.headers.get('location'), '/admin?error=account');
});

test('removing a teammate rejects their previously issued session', async () => {
  const member = { email: 'member@gmail.com', email_verified: true, sub: 'member-id' };
  const listed = await setup(member, 200, { ADMIN_TEAM_GOOGLE_EMAILS: member.email });
  const { session } = await listed.login();
  assert.ok(session);
  const afterRemoval = await setup();
  const response = await afterRemoval.call('action=workbook', { headers: { cookie: session } });
  assert.equal(response.status, 401);
  assert.equal(afterRemoval.calls.length, 0);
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

test('days before a channel has visit records use the action count as visits', async () => {
  const { dailyStatistics } = await import('../lib/admin-statistics.mjs');
  const tables = new Map([
    ['방문', [['방문 시각', '유입 경로', '익명 ID'], ['2026-12-07', 'insta', 'v9'],
      ['2026-12-08', 'blog', 'v5'], ['2026-12-08', 'blog', 'v6'], ['2026-12-09', 'blog', 'v7']]],
    ['추천+설문', [['결과 본 시각', '유입 경로', '익명 ID'], ['2026-12-05', 'blog', 'v1'], ['2026-12-06', 'blog', 'v2'],
      ['2026-12-06', 'blog', 'v3'], ['2026-12-08', 'blog', 'v5'], ['2026-12-09', 'blog', 'team1']]],
  ]);
  const { channels } = dailyStatistics(tables, new Date('2026-12-09T03:00:00Z'), { status: 'none', at: null, rows: [] });
  const blog = channels.find(({ id }) => id === 'blog');
  assert.equal(blog.visitsFrom, '2026-12-08');
  assert.deepEqual(blog.actions.slice(-5), [1, 2, 0, 1, 0]);
  assert.deepEqual(blog.visits.slice(-5), [1, 2, 0, 2, 1]);
  const field = channels.find(({ id }) => id === 'field');
  assert.equal(field.visitsFrom, null);
  assert.ok(field.visits.every((value) => value === null));
});

test('blog exposure adds the second blog source when it is connected', async () => {
  const { dailyStatistics } = await import('../lib/admin-statistics.mjs');
  const now = new Date('2026-12-09T03:00:00Z');
  const naver = { status: 'live', at: null, rows: [['2026-12-08', 10], ['2026-12-09', 5]] };
  const pending = dailyStatistics(new Map(), now, naver).channels.find(({ id }) => id === 'blog');
  assert.deepEqual(pending.impressionSources.map(({ id, status, color }) => [id, status, color]),
    [['naver', 'live', 'blue'], ['blog2', 'pending', 'red']]);
  assert.deepEqual(pending.impressions.slice(-3), [null, 10, 5]);
  const both = dailyStatistics(new Map(), now, naver, { status: 'live', at: null, rows: [['2026-12-07', 4], ['2026-12-09', 3]] })
    .channels.find(({ id }) => id === 'blog');
  assert.deepEqual(both.impressionSources[1].values.slice(-3), [4, null, 3]);
  assert.deepEqual(both.impressions.slice(-3), [4, 10, 8]);
});
