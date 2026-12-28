// A room for people without Claude. The browsers of everybody in it talk to each other directly, over WebRTC. How they can
// reach each other they learn through public Nostr relays, which cannot read what passes through them. Trystero does that
// part. To lobby.js it looks like the room that Claude gives a page.
import {getRelaySockets, joinRoom} from 'trystero'

const GAME='mech-arena',RELAYS=8        // what the relays know the game by, and how many of them this page asks
const LANE=77                           // the number of the channel, which both sides open by themselves
const BEAT=250,LONGEST=8192,FULL=65536  // milliseconds between messages while nothing new happens, characters in one, and bytes that may wait to be sent
const SILENT=3000,PATIENT=8000          // milliseconds without a word until this side checks its own connection, and until a relay must have answered
const NAP=3000,WAKE=1500,STALE=90000    // milliseconds without a beat that mean a sleep, in which others must speak after it, and for which a refusal counts
const LETTERS='abcdefghijkmnpqrstuvwxyz23456789'

export const newCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>LETTERS[b%32]).join('')
// The code in the address of an invitation, or null.
export const codeIn=hash=>/^#room=([a-z0-9]{16})$/.exec(hash)?.[1]??null

// Whether this computer has a connection: then the site of the game answers.
const answers=home=>navigator.onLine===false?Promise.resolve(false):fetch(home,{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(4000)}).then(()=>true,()=>false)

// `name` is what the others see, and `home` the address of the site. The tests bring their own of the rest.
export function direct({code,name,home,join=joinRoom,sockets=getRelaySockets,reach=answers}){
  const others=new Map(),names=new Map(),heard=new Set(),start=performance.now()
  let me=null,own={},number=0,left=false,list=[],online=true,blocked=-Infinity,lost=-Infinity,asking=false,moved=0,met=false,last=Date.now()
  const entry=(peer,presence,sameTab=false)=>Object.freeze({peer,by:peer,isMe:sameTab,sameTab,kind:'viewer',guest:false,presence:Object.freeze(presence)})
  const renew=()=>{list=Object.freeze([...me?[entry(me,own,true)]:[],...[...others.values()].flatMap(o=>o.entry??[])]);for(const fn of heard)fn()}
  const link=join({appId:GAME,password:code,identity:'none',relayConfig:{redundancy:RELAYS,warnOnRelayFailure:false}},code)

  // Every message holds all that this side shows, so one that gets lost is made up for by the next, and nothing waits for it.
  function tell(to=others.values()){
    const text=JSON.stringify({n:++number,name,shows:own,...left&&{left}})
    for(const {lane} of to)if(lane.readyState==='open'&&lane.bufferedAmount<FULL)lane.send(text)
  }
  function hear(peer,text){
    const from=others.get(peer);let said
    if(!from||typeof text!=='string'||text.length>LONGEST)return
    try{said=JSON.parse(text)}catch{return}
    if(!Number.isSafeInteger(said?.n)||said.n<=from.number||!said.shows||typeof said.shows!=='object')return
    if(said.left===true){gone(peer);return}
    from.at=performance.now();from.number=said.n;online=true
    if(!from.entry||from.text!==text.slice(text.indexOf('"name"'))){
      from.text=text.slice(text.indexOf('"name"'));names.set(peer,typeof said.name==='string'?said.name:'');from.entry=entry(peer,said.shows);renew()
    }
  }
  link.onPeerJoin(({peerId:peer})=>{
    const line=link.getPeers()[peer]?.connection;if(!line)return
    others.get(peer)?.lane.close();blocked=-Infinity
    const lane=line.createDataChannel('game',{negotiated:true,id:LANE,ordered:false,maxRetransmits:0}),one={lane,number:-1,at:performance.now(),entry:null,text:''}
    others.set(peer,one);lane.onopen=()=>tell([one]);lane.onmessage=e=>hear(peer,e.data)
  })
  const gone=peer=>{if(others.delete(peer)){lost=performance.now();renew()}}
  link.onPeerLeave(({peerId})=>gone(peerId))
  // The others would find out by themselves, but only after some ten seconds.
  globalThis.addEventListener?.('pagehide',bye)
  function bye(){left=true;tell()}
  // The browser may keep the page and bring it back with its Back button, but its connections are gone.
  globalThis.addEventListener?.('pageshow',e=>{if(e.persisted)location.reload()})
  link.onError(e=>{if(e.code==='peer-connect-failed'&&!others.size){blocked=performance.now();renew()}})

  // When somebody falls silent, it matters whose connection has gone.
  async function check(){
    const now=performance.now()
    if(asking||online&&now-lost>30000&&[...others.values()].every(o=>now-o.at<SILENT))return
    asking=true
    const was=online;online=await reach(home)
    asking=false;if(online!==was)renew()
  }
  function beat(){
    const now=Date.now(),some=Object.values(sockets()).some(s=>s.readyState===1)
    if(now-last>NAP)setTimeout(rouse,WAKE)
    // All relays are gone at once: this computer has gone over to another network.
    if(met&&!some)moved++
    last=now;met=some;tell()
  }
  globalThis.addEventListener?.('offline',()=>moved++)
  // This computer has slept. A connection that has died in the meantime goes at once, so that Trystero makes a new one.
  // By itself it would take ten seconds more to see that.
  function rouse(){
    for(const [peer,o] of others)if(performance.now()-o.at>WAKE){const line=link.getPeers()[peer]?.connection;line?.close();line?.onconnectionstatechange?.()}
  }
  const beats=[setInterval(beat,BEAT),setInterval(check,1000)]
  const room=Object.freeze({
    async presence(patch){
      const next={...own,...patch}
      for(const k in next)if(next[k]===null)delete next[k]
      own=JSON.parse(JSON.stringify(next));renew();tell()
    },
    peers:()=>list,connected:()=>online,moved:()=>moved,
    onPeers(fn){heard.add(fn);return ()=>heard.delete(fn)}
  })
  const user=Object.freeze({profiles:async ids=>Object.fromEntries(ids.map(id=>[id,{name:names.get(id)??''}]))})
  const ready=link.getSelf().then(({peerId})=>{me=peerId;renew();return room})
  return {
    use:what=>what==='room'?ready:Promise.resolve(what==='user'?user:null),
    // Why nobody comes: 'blocked' if a connection to somebody has failed, 'deaf' if no relay answers. Otherwise null.
    get trouble(){return performance.now()-blocked<STALE&&!others.size?'blocked':performance.now()-start>PATIENT&&!Object.values(sockets()).some(s=>s.readyState===1)?'deaf':null},
    close(){bye();beats.forEach(clearInterval);link.leave()}
  }
}
