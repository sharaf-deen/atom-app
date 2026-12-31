'use client'
import {useState,useEffect} from 'react'
import {labels,longKeys,plan,languages} from '../../lib/waMenus'
const api='/api/admin/prospects/whatsapp/menus'
const btn='rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-50'
async function request(path:string,body?:unknown){
 const res=await fetch(path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
 if(!res.ok)throw Error()
 return res.json()
}
export function MenuControls({id}:{id:string}){
 const path=api+'?id='+encodeURIComponent(id)
 const [info,set]=useState<{pending_handoff:string|null;menu_mode:string;menu_profile:Record<string,string>}>()
 const [busy,lock]=useState(false)
 const [error,warn]=useState(false)
 useEffect(()=>{let live=true
   request(path).then(data=>{if(live)set(data)}).catch(()=>{if(live)warn(true)})
   return ()=>{live=false}
 },[path])
 async function change(mode:string){
   if(mode==='test'&&!confirm('Enable automatic menus for this contact even when general menus are off?'))return
   lock(true)
   try{set(await request(path,{mode}));warn(false)}catch{warn(true)}finally{lock(false)}
 }
 return <div className="flex flex-wrap items-center gap-2 text-xs">
   {info&&<><label>Guided menus <select className={btn} disabled={busy||!!info.pending_handoff} value={info.menu_mode} onChange={e=>void change(e.target.value)}>
     <option value="inherit">Use general setting</option><option value="paused">Paused · human only</option><option value="test">Test on this chat</option>
   </select></label>
   {Object.entries(info.menu_profile).filter(([k])=>k!=='handoff'||info.menu_mode==='paused').map(([k,v])=><span className="rounded-full bg-slate-100 px-2 py-1" key={k}>{k} · {labels[v]?.[0]||v}</span>)}</>}
   {error&&<span role="alert">Unable to load or save menus.</span>}
 </div>
}
export function MenuSettings(){
 const [cfg,set]=useState<{enabled:boolean;labels:typeof labels;counts:number[]}>()
 const [lang,choose]=useState(0)
 const [busy,lock]=useState(false)
 const [msg,note]=useState('')
 const [preview,show]=useState(()=>plan('start',{}))
 useEffect(()=>{request(api).then(set).catch(()=>note('Settings unavailable'))},[])
 async function save(){
   if(!cfg||!confirm(cfg.enabled?'Enable automatic menus for website enquiries?':'Save with general menus off? Individual test chats remain active.'))return
   lock(true)
   try{set(await request(api,cfg));note('Saved')}catch{note('Save failed. Check all translations.')}finally{lock(false)}
 }
 return <details className="rounded-xl border p-3 text-sm">
 <summary className="cursor-pointer font-semibold">Guided menus · {cfg?(cfg.enabled?'On':'Off'):'Settings'}</summary>
 {cfg&&<fieldset disabled={busy} className="mt-3 space-y-3">
 <p className="text-xs">Conversations · {['Test','Paused','Trial','Rates','Schedule'].map((k,i)=>k+' '+(cfg.counts[i]??'–')).join(' · ')}</p>
 <label><input type="checkbox" checked={cfg.enabled} onChange={e=>{set({...cfg,enabled:e.target.checked});note('Unsaved changes')}}/> Enable for website prospects</label>
 <p>New website chats get a language menu. Existing contacts can type MENU. Test chats override this switch. Choosing the team or requesting a trial pauses automation.</p>
 <div className="grid gap-4 md:grid-cols-2"><section>
 <select className={btn} aria-label="Edit language" value={lang} onChange={e=>choose(Number(e.target.value))}>{languages.map((v,i)=><option value={i} key={v}>{labels[v][0]}</option>)}</select>
 <div className="max-h-64 overflow-auto">{Object.entries(cfg.labels).map(([key,row])=><label key={key} className="block py-1">{key}
 <input className="block w-full rounded border p-2" dir="auto" maxLength={longKeys.includes(key)?160:24} value={row[lang]} onChange={e=>{
 set({...cfg,labels:{...cfg.labels,[key]:row.map((v,i)=>i===lang?e.target.value:v)}});note('Unsaved changes')
 }}/></label>)}</div></section>
 <section className="rounded-xl bg-emerald-50 p-4">
 <button className={btn} onClick={()=>show(plan('start',{},cfg.labels))}>Restart preview</button>
 <p className="my-2 text-xs">Preview only · Live prices and schedules omitted</p>
 <p className="whitespace-pre-wrap" dir="auto">{preview.body}</p>
 {preview.interactive.action.sections[0].rows.map(r=><button key={r.id} className={btn+' m-1'} onClick={()=>show(plan(r.id,preview.profile,cfg.labels))}>{r.title}</button>)}
 </section></div>
 <button className={btn} onClick={()=>void save()}>Save menus</button>
 </fieldset>}<span role="status">{msg}</span></details>
}
