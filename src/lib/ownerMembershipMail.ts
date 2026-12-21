type Details = {
  name?:string; code?:string; member?:string; program?:string; operator?:string
  plan?:string; previous?:string; sessions?:number; start?:string; end?:string
  price:number; due:number; oldDue?:number; totalPaid:number; credit?:number; catalog?:number
  discount?:number; promotion?:string; cash:number; refund:number; method?:string
  receipt?:string; paymentAmount?:number; paymentDate?:string; oldMethod?:string
  oldDate?:string; oldAmount?:number; days?:number; from:string; to:string
}
export type Entry = {kind:string; occurred_at:string; data:Details}
const labels:Record<string,string> = {
  create:'New membership', renew:'Membership renewal', sale:'Membership sale', upgrade:'Upgrade',
  gift:'Complimentary membership', settle:'Balance payment', refund:'Refund issued',
  cancel:'Membership cancelled', delete:'Membership deleted', correction:'Payment corrected',
  void:'Payment deleted', balance:'Balance adjusted', vip:'VIP access granted',
  extension:'Complimentary extension', reverse:'Extension reversed', earlyEnd:'Membership ended early',
}
const methods:Record<string,string> = {cash:'Cash',card:'Card',instapay:'InstaPay',bank_transfer:'Bank transfer'}
const plans:Record<string,string> = {'1w':'1 week','1m':'1 month','3m':'3 months','6m':'6 months','12m':'12 months',sessions:'Sessions'}
const sales = ['create','renew','sale','upgrade']
const money = (n:number) => Number(n).toLocaleString('en-GB',{maximumFractionDigits:2})+' EGP'
const date = (s?:string, dateOnly=false) => s ? new Date(s).toLocaleString('en-GB',{timeZone:'Africa/Cairo',dateStyle:'medium',timeStyle:!dateOnly && s.length>10?'short':undefined}) : '—'
const method = (v?:string) => v ? methods[v] || v : 'Not specified'
const clean = (s:string) => s.replace(/[\u0000-\u001f\u007f]/g,' ').trim()
const escapeHtml = (s:string) => clean(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
type Rows = [string,string][]
function render(title:string, headline:string, rows:Rows, member?:string) {
  const link = member && /^[0-9a-f-]{36}$/i.test(member) ? 'https://atom-app-one.vercel.app/members/'+member : ''
  return {
    subject:clean('ATOM | '+title+' | '+headline).slice(0,200),
    text:[title,headline,...rows.map(([key,v])=>clean(key+' · '+v)),link].join('\n'),
    html:'<div lang="en" style="background:#f4f4f5;padding:16px;font:15px Arial;color:#171717"><div style="max-width:560px;margin:auto;background:white;border-radius:16px;overflow:hidden">'+
      '<div style="background:#111;color:white;padding:22px"><b style="color:#ff992e">ATOM &nbsp; / &nbsp; FINANCE</b><h2>'+escapeHtml(title)+'</h2>'+escapeHtml(headline)+'</div>'+
      '<table style="border-collapse:collapse;width:100%;font-size:14px">'+rows.map(([key,v])=>
        '<tr style="border-bottom:1px solid #eee"><td style="padding:12px;color:#555">'+escapeHtml(key)+'</td><td align="right" style="padding:12px"><b>'+escapeHtml(v)+'</b></td></tr>').join('')+
      '</table>'+(link?'<p style="padding:16px"><a style="color:#111" href="'+link+'">View member profile →</a></p>':'')+'</div></div>',
  }
}

export function alertEmail({kind,occurred_at,data:d}:Entry) {
  const sale = sales.includes(kind)
  const title = kind==='settle' && d.due>0 ? 'Partial payment' : labels[kind]
  const headline = [d.refund ? '−'+money(d.refund) : d.cash ? '+'+money(d.cash) : 'No payment collected',d.name || d.code].join(' · ')
  const rows:Rows = [['Recorded (Cairo time)',date(occurred_at)],['Member ID',d.code || '—'],['Program',d.program || 'Not recorded']]
  if(d.plan) rows.push(['Plan',(d.previous ? (plans[d.previous] || d.previous)+' → ' : '')+
    (plans[d.plan] || d.plan)+(d.sessions ? ' × '+d.sessions : '')],['Membership period',date(d.start)+' – '+date(d.end)])
  if(d.days) rows.push(['Days',String(d.days)])
  if(sale || kind==='gift'){
    if(d.catalog!=null) rows.push(['List price',money(d.catalog)])
    if(d.discount!=null) rows.push(['Discount'+(d.promotion?' · '+d.promotion:''),money(d.discount)])
    else if(d.catalog!=null) rows.push(['Amount below list price',money(Math.max(0,d.catalog-d.price))])
    rows.push(['Final price',money(d.price)])
    if(d.credit!=null) rows.push(['Transferred credit',money(d.credit)])
    if(d.totalPaid>0 && !d.cash) rows.push(['Review needed','No payment linked to this transaction'])
  }
  if(kind==='correction'||kind==='void'){
    if(d.oldAmount!=null) rows.push(['Before',money(d.oldAmount)+' · '+method(d.oldMethod)+' · '+date(d.oldDate)])
    rows.push([kind==='void'?'Removed payment':'After',money(d.paymentAmount || 0)+' · '+method(d.method)+' · '+date(d.paymentDate)])
  }
  if(d.oldDue!=null) rows.push(['Previous balance',money(d.oldDue)])
  if(d.refund) rows.push(['Refund amount',money(d.refund)])
  else if(sale || kind==='settle'||kind==='gift') rows.push(['Collected now',money(d.cash)])
  if(d.cash || d.refund) rows.push([d.refund?'Refund method':'Payment method',method(d.method)],['Transaction date',date(d.paymentDate)])
  if(kind==='settle') rows.push(['Total paid',money(d.totalPaid)])
  if(d.due!=null && !['delete','cancel','earlyEnd'].includes(kind)) rows.push(['Balance due',money(d.due)])
  rows.push(['Recorded by',d.operator || 'Not recorded'])
  return render(title,headline,rows,d.member)
}

export function dailyEmail(report:Entry, events:Entry[]) {
  const rows:Rows=[['Reporting period (Cairo time)',date(report.data.from)+' – '+date(report.data.to)]]
  const totals=new Map<string,number>(), staff=new Map<string,number>(), modes=new Map<string,number>()
  const add=(map:Map<string,number>,key:string,n:number)=>map.set(key,(map.get(key)||0)+n)
  let sold=0, credit=0, discount=0, gap=0, collected=0, refunds=0, remaining=0, unknown=0
  const corrected=new Map<string,Details>()
  for(const {kind,data:d} of events) if(d.receipt && ['correction','void'].includes(kind))
    corrected.set(d.receipt,kind==='void'?{...d,paymentAmount:0}:d)
  for(const {kind,data:d} of events){
    add(totals,kind,1)
    if(sales.includes(kind)){
      sold+=d.price
      credit+=d.credit||0
      remaining+=d.due||0
      if(d.discount!=null) discount+=d.discount
      else if(d.catalog!=null) gap+=Math.max(0,d.catalog-d.price)
      else unknown++
    }
    const edit=d.receipt && d.cash ? corrected.get(d.receipt) : undefined
    const cash=edit?.paymentAmount ?? d.cash
    collected+=cash
    refunds+=d.refund
    if(cash) add(modes,method(edit?.method || d.method),cash)
    if(cash || d.refund) add(staff,d.operator || 'Not recorded',cash-d.refund)
  }
  for(const k of new Set(['create','renew','upgrade',...totals.keys()])) rows.push([labels[k],String(totals.get(k)||0)])
  rows.push(['Sales at final prices',money(sold)],['Credits applied',money(credit)],['Recorded discounts',money(discount)],
    ['Other reductions from list price',money(gap)],['Balance due at purchase',money(remaining)])
  if(unknown) rows.push(['Sales without a list price',String(unknown)])
  for(const [k,v] of modes) rows.push([k,money(v)])
  rows.push(['Total collected',money(collected)],['Refunds',money(refunds)],['Net collected',money(collected-refunds)])
  for(const [k,v] of staff) rows.push(['Net · '+k,money(v)])
  rows.push(['Reporting basis','Payments are counted when recorded, including payments for earlier sales.'])
  return render('Daily membership report · '+date(report.data.to,true),money(collected-refunds)+' net',rows)
}
