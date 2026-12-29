// Two computers and the network between them, without a browser: whether both see the same fight, and how late, how two people
// find each other, and what happens when one of them goes.
//   node tools/online-test.mjs [name ...]: every case in a thread of its own, or only these
import assert from 'node:assert/strict'
import {Worker, isMainThread, workerData} from 'node:worker_threads'
import {createContext, runInContext} from 'node:vm'
import {garageBook, stock} from '../src/garage/save.js'
import {Duel} from '../src/online/duel.js'
import {lobby} from '../src/online/lobby.js'
import {relay} from '../src/online/relay.js'
import {door} from '../src/online/door.js'
import {bundle} from './bundle.mjs'
import {cloud} from './cloud.mjs'
import {Match} from '../src/arena/match.js'
import {Autopilot} from '../src/arena/autopilot.js'
import {READY} from '../src/arena/crew.js'
import {RIVALS} from '../src/arena/rivals.js'
import {TIMESTEP, ticker} from '../src/mech/drive.js'
import {Lockstep, hash} from '../src/online/lockstep.js'
import {SIZE, join, pack, part, unpack} from '../src/online/wire.js'
import {loadMech, mechIds} from './mechs.mjs'

const mechs=await Promise.all(mechIds().map(loadMech)),known={mechs,guns:stock(mechs),rivals:RIVALS}
let seed=1
const random=()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
const seat=r=>({mech:mechs.find(m=>m.id===r.mech),name:r.name,pilot:'player',loadout:r.loadout,call:r.call})

// A computer pilot at the controls of one side. It knows the fight only from its own computer.
class Person{
  constructor(match){Object.assign(this,{match,pilot:new Autopilot(match,match.player,{seed:match.player+3,skill:.8}),round:1})}
  input(){
    const {match,pilot}=this,{phase,player}=match
    if(phase==='break'){
      if(this.round!==match.round){this.round=match.round;pilot.regroup()}
      const c=match.crew.corners[player]
      if(match.battle.tick%40===0&&!c.ready){if(c.phase==='picks'&&c.jobs.length)match.tell(c.jobs.at(-1).id);else if(c.job)match.tell(READY)}
      return {}
    }
    if(phase!=='fight'&&phase!=='overtime'||!pilot.f.alive)return {}
    const {forward=0,side=0,...rest}=pilot.step()
    return rest.aim?{...rest,target:null,hand:{forward,side,yaw:pilot.f.drive.yaw}}:{}
  }
}
// `net`: {late, spread, lost, cut:[from,to], away:[from,to]} in seconds. The second one is `away` in another tab, where a page speaks once a second. The room hands on the newest state thirty times a second.
function play({a,b,seed:s,net,most=400,until=()=>false,rate=[60,47]}){
  let clock=0
  const entries=[seat(RIVALS[a]),seat(RIVALS[b])],way=[[],[]],due=[0,0],waiting=[null,null]
  const sides=[0,1].map(player=>{
    const match=new Match({entries,seed:s,seat:player}),link=new Lockstep({id:'x',match,send:m=>waiting[player]=JSON.stringify(m),now:()=>clock*1000+player*5e5})
    link.enter()
    return {match,link,person:new Person(match),ticks:ticker(),next:player*.004,last:0,held:0,run:0,longest:0,frame:1/rate[player],lags:[]}
  })
  while(clock<most&&!sides.every(({link,match})=>link.over&&match.clock>1)&&!until(sides,clock)){
    const who=sides[0].next<=sides[1].next?0:1,me=sides[who]
    clock=me.next
    const gap=Math.min(.1,clock-me.last),away=who===1&&net.away&&clock>=net.away[0]&&clock<net.away[1]
    me.link.sleep(away)
    me.last=clock;me.next+=me.frame*(.8+.4*random())+(random()<.002?.15:0)
    for(const from of [0,1])if(waiting[from]&&clock>=due[from]){
      due[from]=clock+(sides[from].link.away?1:1/30)
      const cut=net.cut&&clock>=net.cut[0]&&clock<net.cut[1]
      if(!cut&&random()>=(net.lost??0))way[from].push({at:clock+net.late+random()*(net.spread??0),text:waiting[from]})
      waiting[from]=null
    }
    for(const m of way[1-who].filter(m=>m.at<=clock))me.link.hear(JSON.parse(m.text))
    way[1-who]=way[1-who].filter(m=>m.at>clock)
    me.link.wait(gap)
    let held=false
    for(let n=me.ticks(gap*me.link.pace);n>0;n--){
      if(!me.link.ready){me.link.miss();held=true;break}
      me.match.step(me.link.next(me.link.over||away?{}:me.person.input()))
    }
    if(held){me.run+=gap;if(me.match.battle.tick>360){me.held+=gap;me.longest=Math.max(me.longest,me.run)}}else me.run=0
    me.lags.push(me.link.lag)
  }
  return {sides,clock}
}
const report=(name,{sides,clock})=>console.log(name.padEnd(34),`${clock.toFixed(0)} s, round ${sides[0].match.round}, ${sides[0].match.phase},`,sides.map(({link,held,longest,lags,match})=>
  `delay ${Math.round(lags.toSorted((x,y)=>x-y)[lags.length>>1]*1000)} ms, there and back ${Math.round(link.trip)} ms, stood still ${(held/clock*100).toFixed(1)}% (longest ${longest.toFixed(2)} s), tick ${match.battle.tick}`).join(' | '))
