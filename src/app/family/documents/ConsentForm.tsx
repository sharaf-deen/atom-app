'use client'

import { useFormState, useFormStatus } from 'react-dom'
import { acceptFamilyDocuments } from './actions'

function Submit({ name }: { name: string }) {
  const { pending } = useFormStatus()
  return <button disabled={pending} className="rounded-xl bg-black px-4 py-2 text-white disabled:opacity-50">
    {pending ? 'Saving…' : `Accept for ${name}`}
  </button>
}

export default function ConsentForm({ familyId, childId, name, documents }: {
  familyId: string; childId: string; name: string
  documents: { id: string; title: string; version_label: string; published_url: string }[]
}) {
  const [message, action] = useFormState(acceptFamilyDocuments.bind(null, familyId, childId), '')
  return <form action={action} className="grid gap-3">
    {documents.map(doc => <div key={doc.id}>
      <a href={doc.published_url} target="_blank" rel="noreferrer" className="underline">{doc.title} · {doc.version_label}</a>
      <label className="mt-1 flex items-center gap-2"><input type="checkbox" required name="version" value={doc.id} />
        I have read and accept this document for {name}.
      </label>
    </div>)}
    <label>Your full name <input required minLength={2} name="signer" className="block rounded-xl border p-2" /></label>
    <Submit name={name} />
    {message && <p role="status">{message}</p>}
  </form>
}
