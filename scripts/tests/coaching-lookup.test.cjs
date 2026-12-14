const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
function load(path, imports={}) {
  const out = {}
  const {outputText} = ts.transpileModule(fs.readFileSync(path,'utf8'), {
    compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}
  })
  new Function('exports','require',outputText)(out, key=>imports[key] || require(key))
  return out
}
const rbac=load('src/lib/rbac.ts')
const helpers=load('src/lib/memberLookup.ts')
async function run(role, query) {
  const calls=[]
  const member={first_name:'Test',last_name:'Person',member_id:'ATOM-000511',user_id:'example',
    date_of_birth:'2015-12-15',phone:'private',email:'private',role:'member',created_at:'2026-03-01'}
  const db={from(table){
    const chain={then(resolve){resolve({count:1,data:table==='profiles'?[member]:[
      {member_id:'example',start_date:'2027-01-01',end_date:'2027-03-01',subscription_type:'time'}
    ]})}}
    for(const op of ['select','in','is','order','range','or','eq'])chain[op]=(...args)=>{calls.push([op,...args]);return chain}
    return chain
  }}
  const {GET}=load('src/app/api/members/search/route.ts',{
    '@/lib/memberLookup':helpers,'@/lib/rbac':rbac,'@/lib/cairoTime':{cairoTodayDateOnly:()=> '2026-12-14'},
    '@/lib/session':{getSessionUser:async()=>role?{role}:null},'@/lib/supabaseAdmin':{createSupabaseAdminClient:()=>db},
  })
  const response=await GET(new Request('https://example.test/?'+query))
  return {status:response.status,body:await response.json(),calls}
}
for(const role of ['coach','assistant_coach','head_coach']) test(role+' can look up a full name without private fields',async()=>{
  const {body,status,calls}=await run(role,'lookup=1&q=Test+Person&limit=200')
  assert.equal(status,200)
  assert.equal(calls.filter(([op])=>op==='or').length,2)
  assert.deepEqual(calls.find(([op])=>op==='range'),['range',0,9])
  assert.deepEqual(Object.keys(body.items[0]).sort(),['age','created_at','first_name','is_active','last_name','member_id','user_id'])
  assert.equal(body.items[0].age,10)
  assert.equal(body.items[0].is_active,false)
  assert.equal(rbac.canAccessMembersList(role),false)
  assert.equal(rbac.canOpenOtherMemberProfile(role),true)
})
test('assistants cannot browse or search by contact details',async()=>{
  for(const query of ['q=Test','lookup=1','lookup=1&q=x@example.com','lookup=1&q=01012345678','lookup=1&q=%25%25']) {
    const {status,calls}=await run('assistant_coach',query)
    assert.ok([403,400].includes(status))
    assert.equal(calls.length,0)
  }
})
test('IDs are normalized and exact',async()=>{
  for(const id of ['0511','ATOM-000511','atom511']){
    const {calls}=await run('assistant_coach','lookup=1&q='+id)
    assert.deepEqual(calls.find(([op])=>op==='eq'),['eq','member_id','ATOM-000511'])
  }
})
test('lookup is only available to coaching roles',async()=>{
  for(const role of [null,'reception','admin','super_admin','member','champion','vip','scan_terminal']){
    assert.equal((await run(role,'lookup=1&q=Test')).status,role?403:401)
  }
  assert.equal((await run('admin','q=Test')).status,200)
})
