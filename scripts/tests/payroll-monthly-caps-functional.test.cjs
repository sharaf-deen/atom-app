'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const source = fs.readFileSync(path.resolve(__dirname, '../../src/app/api/staff-payroll/hybrid-calculation/route.ts'), 'utf8')
const begin = source.indexOf("      const monthlyCap = monthStart >= '2026-11-01'")
const end = source.indexOf("      row.adjustment_breakdown = staffAdjustments", begin)
assert.ok(begin > 0 && end > begin, 'Must extract the REAL application salary-cap implementation')
const capBody = source.slice(begin, end)
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100
// Run the actual TypeScript-compatible calculation block in isolation. No copied implementation.
const applyCap = new Function('row', 'monthStart', 'round2', 'json',
  'MONTHLY_ADMIN_TOTAL_CAP', 'MONTHLY_HEAD_COACH_TOTAL_CAP',
  'adminSalaryCaps', capBody)
const json = (status, payload) => ({ status, ...payload })
const fortyKIds = new Set([
  '47962c81-d283-4724-b409-3ecdc54fa506',
  'd55001d9-b39a-447f-8c8f-f956c9d9149b',
  'f7615fbb-d77a-4655-ab2a-0dd564ba1a0a',
])
const staffIds = {
  Ammar: '47962c81-d283-4724-b409-3ecdc54fa506',
  Shehab: 'd55001d9-b39a-447f-8c8f-f956c9d9149b',
  Shawki: 'f7615fbb-d77a-4655-ab2a-0dd564ba1a0a',
}
function salary({name, role, guarantee, variable, deduction=0, bonus=0, weights=[1, 2]}){
  const netAdjustment=bonus-deduction
  return {
    staff_name_snapshot:name,staff_user_id:staffIds[name]??'unlisted-staff',staff_role_snapshot:role,guaranteed_compensation:guarantee,
    non_coaching_variable_pay:variable, task_compensation:variable,dynamic_task_supplement:variable,
    net_manual_adjustment:netAdjustment, manual_bonus:bonus,manual_deduction:deduction,
    salary_before_adjustments:round2(guarantee+variable),
    calculated_salary:round2(guarantee+variable+netAdjustment),
    task_rate_breakdown:weights.map(w=>({
      is_coaching:false,weighted_hours:w,actual_hours:w,
      amount:0,dynamic_supplement:0,effective_hourly_rate:0
    })),
  }
}
function run(row,month='2026-11-01',capOverrides={}){
  const adminSalaryCaps = {
    [staffIds.Ammar]: 40000,
    [staffIds.Shehab]: 40000,
    [staffIds.Shawki]: 40000,
    'unlisted-staff': 20000,
    ...capOverrides,
  }
  const error=applyCap(row,month,round2,json,20000,100000,adminSalaryCaps)
  return {row,error}
}
test('real block includes Sharaf 20k advance inside total 100k entitlement',()=>{
 const row=salary({name:'Sharaf',role:'head_coach',guarantee:37450,variable:108644.64,deduction:20000})
 const {error}=run(row)
 assert.equal(error,undefined)
 assert.equal(row.calculated_salary,80000)
 assert.equal(row.manual_deduction,20000)
 assert.equal(row.non_coaching_variable_pay,62550)
 assert.equal(row.salary_before_adjustments,100000)
 assert.equal(round2(row.task_rate_breakdown.reduce((sum,line)=>sum+line.amount,0)),62550)
})
test('real block caps Ammar entitlement at 40k including coaching and reallocates only among his tasks',()=>{
 const row=salary({name:'Ammar',role:'reception',guarantee:7200,variable:33660.44})
 run(row)
 assert.equal(row.calculated_salary,40000)
 assert.equal(row.non_coaching_variable_pay,32800)
 assert.equal(round2(row.task_rate_breakdown.reduce((sum,line)=>sum+line.dynamic_supplement,0)),32800)
})
test('payroll admin classification caps Shehab coach-login at 40k',()=>{
 const row=salary({name:'Shehab',role:'admin',guarantee:8400,variable:50000})
 run(row)
 assert.equal(row.calculated_salary,40000)
})
test('Shawki under threshold unchanged and nonadmin coach unaffected',()=>{
 const shawki=salary({name:'Shawki',role:'admin',guarantee:1600,variable:11907.26})
 const coach=salary({name:'Hamza',role:'coach',guarantee:4000,variable:23000})
 run(shawki); run(coach)
 assert.equal(shawki.calculated_salary,13507.26)
 assert.equal(coach.calculated_salary,27000)
})
test('before November 2026 no cap applies',()=>{
 const row=salary({name:'Sharaf',role:'head_coach',guarantee:37450,variable:108644.64,deduction:20000})
 run(row,'2026-10-01')
 assert.equal(row.calculated_salary,126094.64)
})
test('bonus counts toward cap and deduction never increases available variable',()=>{
 const row=salary({name:'Admin',role:'admin',guarantee:8000,variable:20000,bonus:1000,deduction:2000})
 run(row)
 assert.equal(row.calculated_salary,18000)
 assert.equal(row.non_coaching_variable_pay,11000)
})
test('guarantee above cap fails rather than suppressing guaranteed coaching',()=>{
 const row=salary({name:'Admin',role:'admin',guarantee:21000,variable:1000})
 const {error}=run(row)
 assert.deepEqual(error,{status:409,ok:false,error:'PAYROLL_GUARANTEE_EXCEEDS_CAP',details:'Admin'})
})
test('cap allocation blocks missing weighted tasks rather than fabricating pay',()=>{
 const row=salary({name:'Admin',role:'admin',guarantee:19000,variable:5000,weights:[0,0]})
 const {error}=run(row)
 assert.deepEqual(error,{status:409,ok:false,error:'PAYROLL_CAP_TASK_BREAKDOWN_MISSING',details:'Admin'})
})
test('excess variable remains unallocated; does not increase head coach',()=>{
 const sharaf=salary({name:'Sharaf',role:'head_coach',guarantee:37450,variable:108644.64,deduction:20000})
 const ammar=salary({name:'Ammar',role:'reception',guarantee:7200,variable:33660.44})
 const shehab=salary({name:'Shehab',role:'admin',guarantee:8400,variable:9312.40})
 const shawki=salary({name:'Shawki',role:'admin',guarantee:1600,variable:11907.26})
 const rows=[sharaf,ammar,shehab,shawki]
 const before=rows.reduce((sum,row)=>sum+row.non_coaching_variable_pay,0)
 rows.forEach(row=>run(row))
 const after=rows.reduce((sum,row)=>sum+row.non_coaching_variable_pay,0)
 assert.equal(round2(before-after),46955.08)
 assert.equal(sharaf.calculated_salary,80000)
 assert.equal(ammar.calculated_salary,40000)
 assert.equal(shehab.calculated_salary,17712.40)
 assert.equal(shawki.calculated_salary,13507.26)
})

