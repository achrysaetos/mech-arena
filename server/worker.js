// The rooms in which two people meet for a duel. Runs on Cloudflare beside the page, see README.md. src/online/relay.js is the other end.
//
// A room passes on what each person in it shows to all the others. It understands none of it, stores none of it and
// writes no log. What a room says to a page:
//   {"you":id,"here":[id,..]}   first of all, or {"full":true} if there is no place left
//   {"in":id}  somebody came    {"out":id}  somebody went
//   id + text                   what that one shows
// A page sends its text, and now and then "ping", which gets a "pong" without waking the room.
const PEOPLE=8,LONGEST=8192             // people in a room, and characters in a message
const RATE=60,BURST=240                 // messages a second that somebody may send, and how many at once after a break
const SWEEP=60000,SILENT=90000          // milliseconds between two looks for lines that have died without a word, and until one counts as dead.
                                        // A tab that has been hidden for long only gets to ping once a minute
const ROOM=/^\/room\/([a-z0-9]{16})$/,KEY=/^[a-z0-9]{24}$/

// Pages of other sites must not use the rooms, except the page at its old address. One that was opened from a file has no site.
const SITES=/^(https:\/\/achrysaetos\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?|null|file:\/\/)$/

export default {
  async fetch(request,env){
    const url=new URL(request.url),code=url.pathname.match(ROOM)?.[1]
    if(!code||!KEY.test(url.searchParams.get('key')))return new Response('Not found\n',{status:404})
    if(request.headers.get('Upgrade')!=='websocket')return new Response('This is a room, not a page\n',{status:426})
    const from=request.headers.get('Origin')??''
    if(from!==url.origin&&!SITES.test(from))return new Response('Not from here\n',{status:403})
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request)
  }
}

export class Room{
  constructor(ctx){
    // A room sleeps while nobody speaks, and forgets everything but its lines and what is attached to them.
    this.ctx=ctx;this.spent=new WeakMap()
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
  }
  who(socket){return this.ctx.getTags(socket)[0]}
  others(me){return this.ctx.getWebSockets().filter(s=>s.readyState===WebSocket.OPEN&&this.who(s)!==me)}
  tell(me,text){for(const s of this.others(me))s.send(text)}
  async fetch(request){
    // Only the page with the key can be this person, and nobody else in the room gets to know it.
    const key=new URL(request.url).searchParams.get('key'),digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
    const id=[...new Uint8Array(digest,0,6)].map(n=>n.toString(16).padStart(2,'0')).join(''),[page,mine]=Object.values(new WebSocketPair())
    const here=[...new Set(this.others(id).map(s=>this.who(s)))]
    // Nobody has the empty name, so nothing that this one says or does reaches the others.
    if(here.length>=PEOPLE){this.ctx.acceptWebSocket(mine,['']);mine.send('{"full":true}');mine.close(1000)}
    else{
      // Whoever comes back after a break takes the old place, which may not have noticed the break yet.
      const before=this.ctx.getWebSockets(id)
      this.ctx.acceptWebSocket(mine,[id]);mine.serializeAttachment(Date.now())
      for(const s of before)s.close(1000)
      mine.send(JSON.stringify({you:id,here}));this.tell(id,JSON.stringify({in:id}))
      if(here.length&&await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+SWEEP)
    }
    return new Response(null,{status:101,webSocket:page})
  }
  webSocketMessage(socket,text){
    // What was still under way when the room closed this line is out of date.
    if(socket.readyState!==WebSocket.OPEN)return
    const now=Date.now(),was=this.spent.get(socket)??{at:now,left:BURST},left=Math.min(BURST,was.left+(now-was.at)*RATE/1000)-1
    this.spent.set(socket,{at:now,left})
    if(left<0){socket.close(1008,'too much');return}
    // Nothing honest is that long, unless somebody never confirms what they hear. It is not the fault of this one then.
    if(typeof text!=='string'||text.length>LONGEST)return
    const id=this.who(socket)
    this.tell(id,id+text)
  }
  webSocketClose(socket){this.gone(socket)}
  webSocketError(socket){this.gone(socket)}
  gone(socket){
    const id=this.who(socket)
    if(id&&!this.ctx.getWebSockets(id).some(s=>s!==socket&&s.readyState===WebSocket.OPEN))this.tell(id,JSON.stringify({out:id}))
  }
  // A computer that went to sleep or changed its network leaves a line behind that nobody closes.
  async alarm(){
    const all=this.others(null),now=Date.now()
    const dead=all.filter(s=>now-Math.max(s.deserializeAttachment(),this.spent.get(s)?.at??0,this.ctx.getWebSocketAutoResponseTimestamp(s)?.getTime()??0)>SILENT)
    for(const s of dead){s.close(1001,'silent');this.gone(s)}
    if(all.length-dead.length>1)await this.ctx.storage.setAlarm(now+SWEEP)
  }
}
