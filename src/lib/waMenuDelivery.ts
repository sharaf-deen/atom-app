import {plan,groups,Profile} from './waMenus'
import {whatsappGraphVersion} from './whatsappCloud'
import type {createSupabaseAdminClient} from './supabaseAdmin'
type DB=ReturnType<typeof createSupabaseAdminClient>
// ATOM stores Cairo calendar dates and wall times separately. UTC here prevents a second timezone shift.
export function sessionLine(row:{session_date:string;start_time:string;uniform_snapshot:string|null},language:string){
 const locale=language==='ar'?'ar-EG':language==='fr'?'fr-FR':'en-US'
 const when=new Date(row.session_date+'T'+row.start_time.slice(0,5)+':00Z')
 const day=when.toLocaleDateString(locale,{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'})
 const time=when.toLocaleTimeString(locale,{timeZone:'UTC',hour:'numeric',minute:'2-digit',hour12:language!=='fr'})
 const uniform=row.uniform_snapshot==='nogi'?' · No-Gi':row.uniform_snapshot==='gi'?' · Gi':''
 return day+' — '+time+uniform
}
async function facts(db:DB,choice:string,p:Profile):Promise<string[]>{
 if(choice==='fees'){
   const {data}=await db.from('packages_pricing').select('name,price_egp').eq('type','membership').eq('is_active',true).order('sort_order').limit(10)
   return (data||[]).filter(r=>Number(r.price_egp)>0).map(r=>String(r.name).slice(0,40)+' · '+Number(r.price_egp)+' EGP')
 }
 if(p.intent!=='times'||!groups[p.group]||!['beginner','experienced'].includes(choice))return []
 const cairo=(n:number)=>new Date(Date.now()+86400000*n).toLocaleDateString('sv-SE',{timeZone:'Africa/Cairo'})
 const {data}=await db.from('schedule_training_sessions').select('session_date,start_time,level_snapshot,uniform_snapshot')
 .eq('status','scheduled').eq('activity_type_snapshot','jiu_jitsu').like('name_snapshot',groups[p.group]+'%')
 .gt('session_date',cairo(0)).lte('session_date',cairo(7)).order('session_date').order('start_time').limit(40)
 return (data||[]).filter(r=>r.level_snapshot==='All Levels'||(choice==='beginner'?r.level_snapshot==='Beginners':/^Intermediate/.test(r.level_snapshot)))
 .slice(0,8).map(r=>sessionLine(r,p.language))
}
export async function respond(db:DB,number:string,sender:string,message:any,linked:boolean){
 const reply=message.type==='interactive'?message.interactive?.list_reply:null
 const keyword=message.type==='text'&&/^(menu|menu principal|القائمة|منيو)$/i.test(String(message.text?.body).trim())
 if(!process.env.WA_ACCESS_TOKEN||(!keyword&&!linked&&!reply))return
 const {data:c}=await db.from('crm_whatsapp_conversations').select('id,menu_mode,menu_profile')
 .eq('phone_number_id',number).eq('wa_id',sender).not('website_at','is',null).maybeSingle()
 if(!c||c.menu_mode==='paused')return
 const {data:cfg,error}=await db.from('crm_wa_menu_settings').select('enabled,labels').eq('phone_number_id',number).maybeSingle()
 if(error||(!cfg?.enabled&&c.menu_mode!=='test'))return
 const {data:turns}=await db.from('crm_whatsapp_messages').select('id,provider_message_id,menu_options')
 .eq('conversation_id',c.id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(2)
 if(!turns?.length||turns[0].provider_message_id!==message.id)return
 const choice=reply?reply.id:keyword?'menu':'start'
 if(reply&&(!message.context?.id||turns[1]?.provider_message_id!==message.context.id||
 !Array.isArray(turns[1]?.menu_options)||!turns[1].menu_options.includes(choice)))return
 if(choice==='start'&&turns.length!==1)return
 const p=c.menu_profile as Profile
 const result=plan(choice,p,cfg?.labels||{},await facts(db,choice,p))
 const handoff=choice==='team'||choice==='request'
 const args={
   p_input:turns[0].id,p_parent:message.context?.id||null,p_choice:choice,p_profile:result.profile,
   p_body:result.body
 }
 const {data:id,error:reserve}=handoff?await db.rpc('atom_wa_handoff',args):
   await db.rpc('atom_wa_menu_reserve',{...args,p_options:result.keys})
 if(reserve)throw reserve
 if(!id)return
 let status:Record<string,string>={status:'failed',error_code:'SEND_OUTCOME_UNKNOWN'}
 try{
   const res=await fetch('https://graph.facebook.com/'+whatsappGraphVersion()+'/'+encodeURIComponent(number)+'/messages',{
     method:'POST',headers:{Authorization:'Bearer '+process.env.WA_ACCESS_TOKEN,'Content-Type':'application/json'},
     body:JSON.stringify({messaging_product:'whatsapp',to:sender,...(handoff?
       {type:'text',text:{preview_url:false,body:result.body}}:{type:'interactive',interactive:result.interactive})}),
     signal:AbortSignal.timeout(6000)
   })
   const data=await res.json()
   if(res.ok&&data.messages?.[0]?.id)status={status:'queued',provider_message_id:data.messages[0].id}
   else if(!res.ok)status.error_code=String(data.error?.code||'META_REJECTED').slice(0,80)
 }catch{ /* Never resend an ambiguous delivery. */ }
 const saved=await db.from('crm_whatsapp_messages').update({...status,updated_at:new Date().toISOString()}).eq('id',id).eq('status','sending')
 if(saved.error)throw saved.error
}
