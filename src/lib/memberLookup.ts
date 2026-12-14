// Only literal name tokens reach PostgREST's filter syntax.
export function lookupTerms(input: string) {
  const q = input.trim().normalize('NFC')
  const id = /^(?:atom[ -]?)?(\d{1,6})$/i.exec(q)
  if (id) return { id: 'ATOM-' + id[1].padStart(6, '0'), names: [] }
  if (q.length > 100 || !/^[\p{L}\p{M}'’\s-]+$/u.test(q) || !/\p{L}.*\p{L}/u.test(q)) return null
  const names = q.split(/\s+/)
  return names.length <= 8 ? { id: null, names } : null
}

export function lookupAge(dob: string | null, today: string) {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob > today) return null
  return Number(today.slice(0,4)) - Number(dob.slice(0,4)) - Number(today.slice(5) < dob.slice(5))
}
