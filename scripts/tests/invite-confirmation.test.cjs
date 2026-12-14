const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const code = ts.transpileModule(fs.readFileSync('src/lib/inviteConfirmation.ts','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}
}).outputText
const helpers = {}
new Function('exports', code)(helpers)
const {confirmationLink,readInvitation} = helpers
const token = 'a'.repeat(64)
const base = 'https://academy.example/auth/complete-invite'
for(const purpose of ['invite','recovery']) {
  test(purpose + ' stays in the fragment and keeps the family destination', () => {
    const url = new URL(confirmationLink({hashed_token:token,verification_type:purpose}, base+'?next=%2Ffamily'))
    assert.equal(url.searchParams.get('next'),'/family')
    assert.equal(url.searchParams.get('confirm'),'1')
    assert.deepEqual(readInvitation(url.hash),{token_hash:token,type:purpose})
    url.hash=''
    assert.ok(!url.href.includes(token))
    assert.equal(readInvitation(url.hash),null)
  })
}
test('rejects unrecognized, partial and insecure invitation links',()=>{
  assert.equal(confirmationLink({hashed_token:token,verification_type:'email_change'},base),'')
  assert.equal(confirmationLink({hashed_token:token,verification_type:'invite'},base.replace('https','http')),'')
  assert.equal(readInvitation('#atom_invite=short&purpose=invite'),null)
  assert.equal(readInvitation('#atom_invite='+token),null)
})
