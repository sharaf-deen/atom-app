import { stableHash } from './staffPayrollIntegrity'

type Adjustment = {
  id: string
  target_month: string
  original_month: string
  status: string
  adjustment_amount: number | string
}

export function buildFinancialCarryForward(month: string, rows: Adjustment[]) {
  const seen = new Set<string>()
  const entries = rows.map(row => {
    if (!row.id || seen.has(row.id) || row.target_month !== month || row.original_month >= month || row.status !== 'approved') {
      throw new Error('INVALID_FINANCIAL_ADJUSTMENT')
    }
    seen.add(row.id)
    const amount = Number(row.adjustment_amount)
    const cents = Math.round(amount * 100)
    if (!Number.isSafeInteger(cents) || Math.abs(amount * 100 - cents) > 0.00001 || cents === 0) throw new Error('INVALID_FINANCIAL_ADJUSTMENT_AMOUNT')
    return {id:row.id, original_month:row.original_month, target_month:row.target_month, cents}
  }).sort((a,b)=>a.id.localeCompare(b.id))
  const totalCents = entries.reduce((sum,row)=>sum+row.cents,0)
  if (!Number.isSafeInteger(totalCents)) throw new Error('FINANCIAL_ADJUSTMENT_OVERFLOW')
  return { entries, total:totalCents/100, hash:stableHash(entries) }
}

export function adjustedOperatingResult(netRevenue: number, operatingExpenses: number, carryForward: number) {
  const values = [netRevenue,operatingExpenses,carryForward].map(value=>Math.round(value*100))
  if (!values.every(Number.isSafeInteger)) throw new Error('INVALID_OPERATING_RESULT')
  const cents = values[0]-values[1]+values[2]
  if (!Number.isSafeInteger(cents)) throw new Error('OPERATING_RESULT_OVERFLOW')
  return cents/100
}
