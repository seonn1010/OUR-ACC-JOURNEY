import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import test from 'node:test';

const snapshot = { at: '2026-12-07 14:41', rows: [['2026-12-05', 3]] };
const teamHtml = (rows) => `<script>\nconst DATA = ${JSON.stringify({ at: snapshot.at, channels: [
  { name: '블로그', rows }, { name: '인스타', rows: [{ d: '2026-12-07', seen: 99 }] },
] })};\nconst KEYS = [];\n</script>`;

test('reads only team blog exposure numbers and retains zero', async () => {
  const { blogSnapshotFromHtml } = await import('../lib/admin-blog.mjs');
  const actual = blogSnapshotFromHtml(teamHtml([
    { d: '2026-12-05', seen: 35, visits: 10, acts: 4 }, { d: '2026-12-06', seen: 0 },
    { d: '2026-12-07', seen: null }, { d: '2026-02-30', seen: 50 }, { d: '2026-12-08', seen: -1 },
  ]));
  assert.deepEqual(actual, { at: '2026-12-07T05:41:00.000Z', rows: [['2026-12-05', 35], ['2026-12-06', 0]] });
});

test('falls back to the saved snapshot and automatically reads fresh commits after installation', async () => {
  const { createBlogReader } = await import('../lib/admin-blog.mjs');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    ADMIN_BLOG_SNAPSHOT: JSON.stringify(snapshot), ADMIN_BLOG_GITHUB_REPO: 'tester/fake-team',
    ADMIN_BLOG_GITHUB_APP_ID: '3456',
    ADMIN_BLOG_GITHUB_APP_KEY: Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64'),
  };
  let now = Date.parse('2026-12-07T04:00:00Z');
  let installed = false;
  let count = 78;
  let unavailable = false;
  let requests = 0;
  const reader = createBlogReader(env, async (url, options) => {
    requests += 1;
    if (url.endsWith('/installation')) {
      const [header, payload, signature] = options.headers.Authorization.slice(7).split('.');
      assert.ok(verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')));
      return Response.json({ id: 455 }, { status: installed ? 200 : 404 });
    }
    if (url.endsWith('/455/access_tokens')) {
      assert.deepEqual(JSON.parse(options.body), { repositories: ['fake-team'], permissions: { contents: 'read' } });
      return Response.json({ token: 'short-lived-token', expires_at: '2026-12-07T05:00:00Z' });
    }
    assert.equal(url, 'https://api.github.com/repos/tester/fake-team/contents/marketing/stats.html');
    assert.equal(options.headers.Authorization, 'Bearer short-lived-token');
    return unavailable ? new Response(null, { status: 503 })
      : new Response(teamHtml([{ d: '2026-12-06', seen: count }]));
  }, () => now);

  assert.deepEqual(await reader(), { status: 'snapshot', at: '2026-12-07T05:41:00.000Z', rows: snapshot.rows });
  assert.equal(requests, 1);
  installed = true;
  now += 60001;
  assert.deepEqual((await reader()).rows, [['2026-12-06', 78]]);
  assert.equal((await reader()).status, 'live');
  assert.equal(requests, 4);
  count = 81;
  now += 60001;
  assert.deepEqual((await reader()).rows, [['2026-12-06', 81]]);
  assert.equal(requests, 5);
  unavailable = true;
  now += 60001;
  assert.deepEqual(await reader(), { status: 'stale', at: '2026-12-07T05:41:00.000Z', rows: [['2026-12-06', 81]] });
});

test('희연블로그 sums collected blogs by day and lists the ones that need login', async () => {
  const { heeyeonSnapshotFromJson, createHeeyeonBlogReader } = await import('../lib/admin-blog.mjs');
  const json = JSON.stringify({ collected_at: '2026-12-10T07:41:35.190Z', blogs: {
    seminiyeon: { status: 'ok', uv: { '2026-12-09': 3, '2026-12-08': 0 }, visit: { '2026-12-09': 9 } },
    other: { status: 'ok', uv: { '2026-12-09': 2, '2026-02-30': 5 } },
    '0228heeyeon': { status: 'login_required' },
  } });
  assert.deepEqual(heeyeonSnapshotFromJson(json), {
    at: '2026-12-10T07:41:35.190Z', rows: [['2026-12-08', 0], ['2026-12-09', 5]],
    collected: ['seminiyeon', 'other'], missing: ['0228heeyeon'],
  });

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = { ADMIN_BLOG_GITHUB_REPO: 'tester/fake-team', ADMIN_BLOG_GITHUB_APP_ID: '1',
    ADMIN_BLOG_GITHUB_APP_KEY: Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64') };
  const reader = createHeeyeonBlogReader(env, async (url) => {
    if (url.endsWith('/installation')) return Response.json({ id: 7 });
    if (url.endsWith('/7/access_tokens')) return Response.json({ token: 't', expires_at: '2026-12-10T09:00:00Z' });
    assert.equal(decodeURIComponent(url), 'https://api.github.com/repos/tester/fake-team/contents/신희연/project/admin/blog-insight/stats-latest.json');
    return new Response(json);
  }, () => Date.parse('2026-12-10T08:00:00Z'));
  const result = await reader();
  assert.equal(result.status, 'live');
  assert.deepEqual(result.missing, ['0228heeyeon']);
  assert.equal(createHeeyeonBlogReader({})().constructor.name, 'Promise');
  assert.deepEqual(await createHeeyeonBlogReader({})(), { status: 'none', at: null, rows: [] });
});
