// Calls `beat` 25 times a second, also while the page is in the background, where the browser stops its frames and slows its
// timers down. Returns a function that ends it.
export function pulse(beat){
  const url=URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),40)'],{type:'text/javascript'})),worker=new Worker(url)
  worker.onmessage=beat
  return ()=>{worker.terminate();URL.revokeObjectURL(url)}
}
