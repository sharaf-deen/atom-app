'use client'

import { useEffect, useMemo, useState } from 'react'
import type {
  ProspectMessageTemplateRow,
  ProspectRow,
  ProspectSubmissionRow,
} from '@/app/admin/prospects/page'

export type MessageChannel = 'whatsapp' | 'email'
export type MessageTemplateKey =
  | 'first_contact'
  | 'follow_up'
  | 'trial_reminder'
  | 'pricing_membership'
  | 'schedule_info'
  | 'trial_invitation'
  | 'needs_time'
  | 'no_response_follow_up'
  | 'trial_reschedule'
  | 'post_trial_follow_up'
  | 'final_follow_up'
export type MessageLanguage = 'en' | 'ar' | 'fr'

type Recipient = Pick<ProspectRow,'full_name'|'phone'|'email'|'status'|'linked_visitor_trial_date'>
export type MessageComposerRequest<T extends Recipient = ProspectRow> = {
  prospect: T
  visitor?: boolean
  latestSubmission: ProspectSubmissionRow | null
  channel: MessageChannel
}

type ComposerProps<T extends Recipient> = {
  request: MessageComposerRequest<T> | null
  templates: ProspectMessageTemplateRow[]
  busy: boolean
  onClose: () => void
  onInitiate: (request: MessageComposerRequest<T>, subject: string, message: string) => Promise<boolean>
  onConfirmSent: (request: MessageComposerRequest<T>, message: string, followUpAt: string | null) => Promise<boolean>
}

type AdminProps = {
  templates: ProspectMessageTemplateRow[]
  onUpdated: (template: ProspectMessageTemplateRow) => void
}

const KEY_LABELS: Record<MessageTemplateKey, string> = {
  first_contact: 'First Contact',
  follow_up: 'Follow-Up',
  trial_reminder: 'Trial Reminder',
  pricing_membership: 'Pricing / Membership',
  schedule_info: 'Schedule / Class Times',
  trial_invitation: 'Invite to Free Trial',
  needs_time: 'Needs Time / Thinking',
  no_response_follow_up: 'No Response Follow-Up',
  trial_reschedule: 'Trial Reschedule',
  post_trial_follow_up: 'Post-Trial Follow-Up',
  final_follow_up: 'Final Follow-Up',
}

function defaultKey(prospect: Recipient): MessageTemplateKey {
  if (prospect.status === 'new') return 'first_contact'
  if (prospect.status === 'trial_booked') return 'trial_reminder'
  if (prospect.status === 'trial_completed') return 'post_trial_follow_up'
  if (prospect.status === 'awaiting_reply') return 'no_response_follow_up'
  if (prospect.status === 'lost') return 'final_follow_up'
  return 'follow_up'
}

function firstName(fullName: string) {
  return fullName.trim().split(/\s+/)[0] || fullName.trim() || 'there'
}

function formatTrialDate(value: string | null, language: MessageLanguage) {
  if (!value) return language === 'ar' ? 'الموعد المتفق عليه' : 'the agreed date'
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : language === 'fr' ? 'fr-FR' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'Africa/Cairo',
  }).format(date)
}

function applyVariables<T extends Recipient>(
  value: string | null,
  request: MessageComposerRequest<T>,
  language: MessageLanguage,
) {
  const requestedClass = request.latestSubmission?.requested_classes?.[0]
    || (language === 'ar' ? 'تدريب الجيوجيتسو' : 'Jiu-Jitsu training')
  const variables: Record<string, string> = {
    first_name: firstName(request.prospect.full_name),
    requested_class: requestedClass,
    trial_date: formatTrialDate(request.prospect.linked_visitor_trial_date, language),
  }

  return String(value ?? '').replace(/{{\s*(first_name|requested_class|trial_date)\s*}}/g, (_, key: string) => variables[key] ?? '')
}

function templateId(channel: MessageChannel, key: MessageTemplateKey, language: MessageLanguage) {
  return `${channel}:${key}:${language}`
}

