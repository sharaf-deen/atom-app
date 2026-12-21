const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
function read(name) {
  const lib = {}
  const source = fs.readFileSync(require.resolve('../../src/lib/'+name+'.ts'),'utf8')
  new Function('exports','require',ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020
  }}).outputText)(lib,path=>read(path.replace('./','')))
  return lib
}
const { nextContact, matchesQueue, visitorPhone } = read('visitorFollowup')
const { cairoTodayDateOnly } = read('cairoTime')
const today = '2026-12-21'
const trial = { status:'attended',trial_attended_at:'2026-12-13T23:00:00Z',
  follow_up_due_at:'2026-12-20T23:00:00Z',free_trial_used:true }
const due = row => nextContact(row,cairoTodayDateOnly)
const matches = (row,key) => matchesQueue({...row,due:due(row)},key,today,'staff')
test('first reminder uses Cairo time and survives a pre-trial note',()=>{
  assert.equal(due(trial),today)
  assert.ok(matches({...trial,revision:'a',last_event_at:'2026-12-10'},'today'))
})
test('repeat contact supersedes initial reminder and can be cleared',()=>{
  const row = {...trial,status:'followed_up',revision:'a',last_event_at:'2026-12-19',
    next_date:'2026-12-20',assigned_to:'staff',outcome:'interested'}
  for(const key of ['overdue','mine','interested','attended']) assert.ok(matches(row,key))
  assert.equal(due({...row,next_date:null}),null)
  assert.equal(due({...row,next_date:'2026-12-23'}),'2026-12-23')
  assert.equal(due({...trial,status:'followed_up'}),null)
})
test('no sales reminders for closed, subscribed or opted-out visitors',()=>{
  for(const change of [{has_subscription:true},{status:'closed'},{outcome:'not_interested'}]){
    const row={...trial,...change}
    assert.equal(due(row),null)
    for(const key of ['today','overdue','attended','unassigned']) assert.equal(matches(row,key),false)
  }
})
test('past bookings need an attendance check, not an assumed visit',()=>{
  const booking={status:'booked',trial_date:'2026-12-20'}
  assert.equal(matches(booking,'missed'),true)
  assert.equal(matches(booking,'attended'),false)
  assert.equal(matches({...booking,trial_date:today},'missed'),false)
})
test('Egyptian and international WhatsApp numbers',()=>{
  assert.equal(visitorPhone('010 1234 5678'),'201012345678')
  assert.equal(visitorPhone('0033 612345678'),'33612345678')
  assert.equal(visitorPhone('+20 10 12345678'),'201012345678')
  assert.equal(visitorPhone(null),'')
})

test('desk staff can process visitors but only super admins can manage follow-ups',()=>{
  const { APP_ROLES, canAccessVisitorTrials, canManageVisitorFollowup } = read('rbac')
  assert.deepEqual(APP_ROLES.filter(canAccessVisitorTrials).sort(), ['admin','reception','super_admin'])
  assert.deepEqual(APP_ROLES.filter(canManageVisitorFollowup), ['super_admin'])
  assert.equal(canManageVisitorFollowup(null),false)
})

test('Visitors protects private searches, controls and server actions by role', async()=>{
  const React = require('react')
  const {renderToStaticMarkup} = require('react-dom/server')
  const source = fs.readFileSync(require.resolve('../../src/app/admin/visitors/page.tsx'),'utf8')
  const js = ts.transpileModule(source+'\nexport {recordFollowup,closeVisitorAction}',{compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020
  }}).outputText
  const wrapper = ({children,label,subtitle})=>React.createElement('div',null,label,subtitle,children)
  const ui = new Proxy({__esModule:true},{get:(obj,key)=>obj[key] || wrapper})
  for(const role of ['admin','reception','super_admin']) {
    const page = {}
    const reads = []
    const admin = {from(table){
      reads.push(table)
      const row = {id:'1',first_name:'Sample',status:'booked',trial_date:'2026-12-01',
        latest_note:'privatecontent',revision:'a',source_key:'walk_in'}
      const query = {data:table.endsWith('_queue')?[row]:[], select(){return this},eq(){return this},
        is(){return this},order(){return this},in(){return this},range(){return this}}
      return query
    }}
    new Function('exports','require',js)(page,name=>{
      if(name==='react/jsx-runtime') return require(name)
      if(name==='next/navigation') return {redirect:()=>{throw Error('redirected')}}
      if(name==='@/lib/requestCache') return {getSessionUserCached:()=>({role,id:'user'}),getSupabaseAdminClientCached:()=>admin}
      if(name.startsWith('@/lib/')) return read(name.slice(6))
      return ui
    })
    const html = renderToStaticMarkup(await page.default({searchParams:{q:'Sample',attended:'1'}}))
    for(const label of ['Search','Save visitor','Create member']) assert.ok(html.includes(label),label)
    assert.doesNotMatch(html,/Mark attended/)
    if(role==='super_admin'){
      assert.match(html,/privatecontent/)
      assert.match(html,/Follow-up queues/)
      assert.ok(reads.includes('visitor_followup_events'))
      continue
    }
    assert.doesNotMatch(html,/privatecontent|Follow.up|Overdue|Unassigned|Close|Activity history/i)
    const hidden = await page.default({searchParams:{q:'privatecontent',queue:'overdue',state:'followed_up'}})
    assert.doesNotMatch(renderToStaticMarkup(hidden),/Sample/)
    for(const action of [page.recordFollowup,page.closeVisitorAction]) await assert.rejects(action(null),/redirected/)
    assert.deepEqual(reads,['visitor_desk_queue','visitor_desk_queue'])
  }
})

