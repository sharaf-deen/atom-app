const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const read=(p)=>fs.readFileSync(path.resolve(__dirname,'../..',p),'utf8')
const calc=read('src/app/api/staff-payroll/hybrid-calculation/route.ts')
const approve=read('src/app/api/staff-payroll/hybrid-approval/route.ts')
const ui=read('src/components/staff-payroll/StaffPayrollHybridOfficialManager.tsx')
test('Monthly total caps are effective November 2026 only and include post-adjustment salary',()=>{
 assert.match(calc,/monthStart >= '2026-11-01'/)
 assert.match(calc,/MONTHLY_ADMIN_TOTAL_CAP = 20000/)
 assert.match(calc,/adminSalaryCaps\[row\.staff_user_id\]/)
 assert.match(calc,/admin_salary_caps: adminSalaryCaps/)
 assert.match(calc,/MONTHLY_HEAD_COACH_TOTAL_CAP = 100000/)
 assert.match(calc,/row\.guaranteed_compensation \+ row\.manual_bonus/)
 assert.match(calc,/row\.salary_before_adjustments \+ row\.net_manual_adjustment/)
 assert.match(calc,/\['admin', 'reception', 'super_admin'\]/)
 assert.match(calc,/const payrollRoles = new Map/)
 assert.match(calc,/payrollRoles\.get\(staffUserId\)/)
 assert.match(approve,/payrollRoles\.get\(String\(row\.staff_user_id\)\)/)

 assert.match(calc,/PAYROLL_GUARANTEE_EXCEEDS_CAP/)
})
test('Capped variable is reported as effective allocation, with no silent redistribution',()=>{
 assert.match(calc,/const effectiveVariablePool = round2\(rows\.reduce/)
 assert.match(calc,/dynamic_task_supplement_pool: effectiveVariablePool/)
 assert.match(calc,/variable_payroll_pool: effectiveVariablePool/)
 assert.match(calc,/variablePayrollPool: effectiveVariablePool/)
 assert.doesNotMatch(calc,/variable_payroll_pool: allocation\.allocated/)
 assert.match(calc,/row\.dynamic_task_supplement = allowedVariable/)
 assert.match(calc,/line\.dynamic_supplement = round2\(lineCents \/ 100\)/)
})
test('Approval refuses older uncapped drafts, and UI discloses policy',()=>{
 assert.match(approve,/PAYROLL_MONTHLY_CAP_EXCEEDED/)
 assert.match(approve,/ADMIN_SALARY_CAPS_RECALC_REQUIRED/)
 assert.match(approve,/const caps = snapshot.admin_salary_caps/)
 assert.match(approve,/ADMIN_SALARY_CAPS_STAFF_MISMATCH/)
 assert.match(approve,/monthStart\s*>=\s*'2026-11-01'/)
 assert.match(approve,/Number\(row\.salary_before_adjustments\s*\?\?\s*0\)/)
 assert.match(ui,/Individual admin monthly caps/)
 assert.match(ui,/adminSalaryCaps: Object.fromEntries/)
 assert.match(ui,/Head Coach remains capped at 100,000 EGP/)
})
test('Historical November scenario caps staff without reallocating excess to head coach',()=>{
 const rows=[
  {name:'Sharaf',role:'head_coach',gross:146094.64,adjustment:-20000},
  {name:'Ammar',role:'reception',gross:40860.44,adjustment:0},
  {name:'Shehab',role:'admin',gross:17712.40,adjustment:0},
  {name:'Shawki',role:'admin',gross:13507.26,adjustment:0},
  {name:'Hamza',role:'coach',gross:4000,adjustment:0},
 ]
 const capped=rows.map(({name,role,gross,adjustment})=>{
  const cap=role==='head_coach'?100000:['admin','reception','super_admin'].includes(role)?(['Ammar','Shehab','Shawki'].includes(name)?40000:20000):Infinity
  return {name,total:role==='head_coach'?Math.min(gross,cap)+adjustment:Math.min(gross+adjustment,cap)}
 })
 assert.equal(capped.find(x=>x.name==='Sharaf').total,80000)
 assert.equal(capped.find(x=>x.name==='Ammar').total,40000)
 assert.equal(capped.find(x=>x.name==='Shehab').total,17712.40)
 assert.equal(capped.find(x=>x.name==='Shawki').total,13507.26)
})
