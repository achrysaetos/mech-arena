// How this page reaches other people: the room that Claude gives it, or one on the server of the game, which people enter
// with a link.
import {codeIn, newCode, relay} from './relay.js'

const SITE='https://mech-arena.calt26dev.workers.dev/' // where the link leads if this page was opened from a file
const SERVER='wss://'+new URL(SITE).host               // the rooms are at the same address, see server/README.md
const NAME='mech-bot.name',ROOM='mech-bot.room',LONG=20
const clean=text=>String(text??'').replace(/[\p{C}\p{Z}\s]+/gu,' ').trim().slice(0,LONG).trim()

// `storage` lasts, and `session` ends with the tab. Either can be null, where the browser keeps nothing.
export function door({claude=globalThis.claude,storage,session,place=globalThis.location,meet=relay}={}){
  if(claude?.use)return {open:true,link:null,trouble:null,use:name=>claude.use(name)}
  const home=/^https?:$/.test(place.protocol)?place.origin+place.pathname:SITE,read=(from,key)=>{try{return from?.getItem(key)??null}catch{return null}},keep=(to,key,value)=>{try{to?.setItem(key,value)}catch{}}
  let code=codeIn(place.hash),room=null,enter
  const inside=new Promise(ok=>{enter=ok})
  return {
    use:what=>inside.then(()=>room.use(what)),
    // Whether somebody sent the link that led here, whether this tab was in that room before, and whether this page has gone in.
    invited:!!code,back:!!code&&read(session,ROOM)===code,get open(){return !!room},get trouble(){return room?.trouble??null},
    // What the others see of this person. The browser keeps it for the next time.
    name:clean(read(storage,NAME)),
    // What to send to a friend, and the part of it that this page puts into its own address.
    get link(){return code&&home+this.hash},get hash(){return '#room='+code},
    // Goes into the room of the link, or into a new one.
    enter(name){
      if(room)return
      this.name=clean(name);code??=newCode()
      keep(storage,NAME,this.name);keep(session,ROOM,code)
      room=meet({server:SERVER,code,name:this.name});enter()
    }
  }
}
