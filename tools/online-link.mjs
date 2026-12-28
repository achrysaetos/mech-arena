// The way in without Claude, in two real pages: one makes a link, the other opens it, they connect directly over WebRTC, and
// fight. The public relays are played here, so nothing leaves this computer.
//   npm run page && node tools/online-link.mjs
import {launch} from './browser.mjs'
import {createServer} from 'node:http'
import {createReadStream, mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('checks/online',{recursive:true})
const errors=[],start=Date.now(),log=(...m)=>console.log(((Date.now()-start)/1000).toFixed(0).padStart(4)+' s',...m),wait=ms=>new Promise(ok=>setTimeout(ok,ms))
const site=createServer((q,s)=>{s.setHeader('content-type','text/html');createReadStream('index.html').pipe(s)}).listen(0,'localhost');await new Promise(ok=>site.on('listening',ok))
const home=`http://localhost:${site.address().port}/`,browser=await launch()

// A Nostr relay as far as Trystero needs it. Everything that anybody says goes to whoever has asked for its kind and topic.
const asked=new Set()
const fits=(f,e)=>(!f.kinds||f.kinds.includes(e.kind))&&(!f.since||e.created_at>=f.since)&&Object.entries(f).every(([k,v])=>k[0]!=='#'||e.tags.some(([t,x])=>t===k[1]&&v.includes(x)))
function relay(socket){
  const mine=new Map(),all={socket,mine};asked.add(all)
  socket.onMessage(text=>{
    const [what,id,...rest]=JSON.parse(text)
    if(what==='REQ'){mine.set(id,rest);socket.send(JSON.stringify(['EOSE',id]))}
    else if(what==='CLOSE')mine.delete(id)
    else if(what==='EVENT'){socket.send(JSON.stringify(['OK',id.id,true,'']));for(const {socket:to,mine:m} of asked)for(const [sub,filters] of m)if(filters.some(f=>fits(f,id)))to.send(JSON.stringify(['EVENT',sub,id]))}
  })
  socket.onClose(()=>asked.delete(all))
}
// As in online-ui.mjs: once the page is built, `still` stops the pictures, and it runs as it does in the background.
function quiet(){
  const frame=requestAnimationFrame.bind(window),hidden=Object.getOwnPropertyDescriptor(Document.prototype,'hidden').get
  window.requestAnimationFrame=f=>window.still?setTimeout(()=>window.still||frame(f),30):frame(f)
  Object.defineProperty(document,'hidden',{get(){return window.still||hidden.call(this)}})
  setInterval(()=>{if(window.still&&window.garage?.running&&garage.state().built)garage.advance(.04)},40)
}
async function visit(name,href,options={}){
  const context=await browser.newContext({viewport:{width:960,height:540},permissions:['clipboard-read','clipboard-write'],...options}),page=await context.newPage()
  page.on('pageerror',e=>errors.push(name+': '+e.message)&&console.error(name,e.stack));page.on('console',m=>{if(m.type()==='error')errors.push(name+': '+m.text())&&console.error(name,m.text())})
  await page.addInitScript(quiet);await page.routeWebSocket(/^wss:/,relay);await page.goto(href)
  return {page,name,
    until:(fn,arg,timeout=240000)=>page.waitForFunction(fn,arg,{timeout,polling:100}).catch(async e=>{console.error(await page.evaluate(()=>JSON.stringify([garage.friends.people,garage.friends.waiting,garage.state().phase,garage.state().rival,[...document.querySelectorAll('.gm [aria-pressed=true]')].map(b=>b.outerHTML.slice(0,400)),document.querySelector('.gm').innerText])));throw e}),
    built:async()=>{await page.waitForFunction(()=>window.garage?.state?.().built||document.body.dataset.error,null,{timeout:240000});await page.evaluate(()=>{window.still=true});log(name,'has the page')},
    news:text=>page.waitForFunction(text=>document.querySelector('.gm-news').innerText.includes(text),text,{timeout:60000,polling:100}).catch(async e=>{throw Error(`${name} never read "${text}" but: `+await page.evaluate(()=>document.querySelector('.gm').innerText),{cause:e})}),
    text:()=>page.evaluate(()=>document.querySelector('.gm').innerText),
    snap:async n=>{await page.evaluate(()=>{(garage.running?garage:arena).paint()});await page.screenshot({path:`checks/online/link-${n}-${name}.png`,timeout:90000})}}
}
const ask='dialog.gm-ask',both=(list,fn)=>Promise.all(list.map(fn))
const a=await visit('cal',home+'?verify');await a.built()
// Nobody hears of this page before it asks for a link, and a name is needed. A click leaves the mark in the field for it.
const friend=()=>a.page.click('.gm-title .way:has-text("Fight a friend")')
assert.equal(asked.size,0);await friend();await a.page.waitForSelector(ask);await a.snap('ask')
await a.page.keyboard.press('Enter');assert.ok(await a.page.isVisible(ask),'goes on without a name');await a.page.keyboard.press('Escape');await a.page.waitForSelector(ask,{state:'detached'})
await friend();await a.page.keyboard.type('Cal nhg?1m');assert.equal(await a.page.inputValue(ask+' input'),'Cal nhg?1m');await a.page.fill(ask+' input','Cal');await a.page.keyboard.press('Enter')
await a.until(()=>garage.screens.screen==='fit');await a.news('Nobody else is here yet');await a.snap('alone')
assert.ok(!await a.page.evaluate(()=>[...document.querySelectorAll('.gm .go')].find(b=>/walk out/i.test(b.ariaLabel)).disabled),'there is no way out while nobody is here')
await a.page.keyboard.press('f');await a.news('Copied');const link=await a.page.evaluate(()=>navigator.clipboard.readText());log(link)
assert.match(link,/^http:\/\/localhost:\d+\/#room=[a-z2-9]{16}$/);assert.ok((await a.page.url()).endsWith(link.slice(home.length)));assert.ok(asked.size>=5)

// The friend opens it, gives a name while the page still loads, and stands in the hangar as soon as it is there.
const b=await visit('sam',link.replace('#','?verify#'));await b.page.waitForSelector(ask);await b.page.screenshot({path:'checks/online/link-invited-sam.png',timeout:90000})
assert.match(await b.page.innerText(ask),/A friend waits/i);await b.page.keyboard.type('Sam');await b.page.keyboard.press('Enter');await b.page.waitForSelector(ask,{state:'detached'})
await b.built();await b.until(()=>garage.screens.screen==='fit')
const against=(s,name)=>s.until(name=>document.querySelector('.gm .foes [aria-pressed=true]')?.innerText.toUpperCase().includes(name),name,60000)
await against(a,'SAM');await against(b,'CAL');log('they see each other');await b.snap('meet')
// A pilot who runs in circles and shoots.
await both([a,b],s=>s.page.evaluate(()=>{
  arena.hands.input=match=>{const me=match.battle.fighters[match.player],foe=match.battle.fighters[1-match.player],{tick}=match.battle,{pos}=foe.drive;return {hand:{forward:tick%700<450?1:-.4,side:Math.sin(tick/300+match.player),yaw:me.drive.yaw},aim:[pos.x,foe.mech.height*.6,pos.z],target:foe.id,primary:tick%270>90}}
}))
await a.page.keyboard.press('Enter');await b.news('Cal is ready');await b.page.keyboard.press('Enter')
await both([a,b],s=>s.until(()=>window.arena?.match?.online?.live&&arena.match.battle.tick>900));log('both fight',JSON.stringify(await both([a,b],s=>s.page.evaluate(()=>({tick:arena.match.battle.tick,delay:arena.match.online.delay,trip:arena.match.online.link.trip,split:arena.match.online.link.split})))))
const [p,q]=await both([a,b],s=>s.page.evaluate(()=>[...arena.match.online.link.checks])),mine=new Map(p),shared=q.filter(([t])=>mine.has(t));assert.ok(shared.length>1);for(const [t,h] of shared)assert.equal(h,mine.get(t),'another fight at tick '+t)
// Sam closes the page, and Cal wins at once.
const at=Date.now();await b.page.goto('about:blank');await a.until(()=>arena.match.online.end,null,40000);log('Sam closes the page, and Cal knows after',Date.now()-at,'ms');assert.ok(await a.page.evaluate(()=>arena.match.online.walkover))
await browser.close();site.close();assert.deepEqual(errors,[]);console.log('Online link OK')
