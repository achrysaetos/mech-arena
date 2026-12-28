// What one pilot does during one beat, as few bytes. A beat is four ticks, a thirtieth of a second.
//
// The input reaches the fight a few beats after the hand gave it, on both computers in the same tick. So what depends on
// where the mechs are is worked out when it gets there: the aim is a place beside the enemy rather than a place in the
// arena, and the way is seen from the eye rather than from the hips.
import {course} from '../arena/sight.js'
import {READY} from '../arena/crew.js'

export const BEAT=4,SIZE=13
const HELD=['primary','secondary','special','hip','back','boost','jump','vent','brace','swap']
const LOCKED=1<<10,BESIDE=1<<11,AWAKE=1<<12
const NEAR=9               // metres round the enemy within which a free crosshair is meant for it
const FINE=128,TURN=65536/(2*Math.PI),WAY=100,NOW=255
const {round,max,min,hypot}=Math,whole=(n,most)=>max(-most,min(most,round(n)))||0
const root=({drive})=>[drive.pos.x,drive.altitude,drive.pos.z]

// `order` is what the pilot tells the crew, see Match.tell.
export function pack({hand,aim,target=null,...input},foe,order,jobs=[]){
  const bytes=new Uint8Array(SIZE),view=new DataView(bytes.buffer)
  if(order!==undefined)bytes[12]=order===READY?NOW:jobs.findIndex(j=>j.id===order)+1
  if(!hand||!aim)return bytes
  const at=root(foe),beside=target!==null||hypot(...aim.map((n,i)=>n-at[i]))<NEAR+foe.mech.height/2
  view.setUint16(0,HELD.reduce((sum,name,i)=>sum|(input[name]?1<<i:0),AWAKE|(target!==null?LOCKED:0)|(beside?BESIDE:0)))
  view.setInt8(2,whole(hand.forward*WAY,WAY));view.setInt8(3,whole(hand.side*WAY,WAY))
  view.setUint16(4,round(hand.yaw*TURN)&0xffff)
  aim.forEach((n,i)=>view.setInt16(6+2*i,whole((beside?n-at[i]:n)*FINE,32767)))
  return bytes
}
// The same as an input for the battle, for fighter `f` against `foe` as they stand now. Whatever the bytes are, it is one
// that a pilot could have given.
export function unpack(bytes,f,foe,jobs=[]){
  const view=new DataView(bytes.buffer,bytes.byteOffset,SIZE),held=view.getUint16(0),said=bytes[12],order=said===NOW?READY:jobs[said-1]?.id
  if(!(held&AWAKE))return {order}
  const at=held&BESIDE?root(foe):[0,0,0],aim=at.map((n,i)=>n+view.getInt16(6+2*i)/FINE),target=held&LOCKED?foe.id:null
  const [forward,side]=[2,3].map(i=>whole(view.getInt8(i),WAY)/WAY)
  const input={...course(f,target===null?null:foe,{yaw:view.getUint16(4)/TURN,aim:{x:aim[0],z:aim[2]},forward,side}),aim,target,order}
  HELD.forEach((name,i)=>input[name]=!!(held&1<<i))
  return input
}

export function join(beats){
  let text=''
  for(const bytes of beats)text+=String.fromCharCode(...bytes)
  return btoa(text)
}
export function part(text){
  let raw=''
  try{raw=atob(text)}catch{}
  return Array.from({length:Math.floor(raw.length/SIZE)},(_,i)=>Uint8Array.from({length:SIZE},(_,k)=>raw.charCodeAt(i*SIZE+k)))
}
