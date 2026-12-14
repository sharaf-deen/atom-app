-- Server-side service role reads only; no direct authenticated or anonymous access.
grant select on public.payroll_late_entry_candidates to service_role;
grant select on public.payroll_closed_month_adjustments to service_role;