test('Head Coach bonus counts toward cap, advance never expands entitlement',()=>{
 const row=salary({name:'Sharaf',role:'head_coach',guarantee:37450,variable:108644.64,deduction:20000,bonus:1000})
 run(row)
 assert.equal(row.salary_before_adjustments,99000)
 assert.equal(row.calculated_salary,80000)
 assert.equal(row.non_coaching_variable_pay,61550)
})
test('Head Coach guarantee + manual bonus above 100k must fail closed even with big advance',()=>{
 const row=salary({name:'Sharaf',role:'head_coach',guarantee:99000,variable:1000,deduction:20000,bonus:2000})
 const {error}=run(row)
 assert.deepEqual(error,{status:409,ok:false,error:'PAYROLL_GUARANTEE_EXCEEDS_CAP',details:'Sharaf'})
})

test('Shawki is capped at 40k when his variable pay rises',()=>{
 const row=salary({name:'Shawki',role:'admin',guarantee:1600,variable:51000})
 run(row)
 assert.equal(row.calculated_salary,40000)
 assert.equal(row.non_coaching_variable_pay,38400)
})
test('unlisted admin remains capped at 20k, not 40k',()=>{
 const row=salary({name:'Other Admin',role:'admin',guarantee:5000,variable:45000})
 run(row)
 assert.equal(row.calculated_salary,20000)
})

test('Owner may select different caps for each admin every month', () => {
 const ammar=salary({name:'Ammar',role:'reception',guarantee:7200,variable:70000})
 const shehab=salary({name:'Shehab',role:'admin',guarantee:8400,variable:70000})
 const shawki=salary({name:'Shawki',role:'admin',guarantee:1600,variable:70000})
 const overrides={
  [staffIds.Ammar]:30000,
  [staffIds.Shehab]:25000,
  [staffIds.Shawki]:45000,
 }
 for(const row of [ammar,shehab,shawki]) run(row,'2026-11-01',overrides)
 assert.equal(ammar.calculated_salary,30000)
 assert.equal(shehab.calculated_salary,25000)
 assert.equal(shawki.calculated_salary,45000)
})

test('November advances reduce capped balances exactly once',()=>{
 for(const [name,role,deduction,expected] of [['Ammar','reception',3000,37000],['Shehab','admin',4000,36000]]){
  const row=salary({name,role,guarantee:8000,variable:70000,deduction})
  assert.equal(run(row).error,undefined)
  assert.equal(row.salary_before_adjustments,40000)
  assert.equal(row.calculated_salary,expected)
  assert.equal(row.manual_deduction,deduction)
 }
})
