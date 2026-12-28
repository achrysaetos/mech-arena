// How this page reaches other people: the room that Claude gives it, or one that people enter with a link. Null where a
// browser can do neither.
import {codeIn, direct, newCode} from './direct.js'

const SITE='https://achrysaetos.github.io/mech-arena/'   // where the link leads if this page was opened from a file
const NAME='mech-bot.name',LONG=20
const clean=text=>String(text??'').replace(/[\p{C}\p{Z}\s]+/gu,' ').trim().slice(0,LONG).trim()

export function door({claude=globalThis.claude,storage,place=globalThis.location,able=!!globalThis.RTCPeerConnection,meet=direct}={}){
  if(claude?.use)return {open:true,link:null,trouble:null,use:name=>claude.use(name)}
  if(!able)return null
  const home=/^https?:$/.test(place.protocol)?place.origin+place.pathname:SITE,kept=()=>{try{return clean(storage?.getItem(NAME))}catch{return ''}}
  let code=codeIn(place.hash),room=null,enter
  const inside=new Promise(ok=>{enter=ok})
  return {
    use:what=>inside.then(()=>room.use(what)),
    // Whether somebody sent the link that led here, and whether this page has gone in.
    invited:!!code,get open(){return !!room},get trouble(){return room?.trouble??null},
    // What the others see of this person. The browser keeps it for the next time.
    name:kept(),
    // What to send to a friend, and the part of it that this page puts into its own address.
    get link(){return code&&home+this.hash},get hash(){return '#room='+code},
    // Goes into the room of the link, or into a new one.
    enter(name){
      if(room)return
      this.name=clean(name);try{storage?.setItem(NAME,this.name)}catch{}
      code??=newCode();room=meet({code,name:this.name,home});enter()
    }
  }
}
