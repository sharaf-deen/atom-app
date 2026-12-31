type Rate = { name: string; price_egp: number }
export function cleanText(text: string) {
  return text.replace(/\[ATOM-[^\]]+\]/gi, '')
    .replace(/https?:\/\/\S+|\S+@\S+|\+?\d[\d ().-]{7,}\d/gu, '[redacted]').trim().slice(0, 1200)
}

export function quickReply(text: string, language: string, rates: Rate[]) {
  const lang = language === 'auto'
    ? /\p{Script=Arabic}/u.test(text) ? 'ar' : /bonjour|salut|merci|je |j['’]|prix|tarif|cours|horaires|enfant|renseignements|inscri|combien|essai|[éèàç]/i.test(text) ? 'fr' : 'en'
    : language
  const pricing = /price|cost|fees|how much|rates|pricing|prix|tarif|combien|سعر|أسعار|اسعار|بكام|تكلفة|اشتراك/i.test(text)
  const schedule = /schedule|time|when|horaire|quand|مواعيد|معاد|امتى|إمتى/i.test(text)
  const labels: Record<string,string[]> = {
    '1 month':['1 mois','شهر'], '3 months':['3 mois','٣ شهور'], '6 months':['6 mois','٦ شهور'],
    '12 months':['12 mois','سنة'], '1 week':['1 semaine','أسبوع']
  }
  const lines = rates.filter(r => Number(r.price_egp)>0).map(r => {
    const label = labels[r.name.toLowerCase()]?.[lang==='fr'?0:1]
    return (lang==='en' ? r.name : label || r.name) + ' — ' + r.price_egp + (lang==='ar'?' جنيه':' EGP')
  })
  if(pricing && lines.length) return (lang==='fr'?'Voici nos tarifs standard chez ATOM 👋':lang==='ar'?'أهلاً بيك في ATOM 👋 دي أسعار الاشتراكات الأساسية':'Here are our standard ATOM membership rates 👋')+'\n'+lines.join('\n')
  if(lang==='ar') return schedule?'ممكن أعرف سن اللاعب ومستواه عشان نراجع المواعيد المناسبة؟':'أهلاً بيك في ATOM 👋 ممكن أعرف سن اللاعب وهل جرّب الجيوجيتسو قبل كده؟'
  if(lang==='fr') return schedule?'Quel âge et quel niveau a la personne qui souhaite pratiquer ? Je pourrai vérifier les horaires adaptés.':'Bienvenue chez ATOM 👋 Quel âge a la personne intéressée et a-t-elle déjà pratiqué le jiu-jitsu ?'
  return schedule?'Could you share the student’s age and experience so I can check suitable class times?':'Welcome to ATOM 👋 How old is the student, and have they tried Jiu-Jitsu before?'
}

// A trial acknowledgement is a system message keyed to the inbound selection.
// A later personal reply, a team request or a closed task must never trigger it.
export function isTrialReceipt(
  chat: {pending_handoff?:string|null; menu_profile?:{handoff?:string}|null} | undefined,
  latest: {client_request_id?:string|null; direction:string; message_type:string; status:string} | undefined
) {
  return !!chat?.pending_handoff && chat.menu_profile?.handoff==='request' &&
    latest?.direction==='outbound' && latest.message_type==='text' &&
    latest.client_request_id===chat.pending_handoff && latest.status!=='sending'
}
