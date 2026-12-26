import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
function sign(value:string,secret:string){
 return createHmac('sha256',secret).update('atom-site-v1:'+value).digest('hex').slice(0,24)
}
export function webCode(secret:string, now=Date.now()){
 const value=now.toString(36)+'-'+randomBytes(8).toString('hex')
 return '[ATOM-'+value+'-'+sign(value,secret)+']'
}
export function readWebCode(body:string,secret:string,now=Date.now()){
 const match=body.match(/\[ATOM-([a-z0-9]{8,10}-[a-f0-9]{16})-([a-f0-9]{24})\]/)
 if(!match||!secret)return null
 const age=now-parseInt(match[1].split('-')[0],36)
 if(age<0||age>86400000)return null
 return timingSafeEqual(Buffer.from(match[2]),Buffer.from(sign(match[1],secret)))?match[0]:null
}
