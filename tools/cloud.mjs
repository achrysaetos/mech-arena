// Plays Cloudflare for server/worker.js, so that the tests need neither an account nor a connection. Every room forgets what
// it holds in memory between two messages if `net.naps` is set, as a real one may.
import worker, {Room} from '../server/worker.js'

const Plain=globalThis.Response
globalThis.Response=class extends Plain{
  constructor(body,{status=200,webSocket,...rest}={}){super(body,{...rest,status:status===101?200:status});if(status===101)Object.defineProperties(this,{status:{value:101},webSocket:{value:webSocket}})}
}
globalThis.WebSocketRequestResponsePair=class{constructor(request,response){Object.assign(this,{request,response})}}
// The two ends of a line. What goes in at one comes out at the other, in order and `late` milliseconds later, unless the line is dead.
class End{
  constructor(line){Object.assign(this,{line,readyState:1,tags:[],note:null,asked:null,early:[]})}
  send(data){if(this.readyState!==1)throw Error('This end is closed');this.pass(()=>this.other.take(data))}
  close(code=1005){if(this.readyState>1)return;this.readyState=2;this.pass(()=>this.other.shut(code))}
  pass(fn){if(!this.line.dead)setTimeout(()=>{if(!this.line.dead)fn()},this.line.late)}
  // A line that is about to close still brings what was on its way.
  take(data){if(this.readyState<3)this.hear?this.hear(data):this.early.push(data)}
  // Whoever closed the line hears of it too, once the other end has answered.
  shut(code){if(this.readyState===3)return;this.readyState=3;this.code=code;this.gone?.(code);this.pass(()=>{this.other.readyState=3;this.other.over?.(code)})}
  serializeAttachment(x){this.note=structuredClone(x)}
  deserializeAttachment(){return this.note}
}
globalThis.WebSocketPair=class{constructor(){const line={dead:false,late:0};this[0]=new End(line);this[1]=new End(line);this[0].other=this[1];this[1].other=this[0]}}

export function cloud({late=20,naps=false,down=false,origin='http://localhost'}={}){
  const net={late,naps,down,origin},rooms=new Map(),lines=[]
  function house(){
    const sockets=new Set(),h={alarm:null,answer:null,count:0},ctx={
      acceptWebSocket(s,tags){s.tags=tags;sockets.add(s)
        s.hear=text=>{if(text===h.answer?.request){s.asked=new Date();s.send(h.answer.response);return}h.count++;room().webSocketMessage(s,text)}
        s.gone=s.over=code=>{sockets.delete(s);room().webSocketClose(s,code)}},
      getWebSockets:tag=>[...sockets].filter(s=>s.readyState!==3&&(tag===undefined||s.tags.includes(tag))),getTags:s=>s.tags,
      setWebSocketAutoResponse(pair){h.answer=pair},getWebSocketAutoResponseTimestamp:s=>s.asked,
      storage:{getAlarm:async()=>h.alarm,setAlarm:async at=>{h.alarm=at}}}
    let now=new Room(ctx)
    const room=()=>net.naps?now=new Room(ctx):now
    return Object.assign(h,{sockets,fetch:r=>room().fetch(r),ring:()=>{h.alarm=null;return room().alarm()}})
  }
  const env={ROOMS:{idFromName:n=>n,get:n=>rooms.get(n)??rooms.set(n,house()).get(n)}}
  const ask=(url,headers)=>worker.fetch({url:url.replace(/^ws/,'http'),headers:new Headers(headers)},env)
  // As the browser has it, as far as relay.js needs it.
  class Socket{
    constructor(url){this.readyState=0;lines.push(this);this.#open(url)}
    async #open(url){
      const answer=net.down?null:await ask(url,{upgrade:'websocket',origin:net.origin})
      setTimeout(()=>{
        if(this.readyState===3)return
        if(answer?.status!==101){this.#shut(1006);return}
        const end=this.end=answer.webSocket;end.line.late=net.late;this.readyState=1
        end.hear=data=>{if(this.readyState===1)this.onmessage?.({data})};end.gone=code=>this.#shut(code);this.onopen?.();end.early.splice(0).forEach(end.hear);if(end.readyState===3)this.#shut(end.code)
      },net.late)
    }
    #shut(code){this.readyState=3;this.onclose?.({code})}
    send(text){if(this.readyState===1)this.end.send(text);else throw Error('Not open')}
    close(code=1000){if(this.readyState===3)return;this.readyState=3;this.end?.close(code)}
  }
  return {net,rooms,lines,ask,Socket}
}
