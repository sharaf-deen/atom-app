'use client'

import { useState } from 'react'
import { channels, outcomes, visitorPhone, type Touch } from '@/lib/visitorFollowup'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Textarea from '@/components/ui/Textarea'

export default function VisitorActions({ id, revision, seen, qs, phone, email, family, name,
  attended, today, due, owner, outcome, staff, save }: {
  id: string; revision: string | null; seen: string; qs: string; phone: string | null
  email: string | null; family: boolean; name: string; attended: boolean
  today: string; due: string | null; owner: string | null; outcome: Touch['outcome'] | null
  staff: [string,string][]; save: (data: FormData) => Promise<void>
}) {
  const [stage,setStage] = useState<Touch['outcome']>(outcome || 'to_contact')
  const [via,setVia] = useState('note')
  const templates = {
    English: attended
      ? `Hi! How was ${family ? name + '’s' : 'your'} trial at ATOM Jiu-Jitsu? Would you like the class schedule and membership options?`
      : `Hi! This is ATOM Jiu-Jitsu. Would you like help confirming or rescheduling ${family ? name + '’s' : 'your'} trial?`,
    Arabic: attended
      ? `أهلاً من أكاديمية ATOM! إيه رأيكم في تجربة التمرين${family ? ' لـ ' + name : ''}؟ تحبوا نبعتلكم المواعيد وتفاصيل الاشتراك؟`
      : `أهلاً من أكاديمية ATOM! تحبوا نأكد ميعاد التمرين التجريبي${family ? ' لـ ' + name : ''} ولا نحدد ميعاد تاني؟`,
  }
  const [body,setBody] = useState(templates.English)
  const digits = visitorPhone(phone)
  const linkStyle = 'rounded-full border px-3 py-2 text-sm font-semibold hover:bg-neutral-100'
  return <details className="mt-4 rounded-2xl border bg-white p-3">
    <summary className="cursor-pointer font-semibold">Follow up · {family ? 'Guardian' : 'Visitor'}</summary>
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <p className="break-words text-sm">{[phone,email].filter(Boolean).join(' · ') || 'No contact details available'}</p>
        <Select label="Message draft" onChange={e=>setBody(templates[e.target.value as keyof typeof templates])}>
          <option>English</option><option>Arabic</option>
        </Select>
        <Textarea label="Edit before sending" dir="auto" rows={5} value={body} onChange={e=>setBody(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {/^[1-9]\d{6,14}$/.test(digits) && <a className={linkStyle} target="_blank" rel="noopener noreferrer"
            href={'https://wa.me/'+digits+'?text='+encodeURIComponent(body)}>WhatsApp</a>}
          {digits.length>=7 && <a className={linkStyle} href={'tel:'+phone?.replace(/[^+0-9]/g,'')}>Call</a>}
          {email && <a className={linkStyle} href={'mailto:'+encodeURIComponent(email).replace('%40','@')+'?subject=ATOM%20Jiu-Jitsu&body='+encodeURIComponent(body)}>Email</a>}
        </div>
        <p className="text-xs text-neutral-600">Opening a draft does not send or log a message. Record the outcome after contact.</p>
      </div>
      <form action={save} className="space-y-3">
        <input type="hidden" name="id" value={id}/>
        <input type="hidden" name="seen" value={seen}/>
        <input type="hidden" name="revision" value={revision || ''}/>
        <input type="hidden" name="return_qs" value={qs}/>
        <Select label="Activity" name="channel" value={via} onChange={e=>setVia(e.target.value)}>
          {Object.entries(channels).map(([v,l])=><option key={v} value={v}>{l}</option>)}
        </Select>
        <Select label="Outcome" name="stage" value={stage} onChange={e=>setStage(e.target.value as Touch['outcome'])}>
          {Object.entries(outcomes).map(([v,l])=><option key={v} value={v}>{l}</option>)}
        </Select>
        <Select label="Assigned to" name="owner" defaultValue={owner || ''}>
          <option value="">Unassigned</option>
          {staff.map(([v,l])=><option key={v} value={v}>{l}</option>)}
        </Select>
        {stage!=='not_interested' && <Input label="Next follow-up (Cairo)" name="reminder" type="date" min={today}
          defaultValue={due ? (due>=today ? due : today) : ''} required={['awaiting_reply','no_answer','interested'].includes(stage)}
          hint="Leave blank to clear the reminder."/>}
        <Textarea label={stage==='not_interested'?'Reason required':'Internal note'} name="note" maxLength={1000} rows={2} required={stage==='not_interested'}/>
        <Button type="submit">{via==='note'?'Save follow-up':'Log contact'}</Button>
      </form>
    </div>
  </details>
}
