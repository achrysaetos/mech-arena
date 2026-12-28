// One fight on two computers. No browser: the page and the tests use the same.
//
// Both computers run the whole fight, from the same seed, and send each other nothing but what their pilots do, a beat
// at a time (wire.js). What a hand does now happens `delay` beats later on both. A computer that does not have the
// other's next beat stands still until it comes. So neither ever sees a fight that the other does not.
//
// A message says everything that the other side may still miss, so one that is lost does no harm:
//   i  the fight        b  a number that grows    g  true once this side stands ready for the first tick
//   q  true once this side has left               x  true if it has counted the other out
//   z  true if the fight does not count for it any more
//   n,w  the beats from n on that the other has not confirmed, see wire.js
//   k  how many of the other's beats are here     t  the tick that this side is at
//   l  how far this side is ahead of what it hears, in ticks       s  how many beats the other's come early, at least
//   h  [tick, hash] of its last few checks        c,e  its clock, and the other's clock with how long ago that came
import {TIMESTEP} from '../mech/drive.js'
import {BEAT, join, pack, part, unpack} from './wire.js'

const {max,min,abs,sign,floor}=Math
const DELAY={least:2,first:5,most:15}   // beats from the hand to the fight
const SPARE=[1,3]                       // beats that they should come early. Fewer, and the delay grows. More, and it shrinks
const WINDOW=24,SETTLE=1.2,CALM=4       // beats that `s` looks back, and seconds until the delay may grow and shrink again
const BEATS=900                         // more than anybody can have on the way. Whoever sends more is not playing
const NAP=60                            // beats that a page in the background says at once, because it may only speak once a second
const HEART=.1,ASLEEP=1,REST=30         // seconds between messages while nothing happens, and once the result stands, and after which this side falls silent then
const PULL=.01,PULLED=.08,EVEN=2        // how a computer that is ahead waits for the other: share of its speed for each tick, at most, and ticks that are fine
export const CHECK=120                  // ticks from one comparison of the two fights to the next
const SHOWN=3                           // how many of them a message holds
const STILL=Object.freeze([{},{}])

const f64=new Float64Array(1),u32=new Uint32Array(f64.buffer)
// The state of a fight as one number.
export function hash({battle,phase,round}){
  let h=0x811c9dc5
  const add=x=>{f64[0]=x;h=Math.imul(h^u32[0],16777619);h=Math.imul(h^u32[1],16777619)}
  add(battle.seed);add(battle.count);add(round);add(phase.length)
  for(const f of battle.fighters){
    const {pos,vel,yaw,altitude}=f.drive
    ;[pos.x,pos.z,vel.x,vel.z,yaw,altitude,f.heat].forEach(add)
    for(const name in f.zones)add(f.zones[name].hp)
    for(const id in f.works)add(f.works[id].wear)
  }
  for(const {at} of battle.shots){add(at.x);add(at.y);add(at.z)}
  return h>>>0
}
const count=n=>Number.isSafeInteger(n)&&n>=0

export class Lockstep{
  // `send` takes a message. `now` is a clock in milliseconds.
  constructor({id,match,send,now=()=>performance.now()}){
    Object.assign(this,{id,match,send,now,seat:match.player,mine:[],theirs:[],known:0,delay:DELAY.first,changed:0,clock:0,sent:-1,number:0,heard:-1,quiet:0,
      ahead:0,behind:0,early:[],checks:new Map(),claims:new Map(),split:null,here:false,there:false,away:false,left:false,gone:false,struck:false,counted:false,void:false,voided:false,rest:0,echo:null,trip:null,order:undefined})
    while(this.mine.length<this.delay)this.mine.push(pack({}))
    match.carry=order=>{this.order=order}
  }
  get tick(){return this.match.battle.tick}
  get beat(){return floor(this.tick/BEAT)}
  // The result stands. What comes after it is for the eye only, and each computer plays it alone.
  get over(){return this.match.phase==='over'}
  get met(){return this.here&&this.there}
  get ready(){return this.over||this.met&&(this.tick%BEAT>0||this.theirs.length>this.beat)}
  // The other side has left, and all that it still did has happened here.
  get deserted(){return this.gone&&!this.ready}
  // How fast this computer should go so that both stay together.
  get pace(){
    const gap=(this.ahead-this.behind)/2,off=sign(gap)*max(0,abs(gap)-EVEN)
    return this.over?1:1-max(-PULLED,min(PULLED,off*PULL))
  }
  // Seconds from the hand to the fight.
  get lag(){return this.delay*BEAT*TIMESTEP}

