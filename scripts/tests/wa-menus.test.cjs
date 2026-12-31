const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs')
function load(path,mocks={}){
 const mod={}
 const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 Function('exports','require',code)(mod,k=>mocks[k]||require(k))
 return mod
}
const menus=load('src/lib/waMenus.ts')
const {plan,labels}=menus
test('all three languages offer bounded choices and a human exit',()=>{
 for(const language of menus.languages){
  const home=plan(language,{})
  for(const key of Object.keys(labels)){
   const r=plan(key,{language,intent:'trial'})
   assert.ok(r.keys.length<=10&&r.body.length<=1024)
   for(const row of r.interactive.action.sections[0].rows)assert.ok(row.title.length<=24&&row.title.length)
   if(r.keys.length)assert.ok(r.keys.includes('team'))
  }
  assert.ok(home.keys.includes('times'))
  const t=plan('trial',home.profile),g=plan('adult',t.profile),last=plan('beginner',g.profile)
  assert.ok(last.keys.includes('request'))
  assert.equal(plan('request',last.profile).keys.length,0)
  assert.ok(plan('fees',home.profile,{},['3 months · 123 EGP']).body.includes('123 EGP'))
 }
})
test('menu tracks only a new attributed thread, MENU or a contextual list reply',async t=>{
 const original=global.fetch,old=process.env.WA_ACCESS_TOKEN
 t.after(()=>{global.fetch=original;if(old===undefined)delete process.env.WA_ACCESS_TOKEN;else process.env.WA_ACCESS_TOKEN=old})
 process.env.WA_ACCESS_TOKEN='fake'
 let enabled=false,sends=0,mode='inherit',reserved=true,turns=[{id:'input',provider_message_id:'one'}],final
 global.fetch=async(url,o)=>{sends++;assert.equal(JSON.parse(o.body).type,'interactive');return Response.json({messages:[{id:'sent'}]})}
 const {respond}=load('src/lib/waMenuDelivery.ts',{'./waMenus':menus,'./whatsappCloud':{whatsappGraphVersion:()=> 'v27.0'}})
 const db={from(table){
  const data=table.endsWith('conversations')?{id:'thread',menu_mode:mode,menu_profile:{}}:table.endsWith('settings')?{enabled}:turns
  return new Proxy({data},{get(obj,k,p){if(k==='then')return;if(k==='data')return data;if(k==='error')return null;return v=>{if(k==='update')final=v;return p}}})
 },rpc:async()=>({data:reserved?'out':null})}
 const run=(text,linked=false,extra={})=>respond(db,'number','sender',{type:'text',id:'one',text:{body:text},...extra},linked)
 await run('hello',true);assert.equal(sends,0)
 mode='test';await run('hello',true);assert.equal(sends,1);assert.equal(final.status,'queued')
 turns.push({provider_message_id:'prior',menu_options:['en']})
 await run('hello',true);await run('how much?');assert.equal(sends,1)
 await run('MENU');assert.equal(sends,2)
 const pick=(id,parent)=>run('',false,{type:'interactive',context:{id:parent},interactive:{list_reply:{id}}})
 await pick('en','wrong');await pick('fees','prior');assert.equal(sends,2)
 await pick('en','prior');assert.equal(sends,3)
 reserved=false;await run('menu');assert.equal(sends,3)
 reserved=true
 turns[1].menu_options=['request','team']
 const sent=[]
 global.fetch=async(url,o)=>{sent.push(JSON.parse(o.body));return Response.json({messages:[{id:'receipt'}]})}
 db.rpc=async(name,args)=>{assert.equal(name,'atom_wa_handoff');return {data:args.p_choice==='request'?'ack':null}}
 await pick('request','prior')
 await pick('team','prior')
 assert.equal(sent.length,1)
 assert.equal(sent[0].type,'text')
 assert.match(sent[0].text.body,/received your trial/)
 assert.equal(sent[0].interactive,undefined)
 enabled=true
 mode='paused';await run('menu');assert.equal(sent.length,1)
 mode='inherit'
 db.rpc=async(name)=>{assert.equal(name,'atom_wa_menu_reserve');return {data:'out'}}
 await run('hello',true);await run('ordinary text');assert.equal(sent.length,1)
 turns.length=1
 await run('hello');assert.equal(sent.length,1)
 await run('hello',true);assert.equal(sent.length,2)
 assert.equal(sent[1].type,'interactive')
 assert.deepEqual(sent[1].interactive.action.sections[0].rows.map(r=>r.id),['en','fr','ar','team'])
})
test('schedule in local wall time with uniform, venue and shortcuts, localized handoffs',()=>{
 const {sessionLine}=load('src/lib/waMenuDelivery.ts',{'./waMenus':menus,'./whatsappCloud':{}})
 const row={session_date:'2027-01-02',start_time:'19:30:00',uniform_snapshot:'nogi'}
 for(const [language,pattern] of [['en',/Saturday, January 2 — 7:30 PM/],['fr',/samedi 2 janvier — 19:30/],['ar',/السبت/]]){
   const line=sessionLine(row,language)
   assert.match(line,pattern)
   assert.match(line,/No-Gi$/)
   assert.match(sessionLine({...row,uniform_snapshot:'gi'},language),/ · Gi$/)
   assert.doesNotMatch(sessionLine({...row,uniform_snapshot:'none'},language),/Gi/)
   const r=plan('beginner',{group:'kids',intent:'times',language},{},[line])
   assert.ok(r.body.includes(line)&&r.body.includes(labels.address[menus.languages.indexOf(language)]))
   assert.deepEqual(r.keys,['request','fees','back','team'])
   const ack=plan('request',r.profile)
   assert.ok(ack.body.includes(labels.kids[menus.languages.indexOf(language)]))
   assert.notEqual(ack.body,plan('team',r.profile).body)
 }
})
