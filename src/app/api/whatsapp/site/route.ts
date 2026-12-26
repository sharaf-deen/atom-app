import {webCode} from '@/lib/waWebsite'
import {configuredWhatsApp} from '@/lib/whatsappCloud'
export const dynamic='force-dynamic'
export function GET(req:Request){
 const fallback='https://wa.me/201558667512'
 const phone=process.env.WA_SITE_DESTINATION||''
 let url=fallback
 const source=req.headers.get('referer')||''
 if(/^https:\/\/(www\.)?atomjiujitsuhq\.com\//i.test(source)&&configuredWhatsApp()&&/^[1-9]\d{7,14}$/.test(phone)){
   const message='Hello ATOM! I would like more information about Jiu-Jitsu. '+webCode(process.env.WA_APP_SECRET!)
   url='https://wa.me/'+phone+'?text='+encodeURIComponent(message)
 }
 return new Response(null,{status:302,headers:{Location:url,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
}
