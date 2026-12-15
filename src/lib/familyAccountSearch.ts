type Person = {
  first_name: string | null
  last_name: string | null
  member_id?: string | null
}

type Household = {
  name: string
  members: Person[]
  guardians: (Person & { member_profile?: Person | null })[]
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[-‐‑–—'’\s]+/g, ' ').trim()
}

export function searchFamilies<T extends Household>(families: T[], query: string) {
  const term = normalize(query)
  if (!term) return families
  const digits = /^(?:atom *)?(\d{1,6})$/.exec(term)?.[1]
  const id = digits ? 'ATOM-' + digits.padStart(6, '0') : null
  const words = term.split(' ')
  function matchesName(name: string) {
    const value = normalize(name)
    return words.every(word => value.includes(word))
  }
  function matchesPerson(person: Person) {
    if (id) return person.member_id?.toUpperCase() === id
    return matchesName([person.first_name, person.last_name].join(' '))
  }
  return families.filter(family =>
    matchesName(family.name) || family.members.some(matchesPerson) ||
    family.guardians.some(g => matchesPerson(g) || (g.member_profile && matchesPerson(g.member_profile)))
  )
}
