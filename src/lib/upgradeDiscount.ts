export function parseUpgradeDiscount(mode: unknown, value: unknown) {
  if (typeof mode !== 'string') return null
  if (['none','active','family15','family20'].includes(mode)) {
    return value == null ? {p_discount_mode:mode,p_discount_value:null} : null
  }
  if (mode !== 'percent' && mode !== 'amount') return null
  if (typeof value !== 'string' || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null
  const n = Number(value)
  if (n <= 0 || (mode === 'percent' && n >= 100)) return null
  return {p_discount_mode:mode,p_discount_value:n}
}
