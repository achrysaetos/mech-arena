// How the rules are put together for the page. An online duel needs them to come to the same numbers in every browser,
// so src/exact.js runs before everything else, and ** goes through its pow() as well.
import {build} from 'esbuild'
import {mechsPlugin} from './mechs.mjs'

const exact=async()=>(await build({entryPoints:['src/exact.js'],write:false,minify:true,bundle:true,format:'iife',target:'es2022'})).outputFiles[0].text
export async function bundle({plugins=[],...options}){
  const {outputFiles:[{text}]}=await build({write:false,bundle:true,format:'iife',target:'es2022',supported:{'exponent-operator':false},plugins:[mechsPlugin,...plugins],...options})
  return await exact()+text
}
