import {getSessionUser} from '@/lib/session'
import {createSupabaseAdminClient} from '@/lib/supabaseAdmin'
import {labels,longKeys} from '@/lib/waMenus'
export const dynamic='force-dynamic'
const fail=(status:number)=>Response.json({error:'Menu settings unavailable'},{status})
async function handle(req:Request,write:boolean){
 if((await getSessionUser())?.role!=='super_admin')return fail(403)
 const phone=process.env.WA_PHONE_NUMBER_ID
 if(!phone)return fail(503)
 const db=createSupabaseAdminClient()
 const q=new URL(req.url).searchParams.get('id')
 const input=write?await req.json().catch(()=>null):null
 if(write&&(!input||req.headers.get('content-type')!=='application/json'))return fail(400)
 if(q){
   if(write&&input.task){
     if(![q,input.task].every(v=>typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v)))return fail(400)
     const {data,error}=await db.rpc('atom_wa_handle_task',{p_chat:q,p_number:phone,p_task:input.task})
     if(error||!data)return fail(409)
     return Response.json({ok:true})
   }
   if(!/^[a-f0-9-]{36}$/i.test(q)||write&&!['inherit','paused','test'].includes(input.mode))return fail(400)
   const table=db.from('crm_whatsapp_conversations')
   const fields='menu_mode,menu_profile,pending_handoff'
   const request=write?table.update({menu_mode:input.mode}).is('pending_handoff',null).select(fields):table.select(fields)
   const {data,error}=await request.eq('id',q).eq('phone_number_id',phone).not('website_at','is',null).single()
   if(error||!data)return fail(404)
   return Response.json(data)
 }
 if(write){
   if(typeof input.enabled!=='boolean'||!input.labels)return fail(400)
   const copy:typeof labels={}
   for(const k of Object.keys(labels)){
     const row=input.labels[k]
     if(!Array.isArray(row)||row.length!==3||row.some(v=>typeof v!=='string'||!v.trim()||v.length>(longKeys.includes(k)?160:24)||/[\r\n]/.test(v)))return fail(400)
     copy[k]=row.map(v=>v.trim())
   }
   const {error}=await db.from('crm_wa_menu_settings').upsert({phone_number_id:phone,enabled:input.enabled,labels:copy})
   if(error)return fail(500)
 }
 const {data,error}=await db.from('crm_wa_menu_settings').select('enabled,labels').eq('phone_number_id',phone).maybeSingle()
 if(error)return fail(500)
 const counts=await Promise.all(['test','paused','trial','fees','times'].map(async key=>{
   const query=db.from('crm_whatsapp_conversations').select('id',{head:true,count:'exact'}).eq('phone_number_id',phone).not('website_at','is',null)
   const result=await (key==='test'||key==='paused'?query.eq('menu_mode',key):query.contains('menu_profile',{intent:key}))
   return result.count
 }))
 return Response.json({counts,enabled:data?.enabled??false,labels:{...labels,...data?.labels}})
}
export const GET=(req:Request)=>handle(req,false)
export const POST=(req:Request)=>handle(req,true)
