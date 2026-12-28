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
  const mocks={'@/lib/waAssistant':compile('src/lib/waAssistant.ts'),'next/server':{NextResponse:Response},'@/lib/session':{getSessionUser:async()=>role?{role}:null},'@/lib/supabaseAdmin':{},'@/lib/whatsappCloud':{}}
  const prefix='src/app/api/admin/prospects/whatsapp/'
  const api=compile(prefix+'route.ts',mocks)
  for(const handler of [api.GET,api.POST,compile(prefix+'suggest/route.ts',mocks).POST]){
   assert.equal((await handler()).status,403)
  }
 }
})
const assistant=compile('src/lib/waAssistant.ts')
test('multilingual fallback uses active membership data, strips contact and site identifiers',()=>{
 const rates=[{name:'1 month',price_egp:2200}]
 assert.match(assistant.quickReply('Les tarifs ?', 'auto', rates),/1 mois — 2200 EGP/)
 assert.match(assistant.quickReply('بكام الاشتراك', 'auto', rates),/شهر — 2200 جنيه/)
 assert.match(assistant.quickReply('Fees?', 'en', rates),/1 month — 2200 EGP/)
 assert.doesNotMatch(assistant.quickReply('Fees?', 'en', []),/2200/)
 assert.doesNotMatch(assistant.cleanText('Hi [ATOM-code] test@example.com +201234567890 https://example.com'),/ATOM|example|2012/)
})
test('assistant rejects stale or expired drafts and never sends via Meta',async t=>{
 const old=process.env.OPENAI_API_KEY
 const original=global.fetch
 t.after(()=>{global.fetch=original;if(old===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=old})
 let age=0
 const mock={from(table){
   const data=table==='crm_whatsapp_conversations'?{last_inbound_at:new Date(Date.now()-age).toISOString()}:
     table==='crm_whatsapp_messages'?[{id:'one',direction:'inbound',message_type:'text',body:'Prix? test@example.com'}]:
     table==='packages_pricing'?[{name:'1 month',price_egp:2200}]:[]
   return new Proxy({data},{get(obj,k,proxy){return k==='then'?undefined:k==='data'?data:()=>proxy}})
 }}
 const api=compile('src/app/api/admin/prospects/whatsapp/suggest/route.ts',{
  '@/lib/waAssistant':assistant,'@/lib/session':{getSessionUser:async()=>({role:'super_admin'})},
  '@/lib/supabaseAdmin':{createSupabaseAdminClient:()=>mock}
 })
 const run=(message_id='one')=>api.POST({json:async()=>({conversation_id:'a'.repeat(36),message_id})})
 let calls=[]
 global.fetch=async(url,options)=>{
   calls.push([url,JSON.parse(options.body)])
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Bonjour'}]}]})
 }
 delete process.env.OPENAI_API_KEY
 assert.equal((await (await run()).json()).source,'template')
 process.env.OPENAI_API_KEY='mock'
 assert.equal((await run('older')).status,409)
 age=24*3600000
 assert.equal((await run()).status,409)
 assert.equal(calls.length,0)
 age=0
 assert.equal((await (await run()).json()).source,'ai')
 assert.equal(calls.length,1)
 assert.equal(calls[0][0],'https://api.openai.com/v1/responses')
 assert.equal(calls[0][1].store,false)
 assert.match(calls[0][1].input,/2200/)
 assert.doesNotMatch(calls[0][1].input,/example.com/)
})
