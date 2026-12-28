// Two people in two real pages, with a room between them that this file plays: they meet, fight, see the same fight, and one
// of them goes. Each page has the room of Claude as src/online/lobby.js expects it.
//   node tools/online-ui.mjs [late] [lost]: the line between them in milliseconds and as a share, 60 and 0 without them.
import {launch, pageURL} from './browser.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('checks/online',{recursive:true})
const errors=[]
const wait=ms=>new Promise(ok=>setTimeout(ok,ms))

// What Claude gives a page: a room and the names of the people in it.
function runtime(me){
  const names={},peers=new Map([[me.peer,{peer:me.peer,by:me.by,isMe:true,sameTab:true,kind:'viewer',guest:false,presence:{},updatedAt:0}]])
  let list=Object.freeze([...peers.values()]),dirty=false,on=true
  const heard=new Set(),tell=()=>{list=Object.freeze([...peers.values()]);requestAnimationFrame(()=>heard.forEach(f=>f({peers:list,joined:[],left:[],updated:[]})))}
  setInterval(()=>{if(dirty&&on){dirty=false;roomSays(me.peer,peers.get(me.peer).presence)}},33)
  window.roomHears=(peer,by,name,presence)=>{
    if(!presence)peers.delete(peer);else{names[by]=name;peers.set(peer,Object.freeze({peer,by,isMe:by===me.by,sameTab:false,kind:'viewer',guest:false,presence:Object.freeze(presence),updatedAt:Date.now()}))}
    tell()
  }
  window.roomOn=to=>{on=to;dirty=true}
  const room=Object.freeze({
    presence:async patch=>{const own={...peers.get(me.peer).presence,...patch};for(const k in own)if(own[k]===null)delete own[k]
      const text=JSON.stringify(own);if(text.length>4096)throw Object.assign(Error('too long'),{code:'invalid_argument'})
      window.roomMost=Math.max(window.roomMost??0,text.length);peers.set(me.peer,{...peers.get(me.peer),presence:Object.freeze(JSON.parse(text))});list=Object.freeze([...peers.values()]);dirty=true},
    peers:()=>list,connected:()=>on,onPeers(f){heard.add(f);tell();return ()=>heard.delete(f)},onConnection(){return ()=>{}}
  })
  // `still` stops the pictures, which cost a page without a graphics card nearly all its time. The page then runs as it does in
  // the background, and the garage by hand.
  const frame=requestAnimationFrame.bind(window),hidden=Object.getOwnPropertyDescriptor(Document.prototype,'hidden').get
  window.requestAnimationFrame=f=>window.still?setTimeout(()=>window.still||frame(f),30):frame(f)
  Object.defineProperty(document,'hidden',{get(){return window.still||hidden.call(this)}})
  setInterval(()=>{if(window.still&&window.garage?.running&&garage.state().built)garage.advance(.04)},40)
  window.claude={use:async name=>name==='room'?room:name==='user'?{profiles:async ids=>Object.fromEntries(ids.map(i=>[i,{name:names[i]??''}]))}:null}
}
// The two computers and the line between them. `late` in milliseconds, `lost` as a share.
async function table({late=60,spread=20,lost=0,size={width:640,height:360},people=[['a1','cal','Cal Tang'],['b2','sam','Sam Example']]}={}){
  const browser=await launch(),line={late,spread,lost},seats=[]
  const sent=async(from,presence)=>{
    if(Math.random()<line.lost)return
    await wait(line.late+Math.random()*line.spread)
    // Nothing comes after somebody who has gone.
    if(from.page.isClosed())return
    // The newest state is what counts, and an older one never follows it.
    from.latest=presence
    for(const s of seats)if(s!==from&&!s.page.isClosed())s.page.evaluate(([p,by,name,presence])=>window.roomHears?.(p,by,name,presence),[from.peer,from.by,from.name,presence]).catch(()=>{})
  }
  const join=async([peer,by,name],options={})=>{
    const page=await (await browser.newContext({viewport:size,...options})).newPage(),me={peer,by,name,page,latest:null}
    page.on('pageerror',e=>errors.push(name+': '+e.message)&&console.error(name,e.stack))
    page.on('console',m=>{if(m.type()==='error')errors.push(name+': '+m.text())&&console.error(name,m.text())})
    await page.exposeFunction('roomSays',(_,presence)=>{sent(me,presence)});await page.addInitScript(runtime,{peer,by})
    await page.goto(pageURL('?verify'));seats.push(me)
    for(const s of seats)if(s!==me&&s.latest)await page.evaluate(([p,by,name,presence])=>window.roomHears(p,by,name,presence),[s.peer,s.by,s.name,s.latest])
    return Object.assign(me,{
      async built(){
        await page.waitForFunction(()=>window.garage?.state?.().built||document.body.dataset.error,null,{timeout:240000})
        // The pilot of a test: round the enemy, with every gun. `short` makes the rounds short, with an arm for the crew to mend
        // and one core that gives way in the last one. Both computers do that in the same tick, or they would not see the same fight.
        await page.evaluate(()=>{
          window.still=true
          arena.hands.input=match=>{
            const me=match.battle.fighters[match.player],foe=match.battle.fighters[1-match.player],{tick}=match.battle
            if(window.short&&tick===0){match.lengths=[6,6,Infinity];for(const f of match.battle.fighters)for(const n of ['armL','legR'])f.zones[n].hp*=.3}
            if(window.short&&match.round===3&&match.weak!==3){match.weak=3;match.battle.fighters[1].zones.core.hp=1}
            const on=Math.floor(tick/90)%3>0,{pos}=foe.drive
            return {hand:{forward:tick%700<450?1:-.4,side:Math.sin(tick/300+match.player),yaw:me.drive.yaw},aim:[pos.x,foe.mech.height*.6,pos.z],target:foe.id,primary:on,secondary:on,special:tick%400<20,boost:tick%500<60}
          }
        })
      },
      until:(fn,arg,timeout=60000)=>page.waitForFunction(fn,arg,{timeout,polling:50}).catch(async e=>{throw Error(by+' waits in vain: '+JSON.stringify([await me.state(),await me.text()]),{cause:e})}),
      state:()=>page.evaluate(()=>{const {match}=arena,o=match?.online;return {screen:garage.screens.screen,running:garage.running,phase:match?.phase,round:match?.round,tick:match?.battle.tick,winner:match?.winner,seat:match?.player,notice:o?.notice,end:o?.end,split:o?.link?.split,delay:o?.link&&o.delay,trip:o?.link?.trip,most:window.roomMost,news:document.querySelector('.gm-news').innerText}}),
      text:()=>page.evaluate(()=>document.querySelector('.gm').innerText),
      async snap(n){await page.evaluate(()=>{(garage.running?garage:arena).paint()});await page.screenshot({path:`checks/online/${n}-${by}.png`,timeout:90000})},
      press:(...keys)=>keys.reduce((p,k)=>p.then(()=>page.keyboard.press(k)),Promise.resolve()),
      async gone(){await page.close();for(const s of seats)if(s!==me&&!s.page.isClosed())await s.page.evaluate(p=>roomHears(p),peer)}
    })
  }
  return {browser,line,seats,join,people}
}
export {table, wait}

