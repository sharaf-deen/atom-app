# ATOM Payroll — owner monthly coaching totals

## Scope

November 2026 manual coaching counts were already provided by the academy owner and stored in
`payroll_reconciliation_private.owner_confirmed_coaching_totals` in Production.
Eight unique staff rows sum to **173 sessions**. These are aggregate *session counts* only;
no programme allocation or verified duration is available.

The migration adds a read-only, Super Admin-gated RPC:
`staff_payroll_owner_coaching_preview_v1(month_start)`.

**This RPC is a review/preparation source, not a payroll approval method.** Do not add owner totals to native monthly coaching declarations, session imports, or monthly task logs.

## Resolution rules

1. **No native declarations:** `owner_total_pending_native_integration`, show owner count and use it for the **draft coaching guarantee only**. Do **not** silently create payable work logs or authorize final payroll.
2. **All native declarations are approved and their session sum equals the owner total:** `native_reconciled`, use the native approved count **once**.
3. **Partial, rejected, pending, excessive, or inconsistent native records:** `native_conflict_blocked`, `effective_sessions=NULL`. The app must block payroll finalization until reviewed.
4. **Zero sessions:** legitimate zero; do not generate a dummy class.
5. Existing administrative task logs and the personal EGP 20,000 November salary adjustment remain unchanged.

## Functional checklist

- [x] Staging migration executed without error, including dedicated private schema, non-public table, and restricted RPC.
- [x] Unauthenticated database invocation of the RPC returned no staff rows.
- [x] RPC execute privilege is restricted to authenticated and DB administration roles; routine also checks `is_super_admin(auth.uid())`.
- [x] Production source data already validated separately: 8 staff × 1 row/month, 173 aggregate sessions, 0 November native declarations.
- [x] App Payroll monthly coaching UI consumes the read-only preview and displays the source and conflicts.
- [x] Hybrid Payroll draft calculation uses owner counts as **alternatives** to native coaching logs, never as additions. Approval is blocked while aggregate totals remain unmatched to approved native records.
- [x] Staging transactional scenarios (all rolled back): owner-only count, submitted-native conflict, matching approved-native, mismatched approved-native; read-only unauthenticated RPC.
- [x] Contract tests integrated into CI (including source hash, role guard, voided payment exclusion).
- [ ] Full app-level E2E tests for draft calculation/approval, zero count, source changes, rejected-native conflict, and historical regression.
- [ ] Staging end-to-end pay calculation, financial integrity checks, PR review and approval.
- [ ] Production migration deployment through normal GitHub/Vercel/Supabase release process.

## Guardrails

Never infer paid session duration from the number of sessions. Do not copy the coaching counts as separate programme-level task logs. Do not approve November payroll while BOLD's updated rent allocation and one-week November rent reduction are pending. Corrected cash receipt of Mounir Amr is 2,200 EGP; voided Yasin Mohamed 400 EGP must be excluded from finance source totals.

## Technical follow-on

The app's native RPC `staff_payroll_admin_record_coaching_month_v1` requires `payroll_task_id` and `declared_hours`, then the review RPC creates tasks. Since the manual totals have neither, directly using that RPC would fabricate source evidence. Add a dedicated approved aggregate intake and salary-calculation branch, or have the owner provide authentic programme and hours evidence before using native per-programme approval. The PR now updates the hybrid Payroll **draft** calculator and the integrity hash, but blocks final approval while manual aggregate totals are not corroborated by approved native programme declarations. It also excludes payments marked void in `atom_payment_voids` from revenue, preventing previously voided amounts from inflating salary calculations. The migration and application code are **not deployed to Production**.
