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
