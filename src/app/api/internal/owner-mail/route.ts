import { createSupabaseAdminClient } from '@/lib/supabaseAdmin'
import { alertEmail, dailyEmail, type Entry } from '@/lib/ownerMembershipMail'

export const runtime='nodejs'
export const maxDuration=60

type Db=ReturnType<typeof createSupabaseAdminClient>
type Job=Entry & {id:string; lease:string; attempts:number; envelope?:ReturnType<typeof alertEmail>; first_attempt:string}

async function prepare(db:Db,job:Job){
  if(job.envelope) return job.envelope
  const entries:Entry[]=[]
  if(job.kind==='daily'){
    for(let offset=0; ;offset+=500){
      const {data,error}=await db.from('owner_membership_mail').select('kind,data,occurred_at')
        .neq('kind','daily').gte('occurred_at',job.data.from).lt('occurred_at',job.data.to)
        .order('occurred_at').order('id').range(offset,offset+499)
      if(error || !data) throw Error('report')
      entries.push(...data as Entry[])
      if(data.length<500) break
    }
  }
  const envelope=job.kind==='daily' ? dailyEmail(job,entries) : alertEmail(job)
  const {error}=await db.from('owner_membership_mail').update({envelope})
    .eq('id',job.id).eq('lease',job.lease).select('id').single()
  if(error) throw Error('lease')
  return envelope
}

export async function POST(request:Request){
  const nonce=(await request.json().catch(()=>null))?.nonce
  if(typeof nonce!=='string'|| !/^[0-9a-f-]{36}$/i.test(nonce)) return new Response(null,{status:403})
  const db=createSupabaseAdminClient()
  const key=process.env.RESEND_API_KEY, from=process.env.MAIL_FROM
  const {data,error}=await db.rpc('claim_owner_mail',{token:nonce,mail_ready:!!(key&&from)})
  if(error) return new Response(null,{status:403})
  if(!key||!from) return new Response(null,{status:503})
  for(const job of (data || []) as Job[]){
    let failure='delivery'
    try {
      if(Date.now()-Date.parse(job.first_attempt)>23*3600000) {
        failure='review_required'
        throw Error(failure)
      }
      const envelope=await prepare(db,job)
      const res=await fetch('https://api.resend.com/emails',{
        method:'POST',signal:AbortSignal.timeout(5500),
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'atom-owner-'+job.id},
        body:JSON.stringify({from,to:['coachsharafdeen@gmail.com'],...envelope}),
      })
      failure='provider_'+res.status
      const id=(await res.json())?.id
      if(!res.ok || !id) throw Error(failure)
      const {error:err}=await db.from('owner_membership_mail')
        .update({provider_id:id,sent_at:new Date().toISOString(),failure:null,envelope:null})
        .eq('id',job.id).eq('lease',job.lease)
      if(err) throw Error('ack')
    } catch {
      const delay=Math.min(60,2**(job.attempts-1))
      await db.from('owner_membership_mail').update({failure,ready_at:new Date(Date.now()+delay*60000).toISOString()})
        .eq('id',job.id).eq('lease',job.lease)
      console.error('Owner mail deferred',job.id,failure)
    }
    await new Promise(resolve=>setTimeout(resolve,600))
  }
  return new Response(null,{status:204})
}
