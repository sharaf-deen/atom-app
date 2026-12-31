'use client'
import {isTrialReceipt} from '../../lib/waAssistant'
import {labels} from '../../lib/waMenus'
import {MenuControls,MenuSettings} from './WaMenus'
import {useCallback,useEffect,useRef,useState} from 'react'

type Message={id:string;client_request_id:string|null;body:string;direction:string;status:string;occurred_at:string;message_type:string;error_code:string|null}
type Conversation={
  id:string;wa_id:string;display_name:string|null;prospect_id:string|null
  pending_handoff:string|null;menu_profile:{handoff?:string;group?:string;level?:string;language?:string};last_inbound_at:string|null;last_message_at:string|null
  prospects:{full_name:string;status:string;next_follow_up_at:string|null}|null
  latest:Pick<Message,'id'|'direction'|'status'|'body'>[]
}
type Template={template_key:string;language:string;label:string;body_template:string}
type Inbox={viewer:string;configured:boolean;ai:boolean;conversations:Conversation[];templates:Template[]}
type Draft={text:string;source?:string;forMessage?:string;trial?:string}
const api='/api/admin/prospects/whatsapp'
const nameOf=(r:Conversation)=>r.prospects?.full_name||r.display_name||r.wa_id
const clean=(s:string)=>s.replace(/\[ATOM-[a-z0-9-]+\]/gi,'').trim()
const date=(s:string|null)=>s?new Date(s).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'}):''
const button='min-h-11 rounded-xl border px-3 py-2 text-sm font-medium disabled:opacity-50'
async function suggestion(id:string,message:string,language:string,signal?:AbortSignal):Promise<Draft>{
  const res=await fetch(api+'/suggest',{
    method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({conversation_id:id,message_id:message,language})
  })
  if(!res.ok)throw Error('Suggestion unavailable')
  const {draft,source}=await res.json()
  if(typeof draft!=='string'||!draft.trim())throw Error('Empty draft')
  return {text:draft,source,forMessage:message}
}
async function get(path:string,signal:AbortSignal){
  const res=await fetch(path,{cache:'no-store',signal})
  if(!res.ok)throw Error(String(res.status))
  return res.json()
}

