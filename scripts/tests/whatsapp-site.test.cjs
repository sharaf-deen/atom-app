const test=require('node:test')
const assert=require('node:assert/strict')
const ts=require('typescript')
const fs=require('node:fs')
function compile(path, mocks={}) {
 const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 const result={}
 Function('exports','require',code)(result,name=>mocks[name]||require(name))
 return result
}
const {webCode,readWebCode}=compile('src/lib/waWebsite.ts')
test('new signed references expire and reject changes',()=>{
 const code=webCode('test')
 assert.equal(readWebCode('Hi '+code,'test'),code)
 assert.equal(readWebCode(code,'different'),null)
 assert.equal(readWebCode(code,'test',Date.now()+86401000),null)
 assert.equal(readWebCode('Hello','test'),null)
 assert.notEqual(webCode('test'),code)
})
test('non owners cannot load, send or suggest',async()=>{
 for(const role of ['admin','reception','coach',null]){
  const mocks={'next/server':{NextResponse:Response},'@/lib/session':{getSessionUser:async()=>role?{role}:null},'@/lib/supabaseAdmin':{},'@/lib/whatsappCloud':{}}
  const prefix='src/app/api/admin/prospects/whatsapp/'
  const api=compile(prefix+'route.ts',mocks)
  for(const handler of [api.GET,api.POST,compile(prefix+'suggest/route.ts',mocks).POST]){
   assert.equal((await handler()).status,403)
  }
 }
})