if(import.meta.filename===process.argv[1]){
  const [late=60,lost=0]=process.argv.slice(2).map(Number),t=await table({late,lost}),start=Date.now(),log=(...m)=>console.log(((Date.now()-start)/1000).toFixed(0).padStart(4)+' s',...m)
  const [a,b]=await Promise.all(t.people.map(p=>t.join(p)));await Promise.all([a.built(),b.built()]);log('both have the game open')
  const both=fn=>Promise.all([a,b].map(fn)),news=(s,text)=>s.until(text=>document.querySelector('.gm-news').innerText.includes(text),text),reads=async(s,wanted)=>assert.match(await s.text(),wanted)
  const same=async()=>{
    // The states that both computers have written down for the same ticks.
    const [p,q]=await both(s=>s.page.evaluate(()=>[...arena.match.online.link.checks])),mine=new Map(p),shared=q.filter(([tick])=>mine.has(tick))
    assert.ok(shared.length>1,'too little to compare');for(const [tick,h] of shared)assert.equal(h,mine.get(tick),'another fight at tick '+tick)
    for(const s of await both(s=>s.state()))assert.equal(s.split,null)
  }
  const runs=async(s,ms=600)=>{const {tick}=await s.state();await wait(ms);return (await s.state()).tick-tick}
  // The result comes with a picture, and those have to be asked for here.
  const result=async s=>{while(await s.page.evaluate(()=>{arena.paint();return garage.screens.screen!=='result'}))await wait(1000)}
  const fight=async()=>{await both(s=>s.until(()=>window.arena?.match?.online?.live&&arena.match.phase==='fight',null,90000));log('both fight',(await both(s=>s.state())).map(s=>`delay ${s.delay} ms`).join(', '))}

  // They meet, and a call can be taken back.
  await a.page.evaluate(()=>garage.act.friend());await reads(a,/Against\s+SAM/i);await news(b,'Cal is here')
  await a.press('Enter');await reads(a,/Waiting for Sam/i);await news(b,'Cal wants to fight you')
  await a.press('Escape');await reads(a,/Walk out/i);await b.until(()=>!/wants/i.test(document.querySelector('.gm-news').innerText))
  await a.press('Enter');await news(b,'Cal wants to fight you')
  await b.press('f');await b.until(()=>garage.screens.screen==='fit');await reads(b,/Against\s+CAL/i);await news(b,'Cal is ready and waits for you');await b.press('d','Enter');log('both walk out')

  // The fight goes on under the menu and under the list of controls, and offers no other opponent there.
  await fight();await both(s=>s.until(()=>arena.match.battle.tick>1000));await same()
  const menu=()=>a.page.evaluate(()=>document.querySelector('.ar-paused')?.open?document.querySelector('.ar-paused').innerText:'')
  await a.press('Escape');await wait(200);assert.match(await menu(),/^menu\s+Sam fights on\. Delay \d+ ms\./i);assert.match(await menu(),/Back to hangar/i);assert.doesNotMatch(await menu(),/New fight/i);assert.ok(await runs(a)>30)
  await a.press('Escape');await wait(200);assert.equal(await menu(),'')
  await a.press('?');await wait(200);assert.ok(await a.page.evaluate(()=>document.querySelector('#manual').open));assert.ok(await runs(a)>30);await a.press('Escape');log('the menu does not stop it')
  // Nothing comes through for a while. Both wait, and say so.
  t.line.lost=1;await both(s=>s.until(()=>/^Waiting for/.test(arena.match.online.notice)));await a.snap('gap');assert.match(await a.page.evaluate(()=>document.querySelector('.ar-wait').innerText),/^Waiting for Sam/);assert.deepEqual(await both(s=>runs(s)),[0,0])
  t.line.lost=lost;await both(s=>s.until(()=>!arena.match.online.notice));assert.ok(await runs(b)>30);await same();log('goes on after a gap')
  // Sam goes back to the hangar, which gives Cal the fight.
  await b.press('Escape');await b.page.click('.ar-paused >> text=Back to hangar');await result(a)
  await reads(a,/You won[\s\S]*Sam has left the fight[\s\S]*Between you\s+You 1, Sam 0\s+Record\s+1 won, 0 lost/i);await b.until(()=>garage.screens.screen==='fit')
  assert.deepEqual((await b.page.evaluate(()=>garage.book.state.record)),{won:0,lost:1});log('one leaves, the other wins')

  // Another one, with a break and an end.
  await both(s=>s.page.evaluate(()=>window.short=true))
  await b.press('Enter');await a.until(()=>/Sam wants a rematch/.test(document.querySelector('.gm').innerText));await a.press('r');await fight()
  await both(s=>s.until(()=>arena.match.phase==='break'));await same()
  a.seat=(await a.state()).seat
  const crews=s=>s.page.evaluate(()=>arena.match.crew.corners.map(c=>[c.phase,c.job?.id??null]))
  await both(s=>s.until(()=>arena.match.crew.corners[arena.match.player].phase==='picks'));await a.snap('break')
  // Cal turns the chief's advice down, and Sam takes it.
  const chief=await both(s=>s.page.evaluate(()=>arena.match.crew.corners.map(c=>c.chief.id)));assert.deepEqual(chief[0],chief[1])
  await a.press('1','ArrowRight','Enter');await b.press('Enter');await both(s=>s.until(()=>arena.match.crew.corners.every(c=>c.job)))
  const [p,q]=await both(crews),[mine,theirs]=[ends=>ends[a.seat],ends=>ends[1-a.seat]];assert.deepEqual(p.map(c=>c[1]),q.map(c=>c[1]))
  assert.match(mine(p)[1],/^patch:/);assert.notEqual(mine(p)[1],mine(chief[0]));assert.equal(theirs(p)[1],theirs(chief[0]));log('each crew does what its player says:',mine(p)[1],theirs(p)[1])
  await both(s=>s.until(()=>arena.match.phase==='fight'&&arena.match.round===2));await same()
  await both(s=>s.until(()=>arena.match.phase==='over',null,600000));await same();const ends=await both(s=>s.state());assert.equal(ends[0].winner,ends[1].winner);assert.notEqual(ends[0].seat,ends[1].seat);log('the same end after',ends[0].tick,'ticks')
  await both(result);const won=await both(async s=>/You won/i.test(await s.text()));assert.equal(won.filter(Boolean).length,ends[0].winner===null?0:1);await a.snap('result');await b.snap('result')
  assert.deepEqual(await both(s=>s.page.evaluate(()=>{const {won,lost}=garage.book.state.record;return won+lost})),[2,2])

  // Sam closes the game while Cal waits for the next one.
  await a.press('r');await reads(a,/Waiting for Sam/i);await b.gone();await a.until(()=>/Sam has closed the game/.test(document.querySelector('.gm').innerText));assert.ok(await a.page.evaluate(()=>[...document.querySelectorAll('.gm .go')].find(b=>/rematch/i.test(b.ariaLabel)).disabled))
  await a.press('Enter');await a.until(()=>/^(fit|prize)$/.test(garage.screens.screen));if((await a.state()).screen==='prize'){await a.press('Enter');await a.until(()=>garage.screens.screen==='walk'&&garage.state().near!==null);await a.press('e')}
  await a.until(()=>garage.screens.screen==='fit');assert.match((await a.state()).news,/Nobody else is here yet/);assert.doesNotMatch(await a.text(),/Against\s+(SAM|A FRIEND)/i)
  assert.ok(await a.page.evaluate(()=>![...document.querySelectorAll('.gm .go')].find(b=>/walk out/i.test(b.ariaLabel)).disabled));log('one closes the game. At most',(await a.state()).most,'bytes a message')
  await t.browser.close();assert.deepEqual(errors,[]);console.log('Online pages OK')
}
