// One duel against another person, from the moment that both agreed on it until one of them goes. It decides when the
// other one counts as gone, and says what the player should know. No browser.
import {Lockstep} from './lockstep.js'

const PATIENCE=20      // seconds without a word after which somebody is gone
const BUILDING=90      // the same while they still build the arena
const ABSENT=10        // seconds that somebody may be missing from the room, which happens for a moment with every new connection
const AWARE=.7         // seconds that the fight may stand still before the player is told why
const CURTAIN=1.5      // seconds that the other one waits before the entrance here ends

const {ceil,max}=Math,count=Number.isSafeInteger
// How it can end without a winner on this computer, and what the garage says about it.
const NEWS={
  off:n=>`${n} is not ready after all.`,
  left:n=>`${n} has left.`,
  gone:n=>`${n} did not come to the arena.`,
  late:n=>`You were away for too long, so ${n} won.`,
  lost:()=>'Your connection was gone for too long. The fight does not count.',
  split:()=>'The two computers did not agree on the fight any more. It does not count.'
}

export class Duel{
  // `token` is what the other one said when both agreed. `line` leads to the other computer:
  //   read()  all that the other one says now, or undefined while it isn't in the room
  //   say(m)  what this one says about the duel        connected()  whether this computer is in the room
  //   moved() how often this computer has changed its network, where the line knows it
  constructor({id,seat,entries,seed,peer,token,name,line,now}){
    Object.assign(this,{id,seat,entries,seed,peer,token,name,line,now,link:null,match:null,seen:false,at:NaN,lapse:null,moved:line.moved?.(),cut:0,missing:0,stall:0,waited:0,end:null,walkover:false,settled:false,over:false})
    line.say({i:id})
  }
  // Both computers play this fight.
  carry(match){
    this.match=match;match.online=this
    this.link=new Lockstep({id:this.id,match,send:m=>this.line.say(m),...this.now&&{now:this.now}})
  }
  enter(){this.link.enter();this.stall=0}
  // Whether the fight goes on, and with it the need to keep up with the other computer.
  get live(){return !this.over&&!this.end&&this.match?.phase!=='over'}
  get begun(){return !!this.link&&this.link.tick>0}
  // The other one has stood in the arena for a while, and this side still watches the entrance.
  get awaited(){return this.waited>CURTAIN}
  get news(){return this.end&&!this.walkover?NEWS[this.end](this.name):''}
  // Milliseconds from the hand to the fight.
  get delay(){return Math.round(this.link.lag*1000)}

  // Time goes by, whether the fight goes on or not.
  wait(dt){
    if(this.over)return
    const {link,line}=this,at=(this.now??Date.now)(),they=line.read(),said=they?.duel,same=said?.i===this.id,moved=line.moved?.()
    this.cut=line.connected()?0:this.cut+dt;this.missing=they||this.cut?0:this.missing+dt;this.stall+=dt
    // The silence may be the fault of this side: its computer slept, had no connection or went over to another network.
    // The last word it had heard by then.
    if(at-this.at>ABSENT*1000||this.cut||moved!==this.moved)this.lapse=link?.heard
    this.at=at;this.moved=moved
    if(same){this.seen=true;link?.hear(said)}
    if(link?.there&&!link.here)this.waited+=dt
    link?.wait(dt)
    if(this.end||link?.over)return
    // Only a side that was away can have been counted out. Otherwise the other one just says so, and has left.
    this.end=link?.counted?this.begun&&(this.lapse!==null||this.stall>ABSENT)?'late':'left':link&&link.split!==null?'split'
      :this.cut>PATIENCE?'lost'
      // The other one took it back before it saw that both agreed.
      :!this.seen&&they?.game&&they.want?.n!==this.token?'off'
      :link?.deserted||same&&said.q===true&&!count(said.b)||this.seen&&said&&!same?'left'
      :this.grace<=0?'gone':null
    const alone=(this.end==='left'||this.end==='gone')&&this.begun
    // Nothing has come since then, so the other one may well have won in the meantime.
    if(alone&&this.lapse===link.heard)this.end='lost'
    // Whether there is a winner although one of the two is not there any more.
    else this.walkover=alone
    // Said at once, for the one who comes back while the winner still looks at the result.
    if(this.end==='gone')link?.leave(true)
  }
  // Seconds until the other one counts as gone.
  get grace(){
    const {link}=this
    // Somebody may also go on talking without a word on what their mech does. That takes a little longer than silence.
    return Math.min(ABSENT-this.missing,this.begun&&!this.cut?PATIENCE+5-this.stall:Infinity,link&&!this.cut?(link.there?PATIENCE:BUILDING)-link.quiet:Infinity)
  }
  // The inputs of the next tick, or null if it has to wait. `hands` is asked only when a tick follows.
  next(hands){
    if(!this.live){hands();return [{},{}]}
    if(!this.link.ready){this.link.miss();return null}
    this.stall=0
    return this.link.next(hands())
  }
  // Why the fight stands still.
  get notice(){
    if(!this.live||!this.link.here)return ''
    if(this.cut>1)return 'Your connection is gone. Trying to get it back'
    if(!this.link.there)return `Waiting for ${this.name}`
    if(this.stall<AWARE)return ''
    return this.link.quiet>3?`No word from ${this.name}. You win in ${ceil(max(0,this.grace))}`:`Waiting for ${this.name}`
  }
  // This side is done with it: the person goes, or the next one begins.
  part(){
    if(this.over)return
    this.over=true
    this.link?this.link.leave(this.end==='gone'):this.line.say({i:this.id,q:true})
  }
}
