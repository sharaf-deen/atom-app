-- ATOM Payroll: audited aggregate monthly coaching totals (no automatic salary posting).
-- Existing production owner-confirmed November totals are retained by IF NOT EXISTS.
-- This migration never inserts member payments, coaching tasks, approvals, or salary payments.
BEGIN;

CREATE SCHEMA IF NOT EXISTS payroll_reconciliation_private;
REVOKE ALL ON SCHEMA payroll_reconciliation_private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS payroll_reconciliation_private.owner_confirmed_coaching_totals (
  month_start date NOT NULL,
  staff_user_id uuid NOT NULL REFERENCES public.staff_payroll_staff_profiles(staff_user_id),
  declared_sessions integer NOT NULL CHECK (declared_sessions BETWEEN 0 AND 250),
  source text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL,
  PRIMARY KEY (month_start, staff_user_id)
);

REVOKE ALL ON ALL TABLES IN SCHEMA payroll_reconciliation_private
FROM PUBLIC, anon, authenticated;

-- An explicitly read-only payroll preview. The UI must NOT add owner totals to
-- already imported native declarations. In any partial native-import case,
-- the amount becomes NULL and a conflict is surfaced to the reviewer.
CREATE OR REPLACE FUNCTION public.staff_payroll_owner_coaching_preview_v1(
  p_month_start date
)
RETURNS TABLE (
  staff_user_id uuid,
  staff_name text,
  owner_sessions integer,
  native_approved_sessions bigint,
  native_submitted_sessions bigint,
  status text,
  effective_sessions bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, payroll_reconciliation_private
AS $$
DECLARE
  v_native jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin(auth.uid()) THEN
    RETURN;
  END IF;

  -- Old Staging migration baselines do not yet create this native table.
  -- Resolve it dynamically so fresh DB Reset works; never create a placeholder
  -- native payroll table or fabricate approved sessions.
  IF to_regclass('public.staff_payroll_coaching_monthly_declarations') IS NOT NULL THEN
    EXECUTE $native$
      SELECT COALESCE(jsonb_agg(to_jsonb(d)), '[]'::jsonb)
      FROM (
        SELECT staff_user_id, declared_sessions, status
        FROM public.staff_payroll_coaching_monthly_declarations
        WHERE month_start = $1
      ) d
    $native$ INTO v_native USING p_month_start;
  END IF;

  RETURN QUERY
  WITH native AS (
    SELECT d.staff_user_id,
      COALESCE(SUM(d.declared_sessions) FILTER (WHERE d.status = 'approved'), 0)::bigint AS approved_sessions,
      COALESCE(SUM(d.declared_sessions) FILTER (WHERE d.status = 'submitted'), 0)::bigint AS submitted_sessions,
      COUNT(*)::bigint AS n_rows,
      COUNT(*) FILTER (WHERE d.status = 'approved')::bigint AS approved_rows
    FROM jsonb_to_recordset(v_native) AS d(
      staff_user_id uuid, declared_sessions integer, status text
    )
    GROUP BY d.staff_user_id
  )
  SELECT
    o.staff_user_id, concat_ws(' ', p.first_name, p.last_name),
    o.declared_sessions, COALESCE(n.approved_sessions, 0),
    COALESCE(n.submitted_sessions, 0),
    CASE
      WHEN COALESCE(n.n_rows, 0) = 0 THEN 'owner_total_pending_native_integration'
      WHEN n.n_rows = n.approved_rows AND n.approved_sessions = o.declared_sessions
        THEN 'native_reconciled'
      ELSE 'native_conflict_blocked'
    END,
    CASE
      WHEN COALESCE(n.n_rows, 0) = 0 THEN o.declared_sessions::bigint
      WHEN n.n_rows = n.approved_rows AND n.approved_sessions = o.declared_sessions
        THEN n.approved_sessions
      ELSE NULL::bigint
    END
  FROM payroll_reconciliation_private.owner_confirmed_coaching_totals o
  JOIN public.profiles p ON p.user_id = o.staff_user_id
  LEFT JOIN native n ON n.staff_user_id = o.staff_user_id
  WHERE o.month_start = p_month_start
  ORDER BY concat_ws(' ', p.first_name, p.last_name);
END;
$$;

REVOKE ALL ON FUNCTION public.staff_payroll_owner_coaching_preview_v1(date)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_payroll_owner_coaching_preview_v1(date)
TO authenticated;
COMMENT ON FUNCTION public.staff_payroll_owner_coaching_preview_v1(date)
IS 'Super Admin-only read-only preview. Owner aggregate is NOT automatically payable. Native approved matching totals replace (never add); mismatches block for review.';

COMMIT;