const same=({sides:[p,q]})=>{
  assert.equal(p.link.split,null,'the fights split at tick '+p.link.split);assert.equal(q.link.split,null)
  assert.equal(p.match.winner,q.match.winner);assert.equal(p.match.round,q.match.round)
  assert.deepEqual(p.match.tally,q.match.tally)
}

const good={late:.05,spread:.02},poor={late:.11,spread:.09,lost:.06}

// Two duels with the line between them. `speak` is what each side shows, and arrives after `late` seconds. With `held` the one
// side hears nothing and is not heard, and `out` says whether its own computer knows.
function table({late=.05}={}){
  const shown=[{game:{}},{game:{}}],heard=[null,null],way=[];let clock=0
  const t={shown,heard,gone:[false,false],on:[true,true],cut:false,twist:m=>m,get clock(){return clock}}
  const entries=[seat(RIVALS[0]),seat(RIVALS[1])]
  t.sides=[0,1].map(me=>new Duel({id:'d',seat:me,entries,seed:3,peer:'p'+(1-me),token:7,name:'Sam',now:()=>clock*1000,line:{
    read:()=>t.gone[1-me]||!t.on[me]?undefined:heard[me]??{},connected:()=>t.on[me],
    say(m){shown[me]={...shown[me],duel:me?t.twist(m):m};way.push({to:1-me,at:clock+late,text:JSON.stringify(shown[me])})}}}))
  t.arena=who=>{const d=t.sides[who];d.carry(new Match({entries,seed:3,seat:who}));d.enter()}
  // Every side runs like the page, 60 times a second.
  t.run=(seconds,busy=[true,true])=>{
    for(const end=clock+seconds;clock<end;){
      clock+=1/60
      for(const m of way.splice(0)){if(m.at>clock)way.push(m);else if(!t.cut&&t.on[0]&&t.on[1])heard[m.to]=JSON.parse(m.text)}
      t.sides.forEach((d,i)=>{
        if(!busy[i])return
        d.wait(1/60)
        if(d.link?.here)for(let n=2;n>0;n--){const input=d.next(()=>({}));if(!input)break;d.match.step(input)}
      })
    }
    return t
  }
  return t
}
// A room for the lobby. Every person in it has a page, and hears the others `late` milliseconds after they spoke.
function hotel(late=20){
  const pages=[]
  return {pages,enter(peer,name,by=name,deaf=0){
    const page={peer,by,presence:{},calls:[],seen:new Map(),on:true,heard:null,duels:[]},wrap=(p,me)=>({peer:p.peer,by:p.by,isMe:p.by===by,sameTab:me,kind:'viewer',presence:me?page.presence:page.seen.get(p.peer)??{}})
    const tell=()=>page.heard?.()
    const room={presence:async patch=>{
      page.presence={...page.presence,...patch};for(const k in page.presence)if(page.presence[k]===null)delete page.presence[k]
      assert.ok(JSON.stringify(page.presence).length<4096)
      const text=JSON.stringify(page.presence);for(const p of pages)if(p!==page)setTimeout(()=>{p.seen.set(peer,JSON.parse(text));p.tell()},late)
    },peers:()=>pages.map(p=>wrap(p,p===page)),connected:()=>page.on,onPeers:(f,lost)=>{page.heard=f;page.lost=lost}}
    pages.push(page);page.tell=tell
    for(const p of pages)if(p!==page)page.seen.set(p.peer,p.presence)
    page.lobby=lobby({use:async n=>n==='room'?room:{profiles:async ids=>{if(deaf-->0)throw Error('no');return Object.fromEntries(ids.map(i=>[i,{name:i}]))}},known,changed(){},begin:d=>page.duels.push(d)})
    return page
  },leave(page){pages.splice(pages.indexOf(page),1);for(const p of pages)p.tell()}}
}
const pause=ms=>new Promise(ok=>setTimeout(ok,ms)),home=garageBook(null,known).state.fits
const fit=(mech,more)=>({mech,...home[mech],...more})

