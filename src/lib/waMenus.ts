export const labels:Record<string,string[]> = {
 start:['Welcome to ATOM! Choose a language.','Bienvenue chez ATOM ! Choisis ta langue.','أهلاً بيك في أتوم! اختار اللغة.'],
 home:['How can we help?','Comment peut-on t’aider ?','نقدر نساعدك إزاي؟'],
 group:['Who will train?','Pour qui est le cours ?','مين اللي هيتمرّن؟'],
 skill:['Any Jiu-Jitsu experience?','As-tu déjà pratiqué le Jiu-Jitsu ?','اتمرّنت جيوجيتسو قبل كده؟'],
 en:['English','English','English'],fr:['Français','Français','Français'],ar:['العربية','العربية','العربية'],
 fees:['Membership fees','Tarifs','أسعار الاشتراكات'],times:['Class times','Horaires','المواعيد'],
 trial:['Trial class','Cours d’essai','حصة تجريبية'],location:['Location','Adresse','العنوان'],
 private:['Private training','Cours particuliers','تدريب خاص'],gear:['What to bring','Équipement','أجيب إيه معايا؟'],
 team:['Talk to the team','Parler à l’équipe','أكلم الفريق'],back:['Main menu','Menu principal','القائمة الرئيسية'],
 adult:['Adults','Adultes','كبار'],baby:['Kids 3–5','Enfants 3–5 ans','أطفال ٣–٥'],kids:['Kids 6–9','Enfants 6–9 ans','أطفال ٦–٩'],
 teens:['Teens 10–14','Ados 10–14 ans','ناشئين ١٠–١٤'],girls1:['Girls 3–5','Filles 3–5 ans','بنات ٣–٥'],girls2:['Girls 6–10','Filles 6–10 ans','بنات ٦–١٠'],
 beginner:['Beginner','Débutant','مبتدئ'],experienced:['Already trained','Déjà pratiqué','اتمرّنت قبل كده'],
 request:['Request a trial','Demander un essai','أطلب حصة تجريبية'],lang:['Language','Langue','اللغة'],
 rates:['Standard rates in EGP','Tarifs standard en EGP','الأسعار العادية بالجنيه'],
 sessions:['Upcoming classes · Cairo time','Prochains cours · heure du Caire','الحصص الجاية بتوقيت القاهرة'],
 check:['Ask our team to check details and availability.','Contacte l’équipe pour vérifier les détails et les places.','كلم الفريق عشان تتأكد من التفاصيل والأماكن.'],
 visit:['Our team will check availability. This is not a booking.','L’équipe vérifiera les places. La réservation reste à confirmer.','الفريق هيراجع الأماكن. الحجز لسه مش مؤكد.'],
 address:['Elite Mall, 5th floor, New Cairo','Elite Mall, 5e étage, Nouveau Caire','إيليت مول، الدور الخامس، القاهرة الجديدة'],
 equipment:['Bring water and sportswear. Check with the team about the uniform.','Prévois de l’eau et une tenue de sport. Vérifie la tenue du cours avec l’équipe.','هات ميّه ولبس رياضي واسأل الفريق عن الزي المطلوب.'],
 pt:['Tell our team your preferred days and times for private training.','Indique à l’équipe tes disponibilités pour un cours particulier.','ابعت للفريق الأيام والأوقات المناسبة للتدريب الخاص.']
}
export const longKeys=['start','home','group','skill','rates','sessions','check','visit','address','equipment','pt']
export type Profile=Record<string,string>
export const languages=['en','fr','ar']
export const groups:Record<string,string>={adult:'Adults ',baby:'Baby ',kids:'Kids ',teens:'Teens ',girls1:'Girls 3',girls2:'Girls 6'}
export function plan(choice:string,previous:Profile,custom:typeof labels={},facts:string[]=[]){
 const profile={...previous}
 delete profile.handoff
 if(languages.includes(choice))profile.language=choice
 const i=Math.max(0,languages.indexOf(profile.language))
 const t=(k:string)=>custom[k]?.[i]||labels[k][i]
 const summary=()=>[profile.group,profile.level].filter(k=>labels[k]).map(t).join(' · ')
 let body=t('home'),keys=['fees','times','trial','location','private','gear','lang','team']
 if(['start','menu','lang'].includes(choice)){
   body=t('start');keys=[...languages,'team']
 }else if(['times','trial'].includes(choice)){
   profile.intent=choice;delete profile.group;delete profile.level
   body=t('group');keys=[...Object.keys(groups),'back','team']
 }else if(Object.prototype.hasOwnProperty.call(groups,choice)){
   profile.group=choice;body=t('skill');keys=['beginner','experienced','back','team']
 }else if(['beginner','experienced','fees','gear','location','private'].includes(choice)){
   if(['beginner','experienced'].includes(choice))profile.level=choice
   else profile.intent=choice
   keys=['back','team']
   if(profile.intent==='trial'){body=summary()+'\n\n'+t('visit');keys.unshift('request')}
   else if(profile.intent==='times'){
     const empty=['No upcoming classes found this week.','Aucun cours trouvé dans les sept prochains jours.','مفيش حصص ظاهرة في السبع أيام الجاية.'][i]
     const heading='🥋 *ATOM · '+summary()+'*'
     const times=facts.length?['📅 '+t('sessions'),...facts].join('\n'):empty
     body=[heading,times,'📍 '+t('address'),t('check')].join('\n\n')
     keys.unshift('request','fees')
   }else if(profile.intent==='fees'){
     body=[...(facts.length?[t('rates'),...facts]:[]),t('check')].join('\n')
     keys.unshift('trial')
   }else body=t(({gear:'equipment',location:'address',private:'pt'} as Profile)[choice]||'check')
 }else if(choice==='team'||choice==='request'){
   profile.handoff=choice
   keys=[]
   body=choice==='team'?[
     'Thank you! Your message is with the ATOM team. We’ll reply here on WhatsApp.',
     'Merci ! Ton message a été transmis à l’équipe ATOM. On te répondra ici sur WhatsApp.',
     'شكراً! رسالتك وصلت لفريق أتوم وهنرد عليك هنا على واتساب.'
   ][i]:[
     '🥋 Thank you for choosing ATOM! We received your trial class request.',
     '🥋 Merci d’avoir choisi ATOM ! Nous avons reçu ta demande de cours d’essai.',
     '🥋 شكراً لاختيارك أتوم! استلمنا طلب الحصة التجريبية.'
   ][i]+'\n\n' + summary() + '\n\n'+[
     'Our team will contact you here to confirm the date and availability. No class has been booked yet.',
     'L’équipe te recontactera ici pour confirmer la date et les places disponibles. Le cours n’est pas encore réservé.',
     'فريقنا هيتواصل معاك هنا عشان نتأكد من الميعاد والأماكن المتاحة. الحجز لسه مش مؤكد.'
   ][i]
 }
 const rows=keys.map(id=>({id,title:t(id)}))
 return {profile,keys,body,interactive:{type:'list',body:{text:body},action:{button:['Choose','Choisir','اختار'][i],sections:[{rows}]}}}
}