export default function ProspectMessageComposer<T extends Recipient>({
  request,
  templates,
  busy,
  onClose,
  onInitiate,
  onConfirmSent,
}: ComposerProps<T>) {
  const [templateKey, setTemplateKey] = useState<MessageTemplateKey>('first_contact')
  const [language, setLanguage] = useState<MessageLanguage>('en')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [opened, setOpened] = useState(false)
  const [sentConfirmed, setSentConfirmed] = useState(false)
  const [followUpDays, setFollowUpDays] = useState('2')
  const [confirmError, setConfirmError] = useState<string | null>(null)

  const selected = useMemo(() => {
    if (!request) return null
    return templates.find((item) => (
      item.channel === request.channel
      && item.template_key === templateKey
      && item.language === language
      && item.is_active
    )) ?? null
  }, [templates, request, templateKey, language])

  useEffect(() => {
    if (!request) return
    setTemplateKey(defaultKey(request.prospect))
    setLanguage('en')
    setOpened(false)
    setSentConfirmed(false)
    setFollowUpDays('2')
    setConfirmError(null)
  }, [request])

  useEffect(() => {
    if (!request || !selected) {
      setSubject('')
      setMessage('')
      return
    }
    setSubject(applyVariables(selected.subject_template, request, language))
    setMessage(applyVariables(selected.body_template, request, language))
  }, [request, selected, language])

  useEffect(() => {
    if (opened) document.getElementById('whatsapp-confirmation')?.scrollIntoView({block:'nearest'})
  }, [opened])

  if (!request) return null

  const isArabic = language === 'ar'
  const destination = request.channel === 'whatsapp' ? request.prospect.phone : request.prospect.email

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Preview message">
      <div className="max-h-[90dvh] min-w-0 break-words w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Preview {request.channel === 'whatsapp' ? 'WhatsApp' : 'email'}</h2>
            <p className="text-sm text-[hsl(var(--muted))]">{request.prospect.full_name} · {destination}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
            Close
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="font-medium">Message type</span>
            <select
              value={templateKey}
              disabled={opened}
              onChange={(event) => setTemplateKey(event.target.value as MessageTemplateKey)}
              className="min-w-0 max-w-full w-full rounded-xl border border-[hsl(var(--border))] bg-white px-3 py-2"
            >
              {(Object.keys(KEY_LABELS) as MessageTemplateKey[]).map((key) => (
                <option key={key} value={key}>{KEY_LABELS[key]}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Language</span>
            <select
              value={language}
              disabled={opened}
              onChange={(event) => setLanguage(event.target.value as MessageLanguage)}
              className="min-w-0 max-w-full w-full rounded-xl border border-[hsl(var(--border))] bg-white px-3 py-2"
            >
              <option value="en">English</option>
              <option value="ar">العربية</option>
              {(!request.visitor || templates.some(t=>t.channel===request.channel && t.language==='fr' && t.is_active)) && <option value="fr">Français</option>}
            </select>
          </label>
        </div>

        {!selected ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            This template is unavailable. Ask a Super Admin to check the message templates.
          </div>
        ) : (
          <div className="mt-4 space-y-3" dir={isArabic ? 'rtl' : 'ltr'}>
            {request.channel === 'email' ? (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Subject</span>
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={300}
                  className="min-w-0 max-w-full w-full rounded-xl border border-[hsl(var(--border))] bg-white px-3 py-2"
                />
              </label>
            ) : null}
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Message preview</span>
              <textarea
                value={message}
                disabled={opened}
                onChange={(event) => setMessage(event.target.value)}
                rows={9}
                maxLength={4000}
                className="min-w-0 max-w-full w-full rounded-xl border border-[hsl(var(--border))] bg-white px-3 py-2 leading-relaxed"
              />
            </label>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[hsl(var(--muted))]">
            This opens your messaging app only. ATOM cannot see delivery. Confirm below only after you actually send.
          </p>
          <button
            type="button"
            disabled={!selected || !message.trim() || (request.channel === 'email' && !subject.trim()) || busy || opened}
            onClick={async () => {
              const success = await onInitiate(request, subject.trim(), message.trim())
              if (success) setOpened(true)
            }}
            className="rounded-xl bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            {busy ? 'Opening…' : `Open ${request.channel === 'whatsapp' ? 'WhatsApp' : 'email app'}`}
          </button>
        </div>
        {opened && request.channel === 'whatsapp' ? (
          <section id="whatsapp-confirmation" className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <h3 className="font-semibold">After sending in WhatsApp</h3>
            <p>Opening WhatsApp did not send the message. Only confirm after pressing Send in WhatsApp. ATOM cannot verify delivery.</p>
            <label className="block space-y-1">
              <span className="font-medium">Next follow-up (assisted reminder, no automatic sending)</span>
              <select className="w-full rounded-lg border p-2" value={followUpDays} onChange={e=>setFollowUpDays(e.target.value)}>
                <option value="2">In 2 days</option>
                <option value="3">In 3 days</option>
                <option value="7">In 7 days</option>
                <option value="none">No reminder</option>
              </select>
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={sentConfirmed} onChange={e=>setSentConfirmed(e.target.checked)}/>
              I confirm I actually sent this exact message to this {request.visitor ? 'contact' : 'prospect'} in WhatsApp.
            </label>
            {confirmError && <p role="alert" className="text-red-700">{confirmError}</p>}
            <button type="button" disabled={busy || !sentConfirmed}
              className="rounded-xl bg-emerald-800 px-4 py-2 text-white font-semibold disabled:opacity-40"
              onClick={async ()=>{
                setConfirmError(null)
                const days=followUpDays==='none'?null:Number(followUpDays)
                const at=days===null?null:new Date(Date.now()+days*86400000).toISOString()
                const success=await onConfirmSent(request,message.trim(),at)
                if(!success)setConfirmError('Could not record the confirmed send. The message has not been marked as sent.')
              }}>
              {busy?'Saving…':'Confirm sent & schedule follow-up'}
            </button>
            <p className="text-xs">No WhatsApp API, campaign, automated message, or delivery claim is enabled.</p>
          </section>
        ):null}
      </div>
    </div>
  )
}

export function ProspectTemplateAdmin({ templates, onUpdated }: AdminProps) {
  const [channel, setChannel] = useState<MessageChannel>('whatsapp')
  const [templateKey, setTemplateKey] = useState<MessageTemplateKey>('first_contact')
  const [language, setLanguage] = useState<MessageLanguage>('en')
  const [label, setLabel] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selected = useMemo(() => templates.find((item) => (
    templateId(item.channel, item.template_key, item.language) === templateId(channel, templateKey, language)
  )) ?? null, [templates, channel, templateKey, language])

  useEffect(() => {
    setLabel(selected?.label ?? '')
    setSubject(selected?.subject_template ?? '')
    setMessage(selected?.body_template ?? '')
    setNotice(null)
    setError(null)
  }, [selected])

  async function save() {
    if (!selected || busy) return
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      const response = await fetch('/api/admin/prospects/templates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          template_key: templateKey,
          language,
          label,
          subject_template: subject,
          body_template: message,
        }),
      })
      const data = await response.json()
      if (!response.ok || !data?.ok) throw new Error(data?.error || 'Template update failed.')
      onUpdated(data.template as ProspectMessageTemplateRow)
      setNotice('Template saved.')
    } catch (caught: any) {
      setError(String(caught?.message ?? caught ?? 'Template update failed.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="rounded-2xl border border-[hsl(var(--border))] bg-white p-4 shadow-soft">
      <summary className="cursor-pointer font-semibold">Message templates · Super Admin</summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-[hsl(var(--muted))]">
          Edit the defaults used in previews. Available variables: {'{{first_name}}'}, {'{{requested_class}}'}, {'{{trial_date}}'}.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span className="font-medium">Channel</span>
            <select value={channel} onChange={(event) => setChannel(event.target.value as MessageChannel)} className="w-full rounded-xl border px-3 py-2">
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Type</span>
            <select value={templateKey} onChange={(event) => setTemplateKey(event.target.value as MessageTemplateKey)} className="w-full rounded-xl border px-3 py-2">
              {(Object.keys(KEY_LABELS) as MessageTemplateKey[]).map((key) => <option key={key} value={key}>{KEY_LABELS[key]}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Language</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value as MessageLanguage)} className="w-full rounded-xl border px-3 py-2">
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
        </div>

        {!selected ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Template not found. Apply the lot 1F migration first.</div>
        ) : (
          <div className="space-y-3" dir={language === 'ar' ? 'rtl' : 'ltr'}>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Label</span>
              <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={120} className="w-full rounded-xl border px-3 py-2" />
            </label>
            {channel === 'email' ? (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Subject template</span>
                <input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={300} className="w-full rounded-xl border px-3 py-2" />
              </label>
            ) : null}
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Message template</span>
              <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={7} maxLength={4000} className="w-full rounded-xl border px-3 py-2 leading-relaxed" />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            {notice ? <span className="text-emerald-700">{notice}</span> : null}
            {error ? <span className="text-rose-700">{error}</span> : null}
          </div>
          <button type="button" onClick={() => void save()} disabled={!selected || busy || !label.trim() || !message.trim() || (channel === 'email' && !subject.trim())} className="rounded-xl bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {busy ? 'Saving…' : 'Save template'}
          </button>
        </div>
      </div>
    </details>
  )
}