const CASES={
  bytes(){
  // The bytes: what comes out is what went in, for the pilot who gave it and wherever the mechs have gone since.
  const m=new Match({entries:[seat(RIVALS[0]),seat(RIVALS[1])],seed:4}),[me,foe]=m.battle.fighters
  const input={hand:{forward:1,side:-.5,yaw:-2},aim:[foe.drive.pos.x+1,6,foe.drive.pos.z-2],target:foe.id,primary:true,hip:true,boost:true}
  const bytes=part(join([pack(input,foe,'b',[{id:'a'},{id:'b'}])]))[0]
  assert.equal(bytes.length,SIZE)
  foe.drive.pos.x+=5
  const got=unpack(bytes,me,foe,[{id:'a'},{id:'b'}])
  assert.ok(Math.abs(got.aim[0]-foe.drive.pos.x-1)<.01,'the aim goes with the enemy');assert.ok(Math.abs(got.aim[1]-6)<.01)
  assert.equal(got.target,foe.id);assert.equal(got.order,'b')
  assert.deepEqual(['primary','secondary','hip','boost','jump'].map(k=>got[k]),[true,false,true,true,false])
  assert.equal(unpack(pack({},foe,READY),me,foe).order,READY)
  // Whatever arrives, the fight goes on.
  for(let i=0;i<3000;i++){
    const wild=Uint8Array.from({length:SIZE},()=>random()*256),{aim,forward,side,steer}=unpack(wild,me,foe,[])
    if(aim)assert.ok([...aim,forward,side,steer].every(Number.isFinite))
    m.step([unpack(wild,me,foe,[]),{}])
  }
  assert.deepEqual(part('!!'),[]);assert.deepEqual(part('AAAA'),[])
  },
  good(){const g=play({a:0,b:1,seed:5,net:good});report('A good line',g);same(g);assert.equal(g.sides[0].match.phase,'over')},
  poor(){const g=play({a:2,b:3,seed:6,net:poor});report('A poor line',g);same(g);assert.equal(g.sides[0].match.phase,'over')},
  away(){
    const g=play({a:0,b:1,seed:5,net:{...good,away:[8,20]},until:(sides,clock)=>clock>34})
    report('One looks at another tab',g);for(const {link} of g.sides)assert.equal(link.split,null)
    assert.ok(g.sides[0].held<1.1,'the other one had to wait '+g.sides[0].held);assert.ok(g.sides[1].link.lag<.3)
  },
  cut(){
    // Nothing gets through for four seconds. The fight waits, and goes on where it was.
    const g=play({a:4,b:0,seed:7,net:{...good,cut:[12,16]},most:40});report('Cut off for 4 s',g);same({sides:g.sides.map(s=>({...s,match:{...s.match,tally:null,winner:null,round:0}}))})
    for(const {longest} of g.sides)assert.ok(longest>3.4&&longest<4.6,'both stand still while the line is cut, and no longer: '+longest)
    assert.ok(g.sides.every(({match})=>match.battle.tick>30*120))
  },
  leave(){
    // Somebody leaves. The other one still sees everything up to then, and is told.
    let left=false
    const g=play({a:1,b:3,seed:8,net:good,most:30,until:([p,q],t)=>{if(t>10&&!left){left=true;p.link.leave();p.next=Infinity}return q.link.deserted}})
    assert.ok(g.sides[1].link.deserted);assert.ok(g.clock<11,'it takes no longer than the messages do: '+g.clock)
    report('One leaves',g)
  },
  split(){
    // Two fights that are not the same are noticed.
    let bent=false
    const g=play({a:0,b:3,seed:9,net:good,most:20,until:([p,q],t)=>{if(t>6&&!bent){bent=true;p.match.battle.fighters[0].drive.pos.x+=1e-9}return p.link.split!==null&&q.link.split!==null}})
    assert.ok(bent&&g.sides.every(({link})=>link.split!==null));assert.ok(g.clock<8.5,'within two seconds: '+g.clock)
  },
  nonsense(){
    // Nonsense from the other side does no harm.
    const match=new Match({entries:[seat(RIVALS[0]),seat(RIVALS[1])],seed:4,seat:0}),link=new Lockstep({id:'x',match,send(){},now:()=>0})
    for(const m of [null,1,'x',{},{i:'x'},{i:'x',b:1,n:-1,k:0,t:0,w:''},{i:'x',b:1e9,n:0,k:1e9,t:0,w:'?',l:NaN,s:'a',h:[1,[2]],e:[1]},{i:'y',b:2,n:0,k:0,t:0,w:join([pack({})])}])link.hear(m)
    assert.equal(link.theirs.length,0);assert.equal(link.known,link.mine.length)
    // Nor can it fill the memory of this one.
    for(let b=1;b<200;b++)link.hear({i:'x',b:1e9+b,n:0,k:0,t:0,w:'',h:Array.from({length:300},(_,i)=>[(b*300+i)*120,1])});assert.ok(link.claims.size<30,'kept '+link.claims.size)
  },
  // The fight must not lean on the sine of one browser. The code of the page runs in an engine whose functions are all a hair off.
  async engine(){
    const text=await bundle({stdin:{resolveDir:process.cwd(),contents:`
      import {mechs} from 'mechs';import {Match} from './src/arena/match.js';import {RIVALS} from './src/arena/rivals.js';import {hash} from './src/online/lockstep.js'
      globalThis.fight=()=>{const m=new Match({seed:9,entries:[0,4].map(i=>({mech:mechs.find(m=>m.id===RIVALS[i].mech),pilot:{...RIVALS[i]},loadout:RIVALS[i].loadout,call:RIVALS[i].call}))}),out=[];for(let i=0;i<4500&&m.phase!=='over';i++){m.step();if(i%300===0)out.push(hash(m))}return out}`}})
    assert.ok(!/[\w)\]]\*\*[\w(-]/.test(text.slice(text.indexOf('\n')).replace(/\/\*[^]*?\*\/|\/\/.*/g,'')),'a power that does not go through src/exact.js')
    const fight=off=>{
      const context=createContext({console,off});runInContext(`for(const f of ['sin','cos','tan','asin','acos','atan','atan2','exp','log','log2','log10','pow','cbrt','hypot','expm1','log1p','sinh','cosh','tanh','asinh','acosh','atanh']){const was=Math[f];Math[f]=(...a)=>was(...a)*(1+off)}`,context)
      runInContext(text,context);return runInContext('fight()',context)
    }
    const plain=fight(0),bent=fight(4e-16)
    assert.ok(new Set(plain).size>10);assert.deepEqual([...bent],[...plain],'the fight depends on the Math of the browser')
  },
  // Both must have come to the arena, and what the player reads while something is missing.
  gate(){
    const t=table();t.arena(0);t.run(3);const [a,b]=t.sides
    assert.equal(a.match.battle.tick,0);assert.equal(a.notice,'Waiting for Sam');t.arena(1);assert.ok(!b.awaited);t.run(1)
    assert.ok(a.match.battle.tick>60&&b.match.battle.tick>60&&!a.notice);assert.ok(a.link.delay<=7,'waiting at the gate makes nothing slower: '+a.link.delay)
    // While one side watches its entrance, it knows that the other waits.
    const u=table();u.arena(0);u.sides[1].carry(new Match({entries:u.sides[1].entries,seed:3,seat:1}));u.run(1);assert.ok(!u.sides[1].awaited);u.run(2);assert.ok(u.sides[1].awaited)
  },
  goodbye(){
    // One goes in the middle of a fight: the other one wins it, by a mech that is counted out, in every phase.
    for(const [phase,after] of [['ready',1.5],['fight',5],['break',0]]){
      const t=table();t.arena(0);t.arena(1);t.run(1)
      if(phase==='break')for(const {match} of t.sides){match.rules={...match.rules,rounds:{duel:[5,60,Infinity]}};match.lengths=[5,60,Infinity]}
      if(after)t.run(after);else while(t.sides[0].match.phase!=='break')t.run(.2)
      const [a,b]=t.sides;assert.equal(a.match.phase,phase);b.part();t.run(.5,[true,false]);assert.equal(a.end,'left');assert.ok(a.walkover&&!a.news&&!a.live)
      a.match.forfeit(1);for(let i=0;i<4&&a.match.phase!=='over';i++)a.match.step(a.next(()=>({})))
      assert.equal(a.match.phase,'over');assert.equal(a.match.winner,0);assert.ok(!a.match.battle.fighters[1].alive&&a.match.battle.fighters[0].alive)
    }
    // Before the first tick there is nothing to win.
    const t=table();t.arena(0);t.run(1);t.sides[1].part();t.run(1,[true,false]);assert.equal(t.sides[0].news,'Sam has left.');assert.ok(!t.sides[0].walkover)
  },
  silence(){
    // The other computer says nothing any more. That takes twenty seconds, and the player can count them.
    let t=table();t.arena(0);t.arena(1);t.run(4);t.run(5,[true,false]);const [a,b]=t.sides
    assert.match(a.notice,/^No word from Sam. You win in 1\d$/);assert.ok(!a.end);t.run(16.5,[true,false]);assert.equal(a.end,'gone');assert.ok(a.walkover)
    // It comes back too late, and learns it, while the winner still looks at the result.
    t.run(1);assert.equal(b.end,'late');assert.match(b.news,/away for too long, so Sam won/)
    // Gone from the room for good takes ten, and a moment does not count.
    t=table();t.arena(0);t.arena(1);t.run(4);t.gone[1]=true;t.run(6);assert.ok(!t.sides[0].end);t.gone[1]=false;t.run(3);assert.ok(!t.sides[0].end&&!t.sides[0].notice);t.gone[1]=true;t.run(10.5);assert.equal(t.sides[0].end,'gone')
    // Whoever was away and finds the winner gone, or in another duel, has not won.
    for(const [busy,then] of [[[true,false],t=>t.gone[0]=true],[[true,false],t=>t.shown[0].duel={i:'e'}],[[true,true],t=>t.gone[0]=true]]){
      t=table();t.arena(0);t.arena(1);t.run(4);if(busy[1])t.on[1]=false
      t.run(21,busy);if(busy[1])t.gone[1]=true;t.run(1,busy);assert.equal(t.sides[0].end,'gone');assert.ok(t.sides[0].walkover)
      then(t);t.heard[1]=t.gone[0]?t.heard[1]:{...t.shown[0]};t.on[1]=true;t.run(12,[false,true]);assert.ok(t.sides[1].end&&!t.sides[1].walkover,t.sides[1].end)
    }
    // Whoever comes to the arena after the other one gave up has not lost anything.
    t=table();t.arena(0);t.run(92,[true,false]);assert.equal(t.sides[0].end,'gone');assert.ok(!t.sides[0].walkover);t.arena(1);t.run(1);assert.equal(t.sides[1].news,'Sam has left.')
    // This computer is the one without a line: nobody wins here.
    t=table();t.arena(0);t.arena(1);t.run(4);t.on[0]=false;t.run(5);assert.match(t.sides[0].notice,/^Your connection is gone/);t.run(16);assert.equal(t.sides[0].end,'lost');assert.match(t.sides[0].news,/does not count/);assert.ok(!t.sides[0].walkover)
    // It is back in time.
    t=table();t.arena(0);t.arena(1);t.run(4);t.on[0]=false;t.run(5);t.on[0]=true;const at=t.sides[0].match.battle.tick;t.run(3);assert.ok(t.sides.every(d=>!d.end&&d.match.battle.tick>at+200))
    // A break of a moment is no fault: whoever hears nothing after it still wins.
    t=table();t.arena(0);t.arena(1);t.run(4);t.on[0]=t.on[1]=false;t.run(.3);t.on[0]=true;t.gone[1]=true;t.run(12);assert.deepEqual([t.sides[0].end,t.sides[0].walkover],['gone',true])
    // Both were away. The one who comes back later finds that the other one has given up, and has not won by that.
    t=table();t.arena(0);t.arena(1);t.run(4);t.on[1]=false;t.run(8);t.on[0]=false;t.run(21,[true,false]);assert.equal(t.sides[0].end,'lost');t.sides[0].part();t.on[0]=true;t.run(20,[false,false]);t.on[1]=true;t.heard[1]=JSON.parse(JSON.stringify(t.shown[0]));t.run(1,[false,true]);assert.deepEqual([t.sides[1].end,t.sides[1].walkover],['lost',false])
    // Whoever leaves on purpose loses, also against somebody who was away before.
    t=table();t.arena(0);t.arena(1);t.run(4);t.on[1]=false;t.run(9);t.on[1]=true;t.run(2);t.sides[0].part();t.run(2,[false,true]);assert.deepEqual([t.sides[1].end,t.sides[1].walkover],['left',true])
    // Two fights that are not the same end without a winner.
    t=table();t.arena(0);t.arena(1);t.run(4);t.sides[0].match.battle.fighters[1].drive.pos.x+=1e-9;t.run(3);for(const d of t.sides)assert.equal(d.end,'split')
  },
  // The other page does not play by the rules.
  cheat(){
    // It says that this side was away, which it never was.
    let t=table();t.arena(0);t.arena(1);t.run(4);t.twist=m=>({...m,x:true,q:true});t.run(1);assert.equal(t.sides[0].end,'left');assert.ok(t.sides[0].walkover)
    // It goes on talking, but no longer says what its mech does.
    t=table();t.arena(0);t.arena(1);t.run(4);const stop=t.sides[1].link.mine.length;t.twist=m=>({...m,n:stop,w:''});t.run(22);assert.ok(!t.sides[0].end);t.run(5);assert.equal(t.sides[0].end,'gone');assert.ok(t.sides[0].walkover)
  },
  // Without Claude: somebody makes a link, and whoever opens it is in the same room.
  async link(){
    const keeper=map=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}),c=cloud({naps:true}),shelf=new Map(),storage=keeper(shelf),used=[]
    const meet=o=>{used.push(o);const r=relay({...o,Socket:c.Socket});return Object.assign(r,{line:c.lines.at(-1)})}
    const open=(href,more)=>{const w=door({claude:null,storage,session:keeper(new Map()),place:new URL(href),meet,...more}),duels=[],page={w,duels,changes:0};return Object.assign(page,{lobby:lobby({use:w.use,known,changed(){page.changes++},begin:d=>duels.push(d)})})}
    const a=open('https://example.com/game/?x=1');assert.ok(!a.w.open&&!a.w.invited&&!a.w.link&&!a.w.name);await pause(50);assert.equal(a.lobby.state,'connecting');assert.equal(c.lines.length,0,'nobody is told of this page before it wants that')
    a.w.enter('  Cal\u202e   Tang ');assert.match(a.w.link,/^https:\/\/example\.com\/game\/#room=[a-z2-9]{16}$/);assert.equal(shelf.get('mech-bot.name'),'Cal Tang')
    await pause(100);assert.equal(a.lobby.state,'on');assert.deepEqual(a.lobby.people,[]);assert.deepEqual([...c.rooms.keys()],[a.w.link.slice(-16)]);assert.match(used[0].server,/^wss:\/\/[^/]+$/)
    const house=c.rooms.get(a.w.link.slice(-16)),b=open(a.w.link);assert.ok(b.w.invited&&!b.w.open);assert.equal(b.w.name,'Cal Tang','the browser remembers the name');assert.ok(!b.w.back,'goes to a stranger without a word');b.w.enter('Sam');await pause(400)
    assert.deepEqual(a.lobby.people.map(p=>p.name),['Sam']);assert.deepEqual(b.lobby.people.map(p=>p.name),['Cal Tang'])
    // Somebody who says something new all the time does not keep this page, or the room, from anything else.
    const before=a.changes,sent=house.count;for(let i=0;i<=400;i++){b.lobby.show({busy:i%2===1});if(i%4===0)await pause(1)}
    assert.ok(a.changes>before&&a.changes-before<30,(a.changes-before)+' changes');await pause(200);assert.ok(!a.lobby.people[0].busy);assert.ok(house.count-sent<30,(house.count-sent)+' messages')
    const [p,q]=[a,b].map(o=>o.lobby.people[0].peer);a.lobby.ask(p,fit('kestrel'));await pause(300);assert.ok(b.lobby.people[0].waits);b.lobby.ask(q,fit('stiletto'));await pause(300)
    const [x,y]=[a.duels[0],b.duels[0]];assert.ok(x&&y);assert.deepEqual([x.id,x.seed,x.seat],[y.id,y.seed,1-y.seat]);assert.equal(x.line.connected(),true)
    // Nothing goes on, and nobody pays for it: the line answers pings by itself.
    await pause(500);const quiet=house.count;await pause(2600);assert.equal(house.count,quiet);assert.equal(c.lines.length,2)
    // The line of this side dies without a word. It notices, comes back as the same person, and the other one has seen nothing.
    const [mine,theirs]=c.lines;mine.end.line.dead=true;await pause(6600);assert.equal(x.line.connected(),true);assert.ok(c.lines.length===3&&c.lines[1]===theirs)
    assert.deepEqual(a.lobby.people.map(o=>o.peer),[p]);assert.deepEqual(b.lobby.people.map(o=>o.peer),[q]);assert.ok(x.line.read()&&y.line.read());assert.equal(house.sockets.size-1,2,'the dead line is still there');assert.equal([...house.sockets].filter(s=>s.readyState===1).length,2)
    // The server is away for a moment. Both know that it is their own line.
    c.net.down=true;for(const l of c.lines)l.end.other.close(1012);await pause(100);assert.deepEqual([x,y].map(d=>d.line.connected()),[false,false]);c.net.down=false;await pause(1600);assert.deepEqual([x,y].map(d=>d.line.connected()),[true,true]);assert.ok(x.line.read()&&y.line.read())
    // It is away for longer. Then nobody knows who is still here, and the page says why.
    c.net.down=true;for(const l of c.lines)l.end.other.close(1012);await pause(9800);assert.deepEqual([a.w.trouble,a.lobby.people.length,b.lobby.people.length],['deaf',0,0]);c.net.down=false;await pause(2300);assert.deepEqual([a.w.trouble,a.lobby.people.length,b.lobby.people.length],[null,1,1])
    // Somebody comes in and goes out all the time. That does not make this page say more than it may.
    const said=house.count;for(let i=0;i<400;i++){new c.Socket('wss://x/room/'+a.w.link.slice(-16)+'?key='+'z'.repeat(24));if(i%4===0)await pause(4)}
    await pause(300);assert.ok(house.count-said<150,(house.count-said)+' messages');assert.ok(x.line.connected()&&y.line.connected());c.lines.at(-1).close();await pause(3700);assert.equal(a.lobby.people.length,1)
    // Whoever closes the page is gone at once. Whoever is cut off for good goes too, although nobody says so.
    const kim=relay({server:'wss://x',code:a.w.link.slice(-16),name:'Kim',Socket:c.Socket}),room=await kim.use('room');room.presence({game:{v:'x'}});await pause(200);assert.equal(a.lobby.people.length,2);kim.close();await pause(3700);assert.equal(a.lobby.people.length,1)
    const lee=relay({server:'wss://x',code:a.w.link.slice(-16),name:'Lee',Socket:c.Socket});(await lee.use('room')).presence({game:{v:'x'}});await pause(200);assert.equal(a.lobby.people.length,2)
    c.lines.at(-1).end.line.dead=true;c.net.down=true;assert.ok(house.alarm>Date.now());const clock=Date.now;await house.ring();await pause(100);assert.equal(a.lobby.people.length,2)
    Date.now=()=>clock()+85000;await pause(2600);Date.now=()=>clock()+95000;await house.ring();Date.now=clock;c.net.down=false;await pause(3700);assert.deepEqual(a.lobby.people.map(o=>o.name),['Sam']);assert.equal(b.lobby.people.length,1);assert.ok(house.alarm);lee.close()
    // Why nobody comes.
    assert.equal(a.w.trouble,null);const off=cloud({down:true}),m=relay({server:'wss://x',code:'x'.repeat(16),name:'',Socket:off.Socket});assert.equal(m.trouble,null);await pause(6500);assert.equal(m.trouble,'deaf');assert.ok(off.lines.length>3&&off.lines.length<8,off.lines.length+' tries');off.net.down=false;await pause(4200);assert.equal(m.trouble,null);m.close()
    // The same tab goes straight back into its room after it was loaded again. A browser that keeps nothing works too.
    const tab=keeper(new Map()),d=open('https://example.com/',{session:tab});d.w.enter('Dan');assert.ok(open(d.w.link,{session:tab}).w.back);assert.ok(!open(d.w.link).w.back)
    const none=door({claude:null,storage:null,session:null,place:new URL('https://example.com'),meet});none.enter('Eve');assert.ok(none.link)
    // A page from a file sends people to the site, and a page of Claude has its own room.
    const f=open('file:///home/me/game.html');f.w.enter('Fay');assert.match(f.w.link,/^https:\/\/mech-arena\.calt26dev\.workers\.dev\/#room=/)
    assert.ok(door({claude:{use:async()=>1}}).open)
  },
  // What the server lets in, and what it does with those who misbehave.
  async server(){
    const c=cloud({late:2}),code='a'.repeat(16),key=n=>n.repeat(24),url=(k,r=code)=>`wss://x/room/${r}?key=${k}`,up={upgrade:'websocket',origin:'https://achrysaetos.github.io'}
    for(const [address,headers,status] of [['wss://x/',{},404],['wss://x/room/abc?key='+key('a'),up,404],[url('short'),up,404],['wss://x/room/'+code,up,404],[url(key('a')),{},426],[url(key('a')),{...up,origin:'https://example.com'},403],[url(key('a')),{upgrade:'websocket'},403],
      [url(key('a')),{...up,origin:'https://achrysaetos.github.io.example.com'},403],[url(key('0')),{...up,origin:'https://x'},101],[url(key('0')),{...up,origin:'http://x'},403],[url(key('0')),up,101]])assert.equal((await c.ask(address,headers)).status,status,address+JSON.stringify(headers))
    c.rooms.clear()
    const come=async(k,r)=>{const s=new c.Socket(url(k,r)),got=[];s.onmessage=e=>got.push(e.data);s.onclose=e=>{s.code=e.code};for(let i=0;i<100&&!got.length;i++)await pause(20);await pause(20);return Object.assign(s,{got,you:got[0]&&JSON.parse(got[0]).you})}
    const a=await come(key('a')),b=await come(key('b')),x=await come(key('a'),'b'.repeat(16));assert.match(a.you,/^[0-9a-f]{12}$/);assert.deepEqual(JSON.parse(b.got[0]).here,[a.you]);assert.deepEqual(JSON.parse(a.got[1]),{in:b.you})
    // Everybody but the one who speaks hears it, with that one's name on it, and nobody in another room does.
    a.send('{"out":"'+b.you+'"}');await pause(120);assert.equal(b.got.at(-1),a.you+'{"out":"'+b.you+'"}');assert.equal(a.got.length,2);assert.equal(x.got.length,1);assert.ok(!b.got.join().includes(key('a')),'nobody learns the key')
    // The same page comes back: it takes its old place, and the others don't think that it has left.
    const again=await come(key('a'));assert.equal(again.you,a.you);assert.equal(a.code,1000);await pause(120);assert.ok(!b.got.some(t=>t[0]==='{'&&JSON.parse(t).out))
    // Too long is not passed on, and too much closes the line.
    const n=b.got.length;again.send('x'.repeat(9000));again.send(new Uint8Array(4));await pause(120);assert.equal(b.got.length,n);assert.equal(again.readyState,1)
    for(let i=0;i<300&&again.readyState===1;i++)again.send('y');await pause(120);assert.equal(again.code,1008);assert.ok(b.got.length-n<=242);assert.deepEqual(JSON.parse(b.got.at(-1)),{out:a.you})
    // Eight people, and no more.
    for(const k of 'cdefghi')assert.ok((await come(key(k))).you,k);const last=await come(key('j'));assert.equal(last.you,undefined);assert.deepEqual(last.got,['{"full":true}'])
    // What still comes in on a line after the room has closed it is out of date.
    const c1=c.lines.find(l=>l.you&&l.readyState===1&&l!==b).end.other;c1.close(1000);c1.take('late');await pause(120);assert.ok(!b.got.some(t=>t.endsWith('late')))
    for(const k of 'cdefghi')await come(key(k))
    const full=relay({server:'wss://x',code,name:'Max',Socket:c.Socket});await assert.rejects(full.use('room'));assert.equal(full.trouble,'full')
  },
  async lobby(){
    const h=hotel(),a=h.enter('a','Cal Tang'),b=h.enter('b','Samantha-Josephine van der Berg'),names=l=>l.lobby.people.map(p=>[p.name,p.short,p.waits])
    await pause(120);assert.deepEqual(names(a),[['Samantha-Josephine…','Samantha-Jose…',false]]);assert.deepEqual(names(b),[['Cal Tang','Cal',false]])
    // Asked, taken back, asked again, and answered.
    a.lobby.ask('b',fit('kestrel'));await pause(60);assert.ok(b.lobby.people[0].waits);assert.equal(a.lobby.waiting.peer,'b');a.lobby.withdraw();await pause(60);assert.ok(!b.lobby.people[0].waits&&!a.lobby.waiting)
    a.lobby.ask('b',fit('kestrel',{loadout:{right:'nonsense',left:7,back:null},call:'__proto__'}));await pause(60);b.lobby.ask('a',fit('stiletto',{call:'rail'}));await pause(60)
    const [x,y]=[a.duels[0],b.duels[0]];assert.ok(x&&y);assert.equal(x.id,y.id);assert.equal(x.seed,y.seed);assert.equal(x.seat,1-y.seat)
    const plain=d=>d.entries.map(({name,...e})=>e);assert.deepEqual(plain(x),plain(y),'both walk out with the same');assert.equal(x.entries[1-x.seat].name,'Samantha-Jose…');assert.equal(x.entries[x.seat].name,undefined)
    assert.equal(x.entries[x.seat].call,'craneBreach');assert.ok(x.entries.every(e=>e.pilot==='player'))
    // Once both know, what they wanted is forgotten, and the same two can meet again only if both ask again.
    await pause(600);assert.ok(!a.presence.want&&!b.presence.want);a.lobby.close();b.lobby.close();a.lobby.ask('b',fit('kestrel'));await pause(700);assert.equal(a.duels.length,1);assert.equal(b.duels.length,1)
    b.lobby.ask('a',fit('stiletto'));await pause(60);assert.equal(b.duels.length,2);assert.notEqual(b.duels[1].id,x.id);a.lobby.close();b.lobby.close();await pause(60)
    // One takes it back while the answer is on its way: that one never hears of a duel, and the other one is told.
    a.lobby.ask('b',fit('kestrel'));await pause(60);a.lobby.withdraw();b.lobby.ask('a',fit('stiletto'));await pause(700)
    assert.equal(a.duels.length,2);assert.equal(b.duels.length,3);assert.match(b.lobby.duel.news,/Cal is not ready after all/);b.lobby.close()
    // A third one is not drawn in, whoever leaves is forgotten, and nobody fights another version of the game.
    const c=h.enter('c','Kim',null);await pause(120);assert.deepEqual(names(c).map(n=>n[1]),['Cal','Samantha-Jose…']);assert.equal(a.lobby.people.find(p=>p.peer==='c').name,'Someone')
    c.lobby.ask('a',fit('longreach'));a.lobby.ask('b',fit('kestrel'));await pause(120);assert.equal(a.duels.length+c.duels.length,2);h.leave(b);await pause(300);assert.equal(a.lobby.waiting?.peer,'b','a moment without somebody is not the end');await pause(3300);assert.equal(a.lobby.waiting,null)
    // The room ends for this page in the middle of a duel. The duel ends with it, without a winner.
    const d=h.enter('d','Dan'),e=h.enter('e','Eve');await pause(100);d.lobby.ask('e',fit('kestrel'));e.lobby.ask('d',fit('kestrel'));await pause(300)
    const [duel]=d.duels;for(const o of [duel,e.duels[0]]){o.carry(new Match({entries:o.entries.map(e=>({...e,mech:mechs.find(m=>m.id===e.id)})),seed:o.seed,seat:o.seat}));o.enter()}await pause(60);duel.wait(0)
    d.lost();assert.equal(d.lobby.state,'off');for(let i=0;i<21*60;i++)duel.wait(1/60);assert.equal(duel.end,'lost');assert.ok(!duel.walkover);h.leave(d);h.leave(e)
    // A name that could not be looked up is asked for again.
    const f=h.enter('f','Fay','fay',1);assert.equal(f.lobby.state,'connecting');await pause(400);assert.equal(f.lobby.people[0].name,'Someone');await pause(5300);assert.equal(f.lobby.people[0].name,'Cal Tang');h.leave(f)
    c.presence.game.v='old';a.seen.set('c',{game:{v:'old',mech:'kestrel'},want:{who:'a',n:5,mech:'kestrel'}});a.tell();a.lobby.ask('c',fit('kestrel'));await pause(60);assert.equal(a.duels.length,2)
    // What others show may be anything.
    for(const odd of [{},{game:1},{game:{v:1}},{game:{v:'x',mech:{}},want:5},{game:{v:a.presence.game.v,mech:'nobody'},want:{who:'a',n:3,mech:'nobody'}},{game:{v:a.presence.game.v},want:{who:'a',n:'1'},duel:[]}]){a.seen.set('c',odd);a.tell();a.lobby.ask('c',fit('kestrel'));await pause(5)}
    assert.equal(a.duels.length,2);assert.deepEqual([a.lobby.score('k',true),a.lobby.score('k',null)].at(-1),{you:1,them:0})
    // No room, no friends, and no harm.
    const alone=lobby({known,changed(){},begin(){}});assert.equal(alone.state,'off');alone.ask('a',fit('kestrel'));alone.show({busy:true});alone.withdraw();assert.deepEqual(alone.people,[])
  }
}
if(isMainThread){
  const wanted=process.argv.slice(2),all=Object.keys(CASES).filter(n=>!wanted.length||wanted.includes(n)),start=Date.now()
  const codes=await Promise.all(all.map(name=>new Promise(ok=>{const w=new Worker(new URL(import.meta.url),{workerData:name});w.on('error',e=>{console.error('FAIL',name,e);ok(1)});w.on('exit',code=>{console.log(code?'FAIL':'ok  ',name,((Date.now()-start)/1000).toFixed(0)+' s');ok(code)})})))
  if(codes.some(Boolean))process.exit(1)
  console.log('Online OK')
}else{await CASES[workerData]();process.exit(0)}