  // This side has built everything and seen the entrance. The first tick comes when both have.
  enter(){this.here=true;this.tell()}
  // The page goes to the background, or comes back. Its hands rest there, so it can say far ahead what they do.
  sleep(on){this.away=on}
  // Time goes by, whether the fight goes on or not.
  wait(dt){
    this.clock+=dt;this.quiet+=dt;this.rest=this.over?this.rest+dt:0
    if(this.rest<REST&&this.clock-this.sent>=(this.over?ASLEEP:HEART))this.tell()
  }
  // The inputs of the next tick for Match.step(). `input` is what the hands do now.
  next(input){
    if(this.over)return STILL
    const {tick,beat,match,seat}=this,{fighters}=match.battle,[me,foe]=[fighters[seat],fighters[1-seat]],jobs=who=>match.crew?.corners[who].jobs
    const first=tick%BEAT===0
    if(first){
      this.early.push(this.theirs.length-1-beat)
      if(this.early.length>WINDOW)this.early.shift()
      if(tick%CHECK===0)this.check(tick)
      const far=beat+(this.away?NAP:this.delay)
      if(this.mine.length<=far){
        const bytes=pack(this.away?{}:input??{},foe,this.order,jobs(seat))
        this.order=undefined
        while(this.mine.length<=far)this.mine.push(bytes)
        this.tell()
      }
    }
    const both=[]
    both[seat]=unpack(this.mine[beat],me,foe,jobs(seat));both[1-seat]=unpack(this.theirs[beat],foe,me,jobs(1-seat))
    if(match.phase==='break'&&first)both.forEach(({order},who)=>order!==undefined&&match.order(who,order))
    return both
  }
  // A tick was due, but the other's beat is not here.
  miss(){if(!this.met)return;this.early.push(-1);if(this.early.length>WINDOW)this.early.shift()}
  tell(){
    const from=min(this.known,this.mine.length)
    this.sent=this.clock
    this.send({i:this.id,b:++this.number,g:this.here,q:this.left,x:this.struck,z:this.void,n:from,w:join(this.mine.slice(from)),k:this.theirs.length,t:this.tick,l:Math.round(this.ahead*10)/10,s:min(9,...this.early),
      h:[...this.checks].slice(-SHOWN),c:Math.round(this.now()),e:this.echo&&[this.echo.c,Math.round(this.now()-this.echo.at)]})
  }
  // The person leaves, or the fight is over and done with. The other side can still finish what it has. `struck` says
  // that the other one has been counted out, for not answering, and `empty` that the fight does not count here.
  leave(struck=false,empty=false){this.left=true;this.struck=struck;this.void=empty;this.tell()}
  hear(m){
    if(m?.i!==this.id||!count(m.b)||m.b<=this.heard||!count(m.n)||!count(m.k)||!count(m.t)||typeof m.w!=='string')return
    this.heard=m.b;this.quiet=0
    this.known=max(this.known,min(m.k,this.mine.length))
    part(m.w).forEach((bytes,i)=>{if(m.n+i===this.theirs.length&&this.theirs.length<this.beat+BEATS)this.theirs.push(bytes)})
    // The time on the way makes both think that they are ahead, so it cancels out.
    this.ahead+=(max(-60,min(60,this.tick-m.t))-this.ahead)*.1
    if(Number.isFinite(m.l))this.behind=max(-60,min(60,m.l))
    if(Number.isFinite(m.s))this.adjust(m.s)
    if(m.g===true)this.there=true
    if(m.q===true)this.gone=true
    if(m.x===true)this.counted=true
    if(m.z===true)this.voided=true
    if(Number.isFinite(m.c))this.echo={c:m.c,at:this.now()}
    if(Array.isArray(m.e)&&m.e.every(Number.isFinite)){const trip=this.now()-m.e[0]-m.e[1];if(trip>=0&&trip<1e4)this.trip=this.trip===null?trip:this.trip+(trip-this.trip)*.1}
    if(Array.isArray(m.h))for(const c of m.h.slice(0,SHOWN))if(Array.isArray(c)&&count(c[0])&&c[0]<this.tick+20*CHECK){this.claims.set(c[0],c[1]);this.compare(c[0])}
  }
  adjust(early){
    if(this.away)return
    const since=this.clock-this.changed
    const step=early<SPARE[0]&&since>SETTLE?early<0?2:1:early>=SPARE[1]&&since>CALM?-1:0,next=max(DELAY.least,min(DELAY.most,this.delay+step))
    if(step)this.changed=this.clock
    this.delay=next
  }
  check(tick){
    this.checks.set(tick,hash(this.match));this.compare(tick)
    for(const all of [this.checks,this.claims])for(const old of all.keys())if(old<tick-20*CHECK)all.delete(old)
  }
  compare(tick){
    if(this.split===null&&this.checks.has(tick)&&this.claims.has(tick)&&this.checks.get(tick)!==this.claims.get(tick))this.split=tick
  }
}
