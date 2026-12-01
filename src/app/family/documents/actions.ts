'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createSupabaseRSC } from '@/lib/supabaseServer'
import { createSupabaseAdminClient } from '@/lib/supabaseAdmin'

export async function acceptFamilyDocuments(familyId: string, childId: string, _: string, form: FormData) {
  if (process.env.ATOM_GUARDIAN_LEGAL_UNLOCK_ENABLED !== 'true') return 'Contact reception to record consent.'
  const { data, error: authError } = await createSupabaseRSC().auth.getUser()
  if (authError || !data.user) return 'Sign in again to continue.'
  const { error } = await createSupabaseAdminClient().rpc('atom_record_family_dashboard_consent', {
    p_family_id: familyId, p_child_id: childId, p_guardian_id: data.user.id,
    p_versions: form.getAll('version'), p_signer: String(form.get('signer') || '').trim(),
    p_user_agent: headers().get('user-agent'),
  })
  if (error) {
    if (error.message.includes('SIGNER_MISMATCH')) return 'Enter your full name as registered with the academy.'
    if (error.message.includes('REVIEW_REQUIRED')) return 'Reception needs to verify your authority for this child.'
    return 'Consent could not be recorded. Refresh the page to review the current documents or contact reception.'
  }
  revalidatePath('/family')
  revalidatePath('/members')
  revalidatePath(`/members/${childId}`)
  return 'Acceptance recorded.'
}