test('Cairo follow-up distinguishes overdue minutes from upcoming reminders',()=>{
 const {dueTime,matchesQueue}=read('visitorFollowup')
 const row={...trial,next_local:today+'T14:30:00',due:today}
 assert.equal(dueTime(row,today),today+'T14:30')
 assert.equal(matchesQueue(row,'overdue',today,'me',today+'T14:29'),false)
 assert.equal(matchesQueue(row,'overdue',today,'me',today+'T14:31'),true)
 assert.equal(dueTime(row,null),null)
})

test('Visitors shares the Prospects preview and only saves the exact draft after confirmation',async()=>{
 const React=require('react')
 const {renderToStaticMarkup}=require('react-dom/server')
 let request,opened,saved
 const props={id:'v',phone:'01012345678',email:'test@example.org',name:'Test',staff:[],today,trialDate:today,templates:[],save:async f=>{saved=f}}
 const state={useState(value){return value===null?[request,r=>{request=r}]:[value,()=>{}]},useRef:()=>({current:{}})}
 const code=fs.readFileSync(require.resolve('../../src/app/admin/visitors/VisitorActions.tsx'),'utf8')
 const mod={}
 const mock=({label,children})=>React.createElement('span',null,label,children)
 const imports={'react':state,'react-dom':{createPortal:x=>x},'react/jsx-runtime':require('react/jsx-runtime'),
  '@/lib/cairoTime':read('cairoTime'),'@/lib/visitorFollowup':read('visitorFollowup'),
  '@/components/admin/ProspectMessageComposer':{default:'composer'}}
 new Function('exports','require','window','document','FormData',ts.transpileModule(code,{compilerOptions:{
  jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020
 }}).outputText)(mod,n=>imports[n]||{default:mock},{open:url=>{opened=url}},{body:{}},class extends FormData {constructor(){super()}})
 const card=mod.default(props)
 const html=renderToStaticMarkup(card)
 for(const label of ['WhatsApp','Call','Email','Details','Status','Assigned to','Next follow-up','Save']) assert.ok(html.includes(label),label)
 card.props.children[0].props.children[0].props.onClick()
 const composer=mod.default(props).props.children.at(-1)
 assert.equal(composer.type,'composer')
 assert.equal(request.prospect.status,'trial_booked')
 const message='Trial? & مرحباً'
 await composer.props.onInitiate(request,'',message)
 assert.equal(opened,'https://wa.me/201012345678?text='+encodeURIComponent(message))
 assert.equal(saved,undefined)
 await composer.props.onConfirmSent(request,message,'2026-12-23T21:30:00Z')
 assert.equal(saved.get('confirmed_body'),message)
 assert.equal(saved.get('reminder'),'2026-12-23T23:30')
 assert.equal(saved.get('stage'),'awaiting_reply')
 assert.equal(saved.get('channel'),'whatsapp')
})

test('on-site registration records one free trial and a Cairo day-seven follow-up',()=>{
  const {visitorRegistration}=read('visitorRegistration')
  const now=new Date('2026-12-20T22:30:00Z')
  const visit=visitorRegistration(today,now)
  assert.equal(visit.status,'attended')
  assert.equal(visit.trial_attended_at,now.toISOString())
  assert.equal(visit.free_trial_used,true)
  assert.equal(due(visit),'2026-12-28')
  assert.equal(matches(visit,'attended'),true)
  for(const date of ['2026-12-20','2026-12-22']) assert.deepEqual(visitorRegistration(date,now),{status:'booked'})
  assert.equal(due(visitorRegistration('2026-04-20',new Date('2026-04-20T21:59:00Z'))),'2026-04-27')
})
