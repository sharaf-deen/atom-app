const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
function read(name) {
  const lib = {}
  const source = fs.readFileSync(require.resolve('../../src/lib/'+name+'.ts'),'utf8')
  new Function('exports',ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020
  }}).outputText)(lib)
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
    for(const label of ['Search','Save visitor','Mark attended','Create member']) assert.ok(html.includes(label),label)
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
