// A room for people without Claude. The server of the game passes on what everybody in it shows, see server/worker.js. To
// lobby.js it looks like the room that Claude gives a page.
const EVERY=33                          // milliseconds from one message to the next at least
const QUIET=2000,OFTEN=20000,DEAD=4000  // without a word until this side asks for one, how often it asks anyway, and without an answer until the line counts as cut
const AGAIN=[200,1000,...Array(12).fill(2000),8000,15000,30000] // before each new try to connect. A duel can be saved for some twenty seconds
const PATIENT=6000                      // without a line until the player is told
const LETTERS='abcdefghijkmnpqrstuvwxyz23456789'
const some=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>LETTERS[b%32]).join('')

export const newCode=()=>some(16)
// The code in the address of an invitation, or null.
export const codeIn=hash=>/^#room=([a-z0-9]{16})$/.exec(hash)?.[1]??null

// `server` is the address of the rooms, such as wss://example.com. `name` is what the others see.
export function relay({server,code,name,Socket=WebSocket}){
  const key=some(24),others=new Map(),names=new Map(),heard=new Set()
  let me=null,own={},socket=null,open=false,tries=0,sent=-Infinity,due=0,again=0,last=0,asked=0,waits=false,cut=performance.now(),list=[],ended=null,met
  const ready=new Promise((ok,no)=>{met={ok,no}});ready.catch(()=>{})
  const entry=(peer,presence,sameTab=false)=>Object.freeze({peer,by:peer,isMe:sameTab,sameTab,kind:'viewer',guest:false,presence:Object.freeze(presence)})
  const renew=()=>{list=Object.freeze([...me?[entry(me,own,true)]:[],...others.values()]);for(const {fn} of heard)fn()}

  // A message holds all that this side shows, so whatever gets lost with a line is made up for by the next one.
  function flush(){
    clearTimeout(due);due=0
    if(!open)return
    sent=performance.now();socket.send(JSON.stringify({name,shows:own}))
  }
  // A page in the background gets its timers late, so whatever may go goes at once.
  function send(){
    if(!open||due)return
    const left=sent+EVERY-performance.now()
    if(left<=0)flush();else due=setTimeout(flush,left)
  }
  function hear(text){
    last=performance.now();waits=false
    if(text==='pong')return
    if(text[0]!=='{'){
      const peer=text.slice(0,12);let said
      try{said=JSON.parse(text.slice(12))}catch{return}
      if(!said||!said.shows||typeof said.shows!=='object')return
      names.set(peer,typeof said.name==='string'?said.name:'');others.set(peer,entry(peer,said.shows));renew();return
    }
    const {you,here,in:came,out,full}=JSON.parse(text)
    if(full){end('full');return}
    if(you){
      me=you;tries=0;open=true
      for(const peer of others.keys())if(!here.includes(peer))others.delete(peer)
      met.ok(room);renew()
    }
    if(out&&others.delete(out))renew()
    // Everybody shows a newcomer what they show the others.
    if(you)flush();else if(came)send()
  }
  function connect(){
    const mine=socket=new Socket(`${server}/room/${code}?key=${key}`)
    asked=performance.now();waits=true
    mine.onmessage=e=>{if(mine===socket)hear(e.data)}
    mine.onclose=()=>{if(mine===socket)lost()}
  }
  function lost(){
    if(open)cut=performance.now()
    const old=socket;open=false;waits=false;socket=null;clearTimeout(due);due=0;old.close()
    again=setTimeout(connect,AGAIN[Math.min(tries++,AGAIN.length-1)])
  }
  // The computer is back on the network, or somebody looks at the page again.
  const retry=()=>{if(!ended&&!socket){clearTimeout(again);connect()}}
  globalThis.addEventListener?.('online',retry);globalThis.document?.addEventListener('visibilitychange',retry)
  // A line can be dead without anybody saying so.
  const watch=setInterval(()=>{
    const now=performance.now()
    // Nobody knows any more who is still here.
    if(!open&&others.size&&now-cut>PATIENT){others.clear();renew()}
    if(!socket)return
    if(waits){if(now-asked>DEAD)lost()}
    else if(now-last>QUIET||now-asked>OFTEN){asked=now;waits=true;socket.send('ping')}
  },500)
  function end(code){
    if(ended)return
    ended=code;globalThis.removeEventListener?.('online',retry);globalThis.document?.removeEventListener('visibilitychange',retry);clearInterval(watch);clearTimeout(due);clearTimeout(again);open=false
    const old=socket;socket=null;old?.close();met.no({code});others.clear()
    for(const {gone} of heard)gone?.({code})
  }
  const room=Object.freeze({
    async presence(patch){
      const next={...own,...patch}
      for(const k in next)if(next[k]===null)delete next[k]
      own=JSON.parse(JSON.stringify(next));renew();send()
    },
    peers:()=>list,connected:()=>open,
    onPeers(fn,gone){const one={fn,gone};heard.add(one);return ()=>heard.delete(one)}
  })
  const user=Object.freeze({profiles:async ids=>Object.fromEntries(ids.map(id=>[id,{name:names.get(id)??''}]))})
  connect()
  return {
    use:what=>what==='room'?ready:Promise.resolve(what==='user'?user:null),
    // Why nobody comes: 'full' if there is no place in the room, 'deaf' if the server does not answer. Otherwise null.
    get trouble(){return ended==='full'?'full':!open&&performance.now()-cut>PATIENT?'deaf':null},
    close:()=>end('closed')
  }
}
