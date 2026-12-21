const assert=require('node:assert/strict')
const test=require('node:test')
const ts=require('typescript')
const fs=require('node:fs')
function compile(path,imports) {
  const mod={}
  const src=fs.readFileSync(require.resolve('../../src/'+path+'.ts'),'utf8')
  new Function('exports','require',ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(mod,name=>imports[name])
  return mod
}
const lib=compile('lib/ownerMembershipMail',{})
const sample=(kind,x)=>({kind,occurred_at:'2026-12-21T17:00:00Z',data:{cash:0,refund:0,operator:'Admin',...x}})
const sale=sample('create',{name:'<Test>',price:4500,cash:3000,due:1500,catalog:5250,receipt:'a',method:'cash'})
const report=sample('daily',{from:'2026-12-20T21:00:00Z',to:'2026-12-21T21:00:00Z'})
test('partial payment separates the sale, receipt and balance and escapes names',()=>{
 const mail=lib.alertEmail(sale)
 assert.match(mail.html,/&lt;Test&gt;/)
 assert.match(mail.text,/Balance due · 1,500 EGP/)
 assert.match(mail.text,/Amount below list price · 750 EGP/)
 assert.match(mail.text,/19:00/)
})
test('Cairo close excludes credit and cancelled amounts and reclassifies corrected receipts',()=>{
 const mail=lib.dailyEmail(report,[sale,sample('settle',{cash:1500,method:'card'}),sample('cancel',{}),
   sample('upgrade',{cash:3500,credit:2500,price:6000,method:'instapay'}),sample('refund',{refund:200}),
   sample('correction',{receipt:'a',paymentAmount:3000,method:'card'})])
 const text=mail.text
 for(const line of ['23:00','Total collected · 8,000','Net collected · 7,800','Card · 4,500','Net · Admin · 7,800','Sales at final prices · 10,500']) assert.ok(text.includes(line),line)
})
test('worker refuses unauthenticated input and retries only with the same provider key and recipient',async()=>{
 const writes=[],sent=[]
 const db={rpc:async(_,args)=>args.token==='a'.repeat(36)?{data:[{...sale,attempts:1,id:'event',lease:'lease',first_attempt:new Date().toISOString()}]}:{error:true},
  from(){return this},update(data){writes.push(data);return this},eq(){return this},select(){return this},single(){return {}}}
 const {POST}=compile('app/api/internal/owner-mail/route',{'@/lib/supabaseAdmin':{createSupabaseAdminClient:()=>db},'@/lib/ownerMembershipMail':lib})
 const old=global.fetch
 const env={...process.env}
 try{
 process.env.RESEND_API_KEY='mock'
 process.env.MAIL_FROM='mock'
 global.fetch=async(_,req)=>{sent.push(req);return {ok:sent.length===2,status:sent.length===2?200:429,json:async()=>({id:'accepted'})}}
 const req=nonce=>({json:async()=>({nonce,to:'override'})})
 assert.equal((await POST(req('b'.repeat(36)))).status,403)
 assert.equal(sent.length,0)
 await POST(req('a'.repeat(36)))
 assert.equal(writes.at(-1).failure,'provider_429')
 await POST(req('a'.repeat(36)))
 assert.equal(writes.at(-1).provider_id,'accepted')
 assert.deepEqual(JSON.parse(sent[0].body).to,['coachsharafdeen@gmail.com'])
 assert.equal(sent[0].headers['Idempotency-Key'],sent[1].headers['Idempotency-Key'])
 }finally{global.fetch=old;process.env=env}
})

test('English email subjects, body and profile link use Cairo dates throughout the year',()=>{
 const mail=lib.alertEmail(sample('settle',{member:'a'.repeat(36),name:'Sam',due:10,cash:1250.25,method:'cash'}))
 assert.equal(mail.subject,'ATOM | Partial payment | +1,250.25 EGP · Sam')
 assert.match(mail.html,/View member profile/)
 assert.match(mail.text,/Payment method · Cash/)
 const daily=lib.dailyEmail(report,[sale])
 assert.equal(daily.subject,'ATOM | Daily membership report · 21 Dec 2026 | 3,000 EGP net')
 const summer=lib.dailyEmail(sample('daily',{from:'2026-07-31T20:00:00Z',to:'2026-08-01T20:00:00Z'}),[])
 assert.match(summer.text,/1 Aug 2026, 23:00/)
 assert.match(summer.html,/Reporting period \(Cairo time\)/)
})