export default function WhatsAppInbox(){
  const [box,setBox]=useState<Inbox>()
  const [id,setId]=useState('')
  const [messages,setMessages]=useState<Message[]>([])
  const [drafts,setDrafts]=useState<Record<string,Draft>>({})
  const [seen,setSeen]=useState<Record<string,string>>({})
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState('All')
  const [language,setLanguage]=useState('auto')
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [syncError,setSyncError]=useState(false)
  const [updated,setUpdated]=useState('')
  const [preparing,setPreparing]=useState('')
  const [notice,setNotice]=useState('')
  const request=useRef<AbortController>()
  const pane=useRef<HTMLDivElement>(null)
  const nearBottom=useRef(true)
  const rows=box?.conversations??[]
  const selected=rows.find(r=>r.id===id)
  const last=messages[messages.length-1]
  const draft=drafts[id]??{text:''}
  const age=Date.now()-Date.parse(selected?.last_inbound_at||'')
  const canReply=age>=-60000 && age<23*3600000
  const current=!!last && last.id===selected?.latest[0]?.id && !syncError
  const trial=isTrialReceipt(selected,last)?selected?.pending_handoff??undefined:undefined
  const canSuggest=!!trial||(last?.direction==='inbound'&&last.message_type==='text')
  const stale=!!draft.text && ((!!draft.forMessage && draft.forMessage!==last?.id)||(!!draft.trial&&draft.trial!==trial))
  const autoMessage=trial&&canReply&&current&&!draft.text&&!busy?last.id:undefined
  const attempted=useRef(new Set<string>())
  const preparingHere=!!autoMessage && preparing===autoMessage
  function edit(value:Draft){setDrafts(prev=>({...prev,[id]:value}))}

  const refresh=useCallback(async()=>{
    request.current?.abort()
    const controller=new AbortController()
    request.current=controller
    const {signal}=controller
    const timeout=setTimeout(()=>controller.abort(),12000)
    try{
      const [inbox,thread]:[Inbox,{messages:Message[]}]=await Promise.all([
        get(api,signal),id?get(api+'?conversation_id='+encodeURIComponent(id),signal):Promise.resolve({messages:[]})
      ])
      if(signal.aborted)return
      setBox(inbox)
      setMessages(thread.messages)
      setUpdated(new Date().toLocaleTimeString('en-GB',{timeZone:'Africa/Cairo'}))
      setSyncError(false)
      const key='atom.wa.seen.'+inbox.viewer
      const newest=thread.messages[thread.messages.length-1]
      let saved:Record<string,string>={}
      try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
      if(newest && document.visibilityState==='visible'){
        saved[id]=newest.id
        try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
      }
      setSeen(prev=>({...prev,...saved}))
    }catch(e){
      if(request.current!==controller)return
      if(e instanceof Error && ['403','401'].includes(e.message)){
        setBox(undefined);setMessages([]);setDrafts({});setId('')
      }
      setSyncError(true)
    }finally{clearTimeout(timeout)}
  },[id])

  useEffect(()=>{
    function poll(){if(!document.hidden)void refresh()}
    poll()
    const timer=setInterval(poll,15000)
    document.addEventListener('visibilitychange',poll)
    return ()=>{
      clearInterval(timer)
      document.removeEventListener('visibilitychange',poll)
      request.current?.abort()
      request.current=undefined
    }
  },[refresh])
  useEffect(()=>{
    if(nearBottom.current && pane.current)pane.current.scrollTop=pane.current.scrollHeight
  },[last?.id])
  useEffect(()=>{
    if(window.innerWidth<768)window.scrollTo(0,0)
  },[id])

  // Prepare on opening a pending trial or when one arrives in the open
  // thread. Never queue a send or replace a human's work during polling.
  useEffect(()=>{
    if(!autoMessage||!trial||attempted.current.has(autoMessage))return
    const controller=new AbortController()
    const attempts=attempted.current
    attempts.add(autoMessage)
    let finished=false
    setPreparing(autoMessage)
    suggestion(id,autoMessage,'auto',controller.signal).then(result=>{
      if(!controller.signal.aborted)setDrafts(prev=>prev[id]?.text?prev:{...prev,[id]:{...result,trial}})
    }).catch(()=>{
      if(!controller.signal.aborted)setError('Could not prepare the trial reply. Try again or write your own.')
    }).finally(()=>{
      finished=true
      if(!controller.signal.aborted)setPreparing('')
    })
    return ()=>{
      controller.abort()
      if(!finished)attempts.delete(autoMessage)
    }
  },[id,autoMessage,trial])

  const unread=(r:Conversation)=>r.latest[0]?.direction==='inbound' && seen[r.id]!==r.latest[0].id
  const handoffLabel=(r:Conversation)=>r.menu_profile?.handoff==='request'?'Trial Requested':'Team requested'
  const pending=(r:Conversation)=>!!r.pending_handoff||r.latest[0]?.direction==='inbound'||r.latest[0]?.status==='failed'
  const visible=rows.filter(r=>{
    const term=query.trim().toLowerCase()
    const digits=term.replace(/\D/g,'')
    return (filter==='All'||(filter==='Unread'?unread(r):filter==='Handoffs'?!!r.pending_handoff:pending(r))) &&
      ([nameOf(r),r.display_name,clean(r.latest[0]?.body||'')].join(' ').toLowerCase().includes(term)||
        (digits && r.wa_id.includes(digits)))
  })
  const count=rows.filter(unread).length
  async function handleTask(){
    if(!selected?.pending_handoff||busy||!window.confirm('Close this inbox task? Menus stay paused. Update booking and follow-up separately in Prospects.'))return
    setBusy('task');setError('')
    try{
      const res=await fetch(api+'/menus?id='+encodeURIComponent(selected.id),{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({task:selected.pending_handoff})
      })
      if(!res.ok)throw Error()
      window.dispatchEvent(new Event('atom:notifications:changed'))
    }catch{setError('Could not close this task. Check the latest conversation.')}
    finally{await refresh();setBusy('')}
  }
  async function submit(suggest:boolean){
    if(!selected||!canReply||!current||busy)return
    if(suggest && (!canSuggest||draft.text||preparingHere))return
    const message=draft.text.trim()
    if(!suggest && (!message||stale||!box?.configured||!window.confirm(
      'Send to '+nameOf(selected)+' (+'+selected.wa_id+')?\n\n'+message)))return
    setBusy(suggest?'suggest':'send');setError('');setNotice('')
    try{
      if(suggest){
        edit({...await suggestion(id,last.id,language),trial})
        return
      }
      const res=await fetch(api,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({conversation_id:id,client_request_id:crypto.randomUUID(),message,
          reply_to_id:last.id,pending_handoff:selected.pending_handoff})
      })
      const data=await res.json()
      if(!res.ok){
        setError(data.details||data.error||'Request failed. Refresh and check the conversation.')
        return
      }
      edit({text:''});setNotice('Accepted by Meta. Check the message below for delivery updates.')
    }catch{
      setError(suggest?'Suggestion unavailable. Write a manual reply.':'Unknown send result. Check WhatsApp before retrying.')
    }finally{await refresh();setBusy('')}
  }
  return <div className="space-y-3 text-slate-900">
    <div className={selected?'hidden md:block md:space-y-3':'space-y-3'}>
    <h1 className="text-xl font-semibold sm:text-2xl">WhatsApp Business Inbox</h1>
    <p className="text-sm text-slate-600">Website enquiries · Guided menus are optional. AI drafts always require your approval.</p>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span role="status">{count} unread on this device · {updated?'Updated '+updated+' Cairo':'Loading…'}</span>
      <button className={button} onClick={()=>void refresh()}>Refresh</button>
    </div>
    <MenuSettings/>
    </div>
    {syncError&&<p role="alert">Sync interrupted. Refresh or sign in again before sending.</p>}
    {box&&!box.configured&&<p role="alert">WhatsApp sending is unavailable.</p>}
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
      <section className={(selected?'hidden md:block ':'')+'min-w-0 space-y-3 rounded-2xl border bg-white p-3'}>
        <input type="search" aria-label="Search conversations" placeholder="Name, phone or latest message" value={query} onChange={e=>setQuery(e.target.value)} className="w-full max-w-full rounded-lg border p-2 text-base md:text-sm"/>
        <div className="flex flex-wrap gap-1">{['All','Unread','Needs reply','Handoffs'].map(f=>
          <button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)} className={'min-h-10 rounded-full px-2.5 py-1 text-xs '+(filter===f?'bg-slate-900 text-white':'bg-slate-100')}>{f}</button>)}</div>
        <div className="md:max-h-[65vh] space-y-1 overflow-y-auto">
          {box&&!visible.length&&<p className="p-3 text-sm">No matching conversations.</p>}
          {visible.map(r=><button key={r.id} disabled={!!busy} aria-pressed={r.id===id}
            className={'block w-full rounded-xl border p-3 text-left text-sm '+(id===r.id?'border-emerald-600 bg-emerald-50':'border-transparent hover:bg-slate-50')}
            onClick={()=>{
              if(id===r.id){void refresh();return}
              request.current?.abort();nearBottom.current=true
              setId(r.id);setMessages([]);setError('');setNotice('');setLanguage('auto')
            }}>
            <span className="flex items-center justify-between gap-2"><strong className="truncate">{nameOf(r)}</strong>
              {r.pending_handoff&&<strong className="text-cyan-800">{handoffLabel(r)}</strong>}
              {unread(r)&&<span className="rounded-full bg-emerald-700 px-2 text-xs text-white">New</span>}</span>
            <span className="block truncate text-xs text-slate-500">+{r.wa_id} · {date(r.last_message_at)}</span>
            <span className="block truncate" dir="auto">{drafts[r.id]?.text?'Draft · '+drafts[r.id].text:clean(r.latest[0]?.body||'')||'Attachment'}</span>
          </button>)}
        </div>
        {rows.length===100&&<small>Showing the latest 100 conversations.</small>}
      </section>
      <section className={(selected?'':'hidden md:block ')+'min-w-0 space-y-2 bg-white md:space-y-3 md:rounded-2xl md:border md:p-4'}>
        {!selected?<p className="text-sm">Select a website enquiry to review and reply.</p>:<>
          <div className="flex items-center gap-2">
            <button disabled={!!busy} className={button+' md:hidden'} onClick={()=>{
              request.current?.abort();setId('');setMessages([]);setError('');setNotice('')
            }}>← Inbox</button>
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-semibold" dir="auto">{nameOf(selected)}</h2>
              <p className="text-xs">+{selected.wa_id} · {canReply?'Reply window open':'Free-form replies closed'}</p>
            </div>
            <button className={button+' md:hidden'} aria-label="Refresh conversation" onClick={()=>void refresh()}>↻</button>
          </div>
          <details key={id} className="rounded-xl border p-2 text-sm">
            <summary className="cursor-pointer break-words py-1 font-medium">
              {[selected.menu_profile?.group,selected.menu_profile?.level,selected.menu_profile?.language]
              .map(v=>v&&labels[v]?.[0]).filter(Boolean).join(' · ')||'Contact'} · Details
            </summary>
            <div className="mt-2 space-y-3">
              {selected.prospect_id&&<a target="_blank" rel="noopener noreferrer" className={button+' inline-block'} href={'/admin/prospects#prospect-'+selected.prospect_id}>Prospect & follow-up ↗</a>}
              <MenuControls id={id} key={id+last?.id+selected.pending_handoff}/>
              {selected.prospects&&<p className="text-xs text-slate-600">{selected.prospects.status.replace(/_/g,' ')} · {selected.prospects.next_follow_up_at?'Follow-up '+date(selected.prospects.next_follow_up_at):'No follow-up scheduled'}</p>}
            </div>
          </details>
          {selected.pending_handoff&&<div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-cyan-50 p-2 text-sm">
            <div><strong>{handoffLabel(selected)}</strong><p className="text-xs">Menus paused · Reply personally</p></div>
            <button className={button+' bg-white'} disabled={!!busy} onClick={()=>void handleTask()}>Mark handled</button>
            {!selected.prospect_id&&<p>Check for duplicate contacts before linking a prospect.</p>}
          </div>}
          <div ref={pane} onScroll={e=>{const el=e.currentTarget;nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<60}} className="max-h-[40dvh] space-y-2 overflow-auto rounded-xl bg-slate-50 p-2 md:max-h-[48vh] md:p-3">
            {!last&&<small>Loading messages…</small>}
            {messages.map(m=><div key={m.id} className={'w-fit max-w-[93%] rounded-xl p-2.5 text-sm shadow-sm '+(m.direction==='outbound'?'ml-auto bg-emerald-100':'bg-white')}>
              <div dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{clean(m.body)||'['+m.message_type+']'}</div>
              <div className={'mt-1 text-xs '+(m.status==='failed'?'text-red-700':'text-slate-600')}>{date(m.occurred_at)} · {m.status} {m.error_code}</div>
            </div>)}
          </div>
          {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
          {preparingHere&&<p role="status" className="text-sm">Preparing your trial reply…</p>}
          {canReply&&canSuggest&&!preparingHere&&!draft.text&&<div className="flex flex-wrap gap-2">
            <select className={button} aria-label="Reply language" value={language} disabled={!!busy} onChange={e=>setLanguage(e.target.value)}>
              <option value="auto">Auto language</option><option value="fr">Français</option><option value="en">English</option><option value="ar">عربي مصري</option>
            </select>
            <button disabled={!current||!!busy||!!draft.text} className={button} onClick={()=>void submit(true)}>{busy==='suggest'?'Preparing…':box?.ai?'Suggest with AI':'Suggest quick reply'}</button>
          </div>}
          {!draft.text&&!preparingHere&&!!box?.templates.length&&<select aria-label="Templates" className="w-full max-w-full rounded-lg border p-2 text-base md:text-sm" disabled={!!busy||!!draft.text} value="" onChange={e=>{
            const t=box.templates[Number(e.target.value)]
            if(t)edit({text:t.body_template.replace(/{{\s*first_name\s*}}/g,(selected.prospects?.full_name||selected.display_name||'there').split(/\s+/)[0]).replace(/{{\s*requested_class\s*}}/g,'Jiu-Jitsu').replace(/{{\s*trial_date\s*}}/g,'the agreed date'),source:'template'})
          }}><option value="" disabled>Choose an editable template</option>{box.templates.map((t,i)=><option key={i} value={i}>{t.label} · {t.language}</option>)}</select>}
          <label className="block text-sm font-medium">{draft.source==='ai'?'AI draft · verify details':draft.source==='template'?'Template · review before sending':'Your reply'}
            <textarea dir="auto" disabled={!!busy} rows={draft.text?5:3} maxLength={4096} className="mt-1 block w-full rounded-xl border p-3 text-base font-normal md:text-sm" value={draft.text} onChange={e=>edit({text:e.target.value})}/>
          </label>
          {stale&&<p role="alert">The conversation changed. Review and edit the draft before sending.</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <small>{draft.text.length}/4096 · Unsaved draft</small>
            {!!draft.text&&<button disabled={!!busy} className="min-h-11 px-2 text-sm" onClick={()=>{if(window.confirm('Discard this draft?'))edit({text:''})}}>Discard</button>}
            <button className={button+' w-full bg-slate-900 text-white sm:w-auto'} disabled={!current||!!busy||!box?.configured||!canReply||!!stale||!draft.text.trim()||draft.text.length>4096} onClick={()=>void submit(false)}>{busy==='send'?'Sending…':'Review & send'}</button>
          </div>
        </>}
      </section>
    </div>
  </div>
}
