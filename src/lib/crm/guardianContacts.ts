import { getSupabaseAdminClientCached } from '@/lib/requestCache'

export type ContactDetails = { phone: string | null; email: string | null }

// Only actual guardian records override the direct contact. A guardian with
// an empty channel still owns that channel; do not substitute the child's.
export async function loadGuardianContacts(memberIds: string[]) {
  const admin = getSupabaseAdminClientCached()
  const contacts = new Map<string, ContactDetails>()
  const ids = Array.from(new Set(memberIds))
  for (let offset = 0; offset < ids.length; offset += 100) {
    const links = await admin.from('family_members').select('member_id,family_id')
      .in('member_id', ids.slice(offset, offset + 100))
    if (links.error) throw links.error
    if (!links.data?.length) continue
    const guardians = await admin.from('family_guardians').select('family_id,phone,email')
      .in('family_id', links.data.map(link => link.family_id))
      .order('is_primary', { ascending: false }).order('created_at').order('auth_user_id')
    if (guardians.error) throw guardians.error
    for (const link of links.data) {
      const family = guardians.data?.filter(row => row.family_id === link.family_id)
      if (family?.length) contacts.set(link.member_id, {
        phone: family.find(row => row.phone?.trim())?.phone?.trim() ?? null,
        email: family.find(row => row.email?.trim())?.email?.trim() ?? null,
      })
    }
  }
  return contacts
}
