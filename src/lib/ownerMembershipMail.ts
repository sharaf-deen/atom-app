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
  create:'Nouvelle souscription', renew:'Renouvellement', sale:'Souscription', upgrade:'Upgrade',
  gift:'Abonnement offert', settle:'Règlement du solde', refund:'Remboursement effectué',
  cancel:'Abonnement annulé', delete:'Abonnement supprimé', correction:'Paiement corrigé',
  void:'Paiement supprimé', balance:'Solde corrigé', vip:'Accès VIP accordé',
  extension:'Prolongation offerte', reverse:'Prolongation retirée', earlyEnd:'Fin anticipée',
}
const methods:Record<string,string> = {cash:'Espèces',card:'Carte',instapay:'InstaPay',bank_transfer:'Virement'}
const plans:Record<string,string> = {'1w':'1 semaine','1m':'1 mois','3m':'3 mois','6m':'6 mois','12m':'12 mois',sessions:'Séances'}
const sales = ['create','renew','sale','upgrade']
const money = (n:number) => Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2})+' EGP'
const date = (s?:string) => s ? new Date(s).toLocaleString('fr-FR',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:s.length>10?'short':undefined}) : '—'
const method = (v?:string) => v ? methods[v] || v : 'Non précisé'
const clean = (s:string) => s.replace(/[\u0000-\u001f\u007f]/g,' ').trim()
const escapeHtml = (s:string) => clean(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
type Rows = [string,string][]
function render(title:string, headline:string, rows:Rows, member?:string) {
  const link = member && /^[0-9a-f-]{36}$/i.test(member) ? 'https://atom-app-one.vercel.app/members/'+member : ''
  return {
    subject:clean('ATOM | '+title+' | '+headline).slice(0,200),
    text:[title,headline,...rows.map(([key,v])=>clean(key+' · '+v)),link].join('\n'),
    html:'<div style="background:#f4f4f5;padding:16px;font:15px Arial;color:#171717"><div style="max-width:560px;margin:auto;background:white;border-radius:16px;overflow:hidden">'+
      '<div style="background:#111;color:white;padding:22px"><b style="color:#ff992e">ATOM &nbsp; / &nbsp; FINANCES</b><h2>'+escapeHtml(title)+'</h2>'+escapeHtml(headline)+'</div>'+
      '<table style="border-collapse:collapse;width:100%;font-size:14px">'+rows.map(([key,v])=>
        '<tr style="border-bottom:1px solid #eee"><td style="padding:12px;color:#555">'+escapeHtml(key)+'</td><td align="right" style="padding:12px"><b>'+escapeHtml(v)+'</b></td></tr>').join('')+
      '</table>'+(link?'<p style="padding:16px"><a style="color:#111" href="'+link+'">Voir la fiche du membre →</a></p>':'')+'</div></div>',
  }
}

export function alertEmail({kind,occurred_at,data:d}:Entry) {
  const sale = sales.includes(kind)
  const title = kind==='settle' && d.due>0 ? 'Règlement partiel' : labels[kind]
  const headline = [d.refund ? '−'+money(d.refund) : d.cash ? '+'+money(d.cash) : 'Aucun encaissement',d.name || d.code].join(' · ')
  const rows:Rows = [['Enregistré au Caire',date(occurred_at)],['Membre',d.code || '—'],['Programme',d.program || 'Non renseigné']]
  if(d.plan) rows.push(['Formule',(d.previous ? (plans[d.previous] || d.previous)+' → ' : '')+
    (plans[d.plan] || d.plan)+(d.sessions ? ' × '+d.sessions : '')],['Période',date(d.start)+' – '+date(d.end)])
  if(d.days) rows.push(['Jours',String(d.days)])
  if(sale || kind==='gift'){
    if(d.catalog!=null) rows.push(['Tarif catalogue',money(d.catalog)])
    if(d.discount!=null) rows.push(['Remise'+(d.promotion?' · '+d.promotion:''),money(d.discount)])
    else if(d.catalog!=null) rows.push(['Écart sous le tarif catalogue',money(Math.max(0,d.catalog-d.price))])
    rows.push(['Prix final',money(d.price)])
    if(d.credit!=null) rows.push(['Crédit transféré',money(d.credit)])
    if(d.totalPaid>0 && !d.cash) rows.push(['À vérifier','Aucun paiement lié à cette opération'])
  }
  if(kind==='correction'||kind==='void'){
    if(d.oldAmount!=null) rows.push(['Avant',money(d.oldAmount)+' · '+method(d.oldMethod)+' · '+date(d.oldDate)])
    rows.push([kind==='void'?'Paiement retiré':'Après',money(d.paymentAmount || 0)+' · '+method(d.method)+' · '+date(d.paymentDate)])
  }
  if(d.oldDue!=null) rows.push(['Ancien solde',money(d.oldDue)])
  if(d.refund) rows.push(['Remboursé',money(d.refund)])
  else if(sale || kind==='settle'||kind==='gift') rows.push(['Encaissé maintenant',money(d.cash)])
  if(d.cash || d.refund) rows.push(['Mode',method(d.method)],['Date du mouvement',date(d.paymentDate)])
  if(kind==='settle') rows.push(['Cumul payé',money(d.totalPaid)])
  if(d.due!=null && !['delete','cancel','earlyEnd'].includes(kind)) rows.push(['Reste à payer',money(d.due)])
  rows.push(['Enregistré par',d.operator || 'Non renseigné'])
  return render(title,headline,rows,d.member)
}

export function dailyEmail(report:Entry, events:Entry[]) {
  const rows:Rows=[['Période au Caire',date(report.data.from)+' – '+date(report.data.to)]]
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
    if(cash || d.refund) add(staff,d.operator || 'Non renseigné',cash-d.refund)
  }
  for(const k of new Set(['create','renew','upgrade',...totals.keys()])) rows.push([labels[k],String(totals.get(k)||0)])
  rows.push(['Ventes au prix final',money(sold)],['Crédits réutilisés',money(credit)],['Remises documentées',money(discount)],
    ['Autres écarts sous le catalogue',money(gap)],['Solde à la souscription',money(remaining)])
  if(unknown) rows.push(['Tarifs de référence indisponibles',String(unknown)])
  for(const [k,v] of modes) rows.push([k,money(v)])
  rows.push(['Total encaissé',money(collected)],['Remboursé',money(refunds)],['Net encaissé',money(collected-refunds)])
  for(const [k,v] of staff) rows.push(['Net · '+k,money(v)])
  rows.push(['Base du rapport','Opérations enregistrées sur la période, règlements antérieurs inclus lors de leur saisie.'])
  return render('Rapport abonnements · '+date(report.data.to).split(' ')[0],money(collected-refunds)+' nets',rows)
}
