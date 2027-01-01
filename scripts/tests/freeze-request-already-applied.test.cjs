const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
const routeSource = fs.readFileSync(path.join(root, 'src/app/api/freeze-requests/review/route.ts'), 'utf8');
const uiSource = fs.readFileSync(path.join(root, 'src/components/freeze/FreezeRequestReviewActions.tsx'), 'utf8');

function fixture({ role = 'super_admin', status = 'pending', from = '2026-12-16', until = '2027-01-15', cleared = null, owner = 'member', freezeSubscription = 'sub' } = {}) {
  const request = { id: 'request', member_user_id: 'member', subscription_id: 'sub', requested_start_date: '2026-12-24', requested_end_date: '2027-01-14', status, requested_by_auth_user_id: 'guardian' };
  const writes = [];
  const tables = {
    profiles: [{ user_id: 'actor', role }],
    freeze_requests: [request],
    subscriptions: [{ id: 'sub', member_id: owner }],
    subscription_freezes: [{ id: 'existing', subscription_id: freezeSubscription, freeze_from: from, freeze_until: until, cleared_at: cleared }],
    notifications: []
  };
  function fromTable(table) {
    let rows = tables[table];
    let filters = [];
    let patch = null;
    const matches = () => rows.filter(row => filters.every(fn => fn(row)));
    const chain = {
      select() { return chain; },
      eq(key, val) { filters.push(row => row[key] === val); return chain; },
      lte(key, val) { filters.push(row => row[key] <= val); return chain; },
      gte(key, val) { filters.push(row => row[key] >= val); return chain; },
      is(key, val) { filters.push(row => row[key] === val); return chain; },
      update(data) { patch = data; return chain; },
      async maybeSingle() {
        const matched = matches();
        if (patch && matched.length) { writes.push({ table, patch }); Object.assign(matched[0], patch); }
        return { data: matched[0] || null, error: null };
      },
      async limit(n) { return { data: matches().slice(0, n), error: null }; },
      async insert(data) { writes.push({ table, data }); rows.push(data); return { error: null }; }
    };
    return chain;
  }
  const client = { from: fromTable };
  const modules = {
    '@/lib/supabaseAdmin': { getSupabaseAdminKey: () => 'test' },
    'next/server': { NextResponse: { json: (body, { status }) => ({ body, status }) } },
    '@supabase/supabase-js': { createClient: () => client },
    '@/lib/supabaseServer': { createSupabaseServerActionClient: () => ({ ...client, auth: { getUser: async () => ({ data: { user: { id: 'actor' } } }) } }) }
  };
  const compiled = ts.transpileModule(routeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: id => modules[id], process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://test.invalid' } } });
  return { writes, request, tables, post: (action='already_applied', note='') => exports.POST({ json: async () => ({ id: 'request', action, note }) }) };
}
test('covering longer freeze closes request, never changes freeze or subscription', async () => {
  const f = fixture();
  const original = JSON.stringify([f.tables.subscriptions, f.tables.subscription_freezes]);
  const result = await f.post();
  assert.equal(result.status, 200);
  assert.equal(f.request.status, 'approved');
  assert.match(f.request.admin_note, /No additional token used/);
  assert.equal(f.request.processed_by, 'actor');
  assert.equal(JSON.stringify([f.tables.subscriptions, f.tables.subscription_freezes]), original);
  assert.deepEqual(f.writes.map(w => w.table), ['freeze_requests', 'notifications']);
  assert.equal(f.tables.notifications[0].user_id, 'guardian');
  assert.match(f.tables.notifications[0].body, /already covered/);
  assert.equal((await f.post()).status, 409);
  assert.equal(f.writes.length, 2);
});
test('exact dates accepted (requested end inclusive, freeze until exclusive)', async () => {
  assert.equal((await fixture({ from: '2026-12-24' }).post()).status, 200);
});
for (const [name, options] of [
  ['one day short', { until: '2027-01-14' }],
  ['one day late', { from: '2026-12-25' }],
  ['cleared freeze', { cleared: '2026-12-31' }],
  ['different subscription owner', { owner: 'other' }],
  ['different freeze subscription', { freezeSubscription: 'other' }],
  ['already processed', { status: 'approved' }],
  ['non-super-admin', { role: 'admin' }]
]) test(name + ' cannot be reconciled or write', async () => {
  const f = fixture(options);
  assert.ok((await f.post()).status >= 400);
  assert.equal(f.writes.length, 0);
});
test('normal approval still requires exact freeze dates', async () => {
  assert.equal((await fixture().post('approve')).status, 409);
  assert.equal((await fixture({ from: '2026-12-24' }).post('approve')).status, 200);
});
test('reject still requires a note', async () => {
  const f = fixture();
  assert.equal((await f.post('deny')).status, 400);
  assert.equal(f.writes.length, 0);
  assert.equal((await f.post('deny', 'Not eligible')).status, 200);
  assert.equal(f.request.status, 'denied');
});
test('UI Already applied action calls review only, not subscription freeze endpoint', () => {
  const action = uiSource.slice(uiSource.indexOf('async function alreadyApplied()'), uiSource.indexOf('async function deny()'));
  assert.match(action, /markReview\('already_applied'\)/);
  assert.doesNotMatch(action, /subscriptions\/freeze/);
  assert.match(uiSource, /onClick=\{alreadyApplied\}/);
});
