'use client'

import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Composer, { type MessageChannel, type MessageComposerRequest } from '@/components/admin/ProspectMessageComposer'
import type { ProspectMessageTemplateRow, ProspectRow } from '@/app/admin/prospects/page'
import { channels, outcomes, visitorPhone, type Touch } from '@/lib/visitorFollowup'
import { formatDateTimeInCairo } from '@/lib/cairoTime'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Textarea from '@/components/ui/Textarea'

type Request = MessageComposerRequest<Pick<ProspectRow,'full_name'|'phone'|'email'|'status'|'linked_visitor_trial_date'>>

export default function VisitorActions({ id, revision, seen, qs, phone, email, name, trialDate,
  attended, today, due, owner, outcome, staff, save, templates }: {
  id: string; revision: string | null; seen: string; qs: string; phone: string | null
  email: string | null; name: string; attended: boolean; trialDate:string
  today: string; due: string | null; owner: string | null; outcome: Touch['outcome'] | null
  staff: [string,string][]; save: (data: FormData) => Promise<void>
  templates: ProspectMessageTemplateRow[]
}) {
  const [stage,setStage] = useState<Touch['outcome']>(outcome || 'to_contact')
  const [via,setVia] = useState('note')
  const [request,setRequest] = useState<Request|null>(null)
  const [busy,setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const digits = visitorPhone(phone)
  const enabled = outcome !== 'not_interested' && stage !== 'not_interested'
  const callable = enabled && /^[1-9]\d{6,14}$/.test(digits)
  const style = 'rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-40'
  function preview(channel:MessageChannel) {
    setRequest({channel,visitor:true,latestSubmission:null,prospect:{
      full_name:name,phone,email,linked_visitor_trial_date:trialDate,
      status:stage==='awaiting_reply'?'awaiting_reply': attended?'trial_completed':
        trialDate>=today?'trial_booked':'contacted',
    }})
  }
  async function initiate(req:Request,subject:string,message:string) {
    if(req.channel==='whatsapp' && callable){
      window.open('https://wa.me/'+digits+'?text='+encodeURIComponent(message),'_blank','noopener,noreferrer')
      return true
    }
    if(req.channel==='email' && enabled && email){
      window.location.href='mailto:'+encodeURIComponent(email).replace('%40','@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message)
      setRequest(null)
    }
    return false
  }
  async function confirm(req:Request,message:string,at:string|null) {
    if(!form.current || busy || !callable || req.channel!=='whatsapp') return false
    const data=new FormData(form.current)
    data.set('confirmed_body',message)
    data.set('channel','whatsapp')
    data.set('stage',at?'awaiting_reply':'contacted')
    data.set('reminder',at?formatDateTimeInCairo(at).slice(0,16).replace(' ','T'):'')
    setBusy(true)
    try {
      await save(data)
      setRequest(null)
      return true
    } finally { setBusy(false) }
  }
  return <div className="mt-3 min-w-0 space-y-3">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={style+' border-green-200 bg-green-50 text-green-800'} disabled={!callable} onClick={()=>preview('whatsapp')}>WhatsApp</button>
      {callable?<a className={style} href={'tel:+'+digits}>Call</a>:<button className={style} disabled>Call</button>}
      <button type="button" className={style} disabled={!enabled||!email} onClick={()=>preview('email')}>Email</button>
      <button type="button" className={style} onClick={()=>{
        const details=document.getElementById('history-'+id) as HTMLDetailsElement|null
        if(details){details.open=true;details.scrollIntoView({block:'nearest'})}
      }}>Details</button>
    </div>
    {!enabled && <p>Contact paused. Save a new status to resume.</p>}
    <form action={save} ref={form} className="grid min-w-0 gap-3 rounded-2xl bg-gray-50 p-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={id}/>
      <input type="hidden" name="seen" value={seen}/>
      <input type="hidden" name="revision" value={revision || ''}/>
      <input type="hidden" name="return_qs" value={qs}/>
      <Select label="Status" name="stage" value={stage} onChange={e=>setStage(e.target.value as Touch['outcome'])}>
        {Object.entries(outcomes).map(([v,l])=><option key={v} value={v}>{l}</option>)}
      </Select>
      <Select label="Assigned to" name="owner" defaultValue={owner || ''}>
        <option value="">Unassigned</option>
        {staff.map(([v,l])=><option key={v} value={v}>{l}</option>)}
      </Select>
      {stage!=='not_interested' && <div className="min-w-0 sm:col-span-2">
        <Input label="Next follow-up (Cairo)" name="reminder" type="datetime-local" className="min-w-0 max-w-full"
          defaultValue={due || ''} required={['awaiting_reply','no_answer','interested'].includes(stage)}
          hint="Leave blank to clear the reminder."/>
      </div>}
      <Select label="Activity" name="channel" value={via} onChange={e=>setVia(e.target.value)}>
        {Object.entries(channels).filter(([v])=>v!=='whatsapp').map(([v,l])=><option key={v} value={v}>{l}</option>)}
      </Select>
      <Textarea label={stage==='not_interested'?'Reason required':'Internal note'} name="note" maxLength={1000} rows={2} required={stage==='not_interested'}/>
      <Button className="sm:col-span-2" disabled={busy} type="submit">{via==='note'?'Save':'Log contact'}</Button>
    </form>
    {request && createPortal(<Composer request={request} templates={templates} busy={busy}
      onClose={()=>setRequest(null)} onInitiate={initiate} onConfirmSent={confirm}/>,document.body)}
  </div>
}
