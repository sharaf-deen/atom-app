// The fragment stays out of HTTP requests. Only an explicit confirmation
// submits this one-time credential to Supabase.
export function readInvitation(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const token_hash = params.get('atom_invite')
  const type = params.get('purpose')
  if (!token_hash || !/^[a-zA-Z0-9_-]{20,256}$/.test(token_hash)) return null
  if (type !== 'invite' && type !== 'recovery') return null
  return { token_hash, type } as const
}

export function confirmationLink(properties: {hashed_token?: string; verification_type?: string} | undefined, redirectTo: string) {
  if (!properties?.hashed_token || !properties.verification_type) return ''
  const fragment = new URLSearchParams({atom_invite:properties.hashed_token,purpose:properties.verification_type})
  if (!readInvitation(fragment.toString())) return ''
  const url = new URL(redirectTo)
  if (url.pathname !== '/auth/complete-invite' || url.username || url.password ||
      (url.protocol !== 'https:' && !(url.hostname === 'localhost' && process.env.NODE_ENV !== 'production'))) return ''
  url.searchParams.set('confirm','1')
  url.hash = fragment.toString()
  return url.toString()
}
