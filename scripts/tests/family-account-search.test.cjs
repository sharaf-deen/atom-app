const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const source = require('node:fs').readFileSync(require.resolve('../../src/lib/familyAccountSearch.ts'), 'utf8')
const lib = {}
new Function('exports', ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText)(lib)

const families = [{
  name: 'Les Étoiles',
  members: [
    { first_name: 'Jean-Luc', last_name: 'Noël', member_id: 'ATOM-000033' },
    { first_name: 'Ali', last_name: 'Said', member_id: 'ATOM-000330' },
  ],
  guardians: [{ first_name: 'Samia', last_name: 'Aziz', member_profile: {
    first_name: 'Samia', last_name: 'Rami', member_id: 'ATOM-000035'
  }}]
}, { name: 'West', members: [], guardians: [{ first_name: null, last_name: null, member_profile: null }] }]
const find = query => lib.searchFamilies(families, query)

test('matches family and member names and keeps the entire household', () => {
  for (const q of ['etoil', ' NOEL   jean ', 'jean luc', 'ali said']) {
    assert.deepEqual(find(q), [families[0]])
  }
})
test('matches guardians and linked profiles', () => {
  for (const q of ['aziz', 'rami', '0035']) assert.deepEqual(find(q), [families[0]])
})
test('matches exact numeric IDs in full or short form', () => {
  for (const q of ['0033', 'atom-000033', 'ATOM 33', '٠٠٣٣', 'ATOM‑000033']) {
    assert.deepEqual(find(q), [families[0]])
  }
  assert.deepEqual(find('003'), [])
})
test('clears, handles empty profiles and does not mix different people', () => {
  assert.deepEqual(find('ali noel'), [])
  assert.deepEqual(find('missing'), [])
  assert.deepEqual(find('   '), families)
  assert.deepEqual(find('West'), [families[1]])
})
