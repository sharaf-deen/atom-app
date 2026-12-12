const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const read = p => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8')

const migration = read('supabase/migrations/20261212000500_payroll_owner_monthly_coaching_preview.sql')
const api = read('src/app/api/staff-payroll/coaching-declarations/route.ts')
const ui = read('src/components/staff-payroll/CoachingMonthlyDeclarations.tsx')
const integrity = read('src/lib/staffPayrollIntegrity.ts')
const draft = read('src/app/api/staff-payroll/hybrid-calculation/route.ts')
const approval = read('src/app/api/staff-payroll/hybrid-approval/route.ts')

test('Owner monthly totals are private, unique, and super-admin protected', () => {
  for (const token of ['PRIMARY KEY (month_start, staff_user_id)', 'REVOKE ALL ON SCHEMA',
    "public.is_super_admin(auth.uid())", 'native_conflict_blocked',
    'owner_total_pending_native_integration', 'native_reconciled',
    'n.n_rows = n.approved_rows']) assert.ok(migration.includes(token), token)
  assert.ok(migration.includes('FROM PUBLIC, anon'))
  assert.ok(!migration.includes('INSERT INTO public.staff_monthly_task_logs'))
  assert.ok(!migration.includes('UPDATE public.staff_payroll_monthly_snapshots'))
})

test('Monthly coaching page is a read-only source comparison, not salary approval', () => {
  assert.ok(api.includes("rpc('staff_payroll_owner_coaching_preview_v1'"))
  assert.ok(api.includes('ownerPreview: ownerPreview ?? []'))
  assert.ok(ui.includes('Owner-confirmed coaching totals'))
  assert.ok(ui.includes('native_approved_sessions'))
  assert.ok(ui.includes('Draft only — approval blocked'))
  assert.ok(ui.includes('Conflict — blocked'))
})

test('Hybrid draft uses owner counts as alternatives, never additive to native sessions', () => {
  assert.ok(draft.includes("rpc('staff_payroll_owner_coaching_preview_v1'"))
  assert.ok(draft.includes('OWNER_COACHING_NATIVE_CONFLICT'))
  assert.ok(draft.includes('OWNER_COACHING_TASK_CONFLICT'))
  assert.ok(draft.includes('OWNER_COACHING_MISSING_NATIVE_LOGS'))
  assert.ok(draft.includes('existing.coachingSessions = ownerSessions'))
  assert.ok(!draft.includes('stats.coachingSessions += ownerSessions'))
  assert.ok(draft.includes('no fictitious hours or coaching task rows'))
})

test('Source integrity changes whenever owner totals change', () => {
  assert.ok(integrity.includes('ownerCoachingTotals?: any[]'))
  assert.ok(integrity.includes('stableHash({ logs, ownerCoachingTotals })'))
  assert.ok(draft.includes('ownerCoachingTotals,'))
  assert.ok(approval.includes('ownerCoachingTotals,'))
  assert.ok(approval.includes('OWNER_COACHING_REVIEW_PENDING'))
})

test('Already-voided subscription payments cannot inflate draft or approval revenue', () => {
  for (const route of [draft, approval]) {
    assert.ok(route.includes("from('atom_payment_voids')"))
    assert.ok(route.includes('voidedPaymentIds'))
    assert.ok(route.includes('!voidedPaymentIds.has'))
  }
})
