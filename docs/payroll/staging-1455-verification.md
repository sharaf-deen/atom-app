# ATOM Payroll #1455 — targeted staging verification

- Target branch: `staging` only. Main/Production remain unchanged.
- Production and Staging have diverged; do not merge entire feature PR #1455 to Staging.
- Staging database has a protected monthly coaching preview function.
- Fresh Staging CI reset may not have the newer `staff_payroll_coaching_monthly_declarations` table present in the remote Staging schema: preview migration uses conditional dynamic SQL without creating a dummy table.
- Preview page: `/admin/staff-payroll/owner-coaching?month=2026-11`, Super Admin only.
- It is expected that no Production 173-session rows appear persistently in Staging. 8-row 173-session transaction-only test completed and rolled back.
- Calculation in Staging uses owner counts only for a draft, never duplicates native task counts; final approval is blocked if aggregate session counts haven't been reconciled with native approved records.
- `atom_payment_voids` is excluded from draft revenue and approval-integrity calculations.
- Do not approve November payroll. Do not copy production credentials or accounts into staging.
