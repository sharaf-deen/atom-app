import { createSupabaseAdminClient } from '@/lib/supabaseAdmin'
import { guardianAuthorityDecision } from '@/lib/guardianAuthorityDecision'
import ConsentForm from './ConsentForm'

type Child = { user_id: string; first_name: string | null; last_name: string | null; date_of_birth: string | null; role: string | null }

export default async function FamilyDocuments({ members, familyIds, guardianId, today }: {
  members: Child[]; familyIds: Map<string, string>; guardianId: string; today: string
}) {
  const cutoff = String(Number(today.slice(0, 4)) - 18) + today.slice(4)
  const children = members.filter(m => m.role === 'member' && m.user_id !== guardianId &&
    m.date_of_birth && m.date_of_birth > cutoff && m.date_of_birth <= today && familyIds.has(m.user_id))
  if (!children.length) return null

  // The dashboard obtains these member IDs through the signed-in guardian's family links.
  const admin = createSupabaseAdminClient()
  const [documents, acceptances] = await Promise.all([
    admin.from('legal_document_versions').select('id,title,version_label,published_url')
      .eq('status', 'active').eq('is_required', true).order('title'),
    admin.from('member_legal_acceptances').select('member_user_id,document_version_id')
      .in('member_user_id', children.map(child => child.user_id)),
  ])
  if (documents.error || acceptances.error) return <p role="alert">Could not load family documents. Please refresh.</p>

  const pending = await Promise.all(children.map(async child => {
    const accepted = new Set(acceptances.data.filter(a => a.member_user_id === child.user_id).map(a => a.document_version_id))
    const missing = documents.data.filter(d => !accepted.has(d.id))
    if (!missing.length) return null
    const familyId = familyIds.get(child.user_id)!
    const verified = process.env.ATOM_GUARDIAN_LEGAL_UNLOCK_ENABLED === 'true' &&
      await guardianAuthorityDecision(admin, familyId, guardianId, child.user_id) === 'verified'
    const name = [child.first_name, child.last_name].filter(Boolean).join(' ')
    return <section key={child.user_id} className="mt-4 space-y-3 border-t pt-4">
      <h3 className="font-semibold">{name} · {missing.length} pending</h3>
      {verified
        ? <ConsentForm familyId={familyId} childId={child.user_id} name={name} documents={missing} />
        : <p>Contact reception to complete guardian verification or record your acceptance for {name}.</p>}
    </section>
  }))
  const count = pending.filter(Boolean).length
  if (!count) return <p className="text-sm">Family documents are up to date.</p>
  return <details className="rounded-2xl border bg-white p-5">
    <summary className="cursor-pointer font-semibold">Documents to review · {count} {count === 1 ? 'child' : 'children'}</summary>
    {pending}
  </details>
}
