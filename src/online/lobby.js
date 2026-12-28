// Who else has the page open, and how two of them agree on a duel. No browser: `use` comes in, and gives the room of the
// page as Claude has it, and the names of the people in it.
//
// Everybody shows a few fields, and nobody decides for anybody else. Two of them fight when each wants the other:
//   game  {v: the version of the page, mech, busy: whether they are in the arena}
//   want  {who: the peer that they want to fight, n: a number of its own for every time, mech, loadout, call}, or nothing
//   duel  what one side says about the duel that goes on, see duel.js and lockstep.js. It stays until the next one
import {visitor} from '../garage/save.js'
import {Duel} from './duel.js'

// tools/build.mjs puts a number here that changes with the code. Two different versions would not come to the same fight.
export const VERSION='__VERSION__'
const POLL=250,REST=40,LONG=20
const GAP=3000          // milliseconds that somebody may be missing from the room, which happens for a moment with every new connection
const clean=text=>String(text??'').replace(/[\p{C}\p{Z}\s]+/gu,' ').trim()
const cut=(text,most)=>text.length>most?text.slice(0,most-1).trimEnd()+'…':text
const token=()=>1+Math.floor(Math.random()*(2**31-2))
const tokened=n=>Number.isSafeInteger(n)&&n>0&&n<2**31

// `changed` is called when there is something new to show, and `begin(duel)` when two have agreed.
export function lobby({use,known,changed,begin}){
  let room=null,user=null,state=use?'connecting':'off',people=[],want=null,duel=null,seen='',last=0,looked=0,soon=0
  const names=new Map(),scores=new Map(),stay=new Map()
  const say=patch=>room?.presence(patch).catch(e=>{if(e?.code==='invalid_argument')console.error(e)})
  const own={v:VERSION,mech:null,busy:false}
  const self=()=>room.peers().find(p=>p.sameTab)

  // A name comes a moment after its person does.
  async function learn(ids){
    for(const id of ids)names.set(id,'')
    const found=await user.profiles(ids).catch(()=>null)
    if(!found){setTimeout(()=>ids.forEach(id=>names.delete(id)),20*POLL);return}
    for(const id of ids)names.set(id,clean(found?.[id]?.name))
    look()
  }
  function look(){
    if(!room)return
    const me=self(),fresh=[],time=looked=performance.now()
    people=room.peers().filter(p=>!p.sameTab&&p.kind==='viewer'&&typeof p.presence.game?.v==='string').map(({peer,by,isMe,presence:{game,want:w}})=>{
      if(by&&!isMe&&user&&!names.has(by))fresh.push(by)
      const whole=isMe?'You, in another window':names.get(by)||'Someone',mech=known.mechs.find(m=>m.id===game.mech)
      return {peer,key:by??peer,name:cut(whole,LONG),short:isMe?'Player 2':cut(whole.split(' ')[0],14),mech:mech?.id??known.mechs[0].id,
        old:game.v!==VERSION,busy:game.busy===true,waits:!!me&&w?.who===me.peer&&tokened(w.n)&&w.n!==last,want:w}
    })
    for(const p of people)stay.set(p.peer,{p,till:time+GAP})
    for(const [peer,{p,till}] of stay)if(till<time)stay.delete(peer);else if(!people.some(q=>q.peer===peer))people.push({...p,waits:false})
    people.sort((a,b)=>a.peer<b.peer?-1:1)
    if(fresh.length)learn(fresh)
    // The arena keeps the time of a duel, once it has built the fight.
    if(duel&&!duel.link)duel.wait(0)
    // What this side wants has been heard once the other one speaks of the same duel.
    if(duel?.seen&&want)withdraw()
    if(want&&!duel){
      const them=people.find(p=>p.peer===want.who)
      if(!them){withdraw();return look()}
      if(them.waits&&!them.old)agree(me.peer,them)
    }
    const now=JSON.stringify([state,want?.who,duel?.end,people.map(({want,...p})=>p)])
    if(now!==seen){seen=now;changed()}
  }
  // Both computers come to the same fight, because both know what each of the two said.
  function agree(me,them){
    const pair=[{peer:me,said:JSON.parse(JSON.stringify(want))},{peer:them.peer,said:them.want}].sort((a,b)=>a.peer<b.peer?-1:1)
    const entries=pair.map(p=>visitor(p.said,known)),seat=pair[0].peer===me?0:1,[a,b]=pair.map(p=>p.said.n)
    if(!entries[1-seat])return
    entries[1-seat].name=them.short;last=them.want.n
    duel=new Duel({id:a+'.'+b,seat,entries,seed:(a^Math.imul(b,0x9e3779b1))>>>1,peer:them.peer,token:them.want.n,name:them.short,line:{
      read:()=>room?.peers().find(p=>p.peer===them.peer)?.presence,say:m=>say({duel:m}),connected:()=>!!room?.connected(),moved:()=>room?.moved?.()}})
    duel.key=them.key
    begin(duel)
  }
  function withdraw(){if(want){want=null;say({want:null})}}
  async function connect(){
    const [r,u]=await Promise.all(['room','user'].map(name=>use(name).catch(e=>{console.warn('No '+name,e);return null})))
    user=u
    if(!r){state='off';changed();return}
    room=r;state='on'
    say({game:own})
    const lost=()=>{room=null;state='off';people=[];want=null;changed()}
    // However often somebody speaks, the page looks only so many times a second.
    const stir=()=>{
      const rest=looked+REST-performance.now()
      if(rest<=0)look();else soon||=setTimeout(()=>{soon=0;look()},rest)
    }
    room.onPeers(stir,lost);setInterval(look,POLL);look()
  }
  if(use)connect()

  return {
    // 'connecting', 'on', or 'off' where nobody can be met
    get state(){return state},
    get people(){return people},
    get duel(){return duel},
    // The one whom this side has asked for and waits for.
    get waiting(){return want&&!duel?people.find(p=>p.peer===want.who)??null:null},
    // What the others see of this one: the mech in front of it, and whether it is in the arena.
    show(part){
      if(Object.entries(part).every(([k,v])=>own[k]===v))return
      Object.assign(own,part);say({game:{...own}})
    },
    // Ready to walk out against this person, like this.
    ask(peer,{mech,loadout,call}){
      if(!room||duel?.live||!people.some(p=>p.peer===peer&&!p.old))return
      close();want={who:peer,n:token(),mech,loadout,call};say({want});look()
    },
    withdraw(){withdraw();look()},
    close,
    // How often each of the two has won since the page was opened.
    score(key,won){
      const s=scores.get(key)??{you:0,them:0}
      if(won!==null)s[won?'you':'them']++
      scores.set(key,s);return s
    }
  }
  // The last duel is done with.
  function close(){if(duel){duel.part();duel=null;withdraw()}}
}
