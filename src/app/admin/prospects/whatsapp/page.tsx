export const dynamic='force-dynamic'
import {redirect} from 'next/navigation'
import {getSessionUserCached} from '@/lib/requestCache'
import WhatsAppInbox from '@/components/admin/WhatsAppInbox'
export default async function WhatsAppInboxPage(){
 const me=await getSessionUserCached()
 if(!me)redirect('/login?next=/admin/prospects/whatsapp')
 if(me.role !== 'super_admin')return <main className="p-8">Access denied.</main>
 return <main className="mx-auto max-w-7xl px-3 py-2 sm:p-6">
 <WhatsAppInbox/>
 </main>
}
