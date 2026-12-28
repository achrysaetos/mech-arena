// Sine, power, logarithm and the like, the same to the last bit in every browser.
//
// The language leaves the last digits of these functions to each browser. That is enough for two computers that
// play the same fight to see two different ones after a few seconds, and an online duel sends nothing but what the
// pilots do. So the page puts these in place of its own before anything else runs, see tools/bundle.mjs.
// They use only what the language does fix: + - * / and the square root. Most follow fdlibm (Sun Microsystems, 1993,
// "Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.").
const {abs,sqrt,round,trunc,floor,PI,LN2,LN10}=Math
const f64=new Float64Array(1),word=new Uint32Array(f64.buffer),y=new Float64Array(2)
const TWO=2**52
const scaled=(x,k)=>{
  for(;k>1000;k-=1000)x*=2**1000
  for(;k<-1000;k+=1000)x*=2**-1000
  word[0]=0;word[1]=1023+k<<20
  return x*f64[0]
}
// The same number with the lower half of its digits gone, so that its square is exact.
const short=x=>{f64[0]=x;word[0]=0;return f64[0]}

// ---- angles ----
// Leaves x less a number of quarter turns in y, as two parts, and returns that number.
function quarters(x){
  if(abs(x)<=.7853981633974483){y[0]=x;y[1]=0;return 0}
  if(abs(x)>1.6e6)x%=2*PI
  const n=round(x*.6366197723675814)
  let r=x-n*1.57079632673412561417,w=n*6.07710050630396597660e-11
  const t=r
  r=t-w;w=n*2.02226624871116645580e-21-((t-r)-w)
  const u=r
  r=u-w;w=n*8.47842766036889956997e-32-((u-r)-w)
  y[0]=r-w;y[1]=(r-y[0])-w
  return n
}
const sine=(x,e)=>{
  const z=x*x,v=z*x,r=8.33333333332248946124e-03+z*(-1.98412698298579493134e-04+z*(2.75573137070700676789e-06+z*(-2.50507602534068634195e-08+z*1.58969099521155010221e-10)))
  return x-((z*(.5*e-v*r)-e)-v*-1.66666666666666324348e-01)
}
const cosine=(x,e)=>{
  const z=x*x,w=z*z,h=.5*z,o=1-h
  const r=z*(4.16666666666666019037e-02+z*(-1.38888888888741095749e-03+z*2.48015872894767294178e-05))+w*w*(-2.75573143513906633035e-07+z*(2.08757232129817482790e-09+z*-1.13596475577881948265e-11))
  return o+(((1-o)-h)+(z*r-x*e))
}
function sin(x){
  x=+x
  if(x===0)return x
  const n=quarters(x)&3,v=n&1?cosine(y[0],y[1]):sine(y[0],y[1])
  return n&2?-v:v
}
function cos(x){
  const n=quarters(+x)+1&3,v=n&1?cosine(y[0],y[1]):sine(y[0],y[1])
  return n&2?-v:v
}
function tan(x){
  x=+x
  if(x===0)return x
  const n=quarters(x),s=sine(y[0],y[1]),c=cosine(y[0],y[1])
  return n&1?-c/s:s/c
}
const HIGH=[4.63647609000806093515e-01,7.85398163397448278999e-01,9.82793723247329054082e-01,1.57079632679489655800],LOW=[2.26987774529616870924e-17,3.06161699786838301793e-17,1.39033110312309984516e-17,6.12323399573676603587e-17]
function atan(x){
  x=+x
  const a=abs(x)
  if(!(a<2**66))return a!==a?x:x<0?-PI/2:PI/2
  const id=a<.4375?-1:a<.6875?0:a<1.1875?1:a<2.4375?2:3
  const v=id<0?x:id===0?(2*a-1)/(2+a):id===1?(a-1)/(a+1):id===2?(a-1.5)/(1+1.5*a):-1/a,z=v*v,w=z*z
  const s=z*(3.33333333333329318027e-01+w*(1.42857142725034663711e-01+w*(9.09088713343650656196e-02+w*(6.66107313738753120669e-02+w*(4.97687799461593236017e-02+w*1.62858201153657823623e-02)))))
    +w*(-1.99999999998764832476e-01+w*(-1.11111104054623557880e-01+w*(-7.69187620504482999495e-02+w*(-5.83357013379057348645e-02+w*-3.65315727442169155270e-02))))
  if(id<0)return v-v*s
  const r=HIGH[id]-((v*s-LOW[id])-v)
  return x<0?-r:r
}
function atan2(b,a){
  b=+b;a=+a
  if(b!==b||a!==a)return NaN
  const back=a<0||a===0&&1/a<0,under=b<0||b===0&&1/b<0
  if(abs(a)===Infinity&&abs(b)===Infinity)a=back?-1:1,b=under?-1:1
  const r=b===0?0:a===0?PI/2:atan(abs(b/a)),v=back?PI-(r-1.2246467991473531772e-16):r
  return under?-v:v
}
const bend=z=>z*(1.66666666666666657415e-01+z*(-3.25565818622400915405e-01+z*(2.01212532134862925881e-01+z*(-4.00555345006794114027e-02+z*(7.91534994289814532176e-04+z*3.47933107596021167570e-05)))))
  /(1+z*(-2.40339491173441421878+z*(2.02094576023350569471+z*(-6.88283971605453293030e-01+z*7.70381505559019352791e-02))))
const QUARTER=1.57079632679489655800,REST=6.12323399573676603587e-17
function asin(x){
  x=+x
  const a=abs(x)
  if(a<.5)return a<1e-8?x:x+x*bend(x*x)
  if(!(a<=1))return NaN
  const t=(1-a)*.5,r=bend(t),s=sqrt(t)
  if(a>=.975){const v=QUARTER-(2*(s+s*r)-REST);return x<0?-v:v}
  const w=short(s),c=(t-w*w)/(s+w),v=PI/4-((2*s*r-(REST-2*c))-(PI/4-2*w))
  return x<0?-v:v
}
function acos(x){
  x=+x
  if(abs(x)<.5)return QUARTER-(x-(REST-x*bend(x*x)))
  if(!(abs(x)<=1))return NaN
  if(x<0){const z=(1+x)*.5,s=sqrt(z);return PI-2*(s+(bend(z)*s-REST))}
  if(x===1)return 0
  const z=(1-x)*.5,s=sqrt(z),d=short(s),c=(z-d*d)/(s+d)
  return 2*(d+(bend(z)*s+c))
}

// ---- powers ----
const LN2H=6.93147180369123816490e-01,LN2L=1.90821492927058770002e-10
function exp(x){
  x=+x
  if(x!==x)return x
  if(x>709.782712893384)return Infinity
  if(x<-745.1332191019411)return 0
  const k=abs(x)>.34657359027997264?trunc(1.44269504088896338700*x+(x<0?-.5:.5)):0,h=x-k*LN2H,l=k*LN2L,v=h-l,t=v*v
  const c=v-t*(1.66666666666666019037e-01+t*(-2.77777777770155933842e-03+t*(6.61375632143793436117e-05+t*(-1.65339022054652515390e-06+t*4.13813679705723846039e-08))))
  return k?scaled(1-((l-v*c/(2-c))-h),k):1-(v*c/(c-2)-v)
}
// x as m*2**k with m around one. Leaves m in y[0] and returns k.
function split(x){
  let k=0
  if(x<2.2250738585072014e-308){x*=TWO;k=-52}
  f64[0]=x
  k+=(word[1]>>>20)-1023;word[1]=word[1]&0xfffff|1023<<20
  let m=f64[0]
  if(m>1.4142135623730951){m*=.5;k++}
  y[0]=m
  return k
}
function log(x){
  x=+x
  if(!(x>0&&x<Infinity))return x===0?-Infinity:x===Infinity?x:NaN
  const k=split(x),f=y[0]-1,s=f/(2+f),z=s*s,w=z*z,h=.5*f*f
  const r=w*(3.999999999940941908e-01+w*(2.222219843214978396e-01+w*1.531383769920937332e-01))+z*(6.666666666666735130e-01+w*(2.857142874366239149e-01+w*(1.818357216161805012e-01+w*1.479819860511658591e-01)))
  return k*LN2H-((h-(s*(h+r)+k*LN2L))-f)
}
function log2(x){
  x=+x
  if(!(x>0&&x<Infinity))return log(x)
  const k=split(x)
  return k+log(y[0])/LN2
}
function log10(x){
  const v=log(x)/LN10,n=round(v)
  return abs(v-n)<1e-9&&pow(10,n)===+x?n:v
}
function pow(x,n){
  // tools/bundle.mjs sends every ** here, and Trystero raises whole numbers of any length.
  if(typeof x==='bigint')return x**n
  x=+x;n=+n
  if(n===2)return x*x
  if(n!==n)return n
  if(n===floor(n)&&abs(n)<=1024){
    let v=1,b=x
    for(let k=abs(n);k>0;k=floor(k/2)){if(k%2)v*=b;b*=b}
    return n<0?1/v:v
  }
  if(x!==x||abs(x)===1&&abs(n)===Infinity)return NaN
  const a=abs(x),odd=n===floor(n)&&abs(n)<2**53&&abs(n)%2===1,minus=x<0||x===0&&1/x<0
  if(a===0||a===Infinity||abs(n)===Infinity){const v=a>1===n>0?Infinity:0;return minus&&odd?-v:v}
  if(x<0&&n!==floor(n))return NaN
  const v=n===.5?sqrt(a):exp(n*log(a))
  return minus&&odd?-v:v
}
function cbrt(x){
  x=+x
  const a=abs(x)
  if(!(a>0&&a<Infinity))return x
  const t=exp(log(a)/3),v=t-(t*t*t-a)/(3*t*t)
  return x<0?-v:v
}
function hypot(a,b,c){
  const n=arguments.length
  if(n===2)return sqrt(a*a+b*b)
  if(n===3)return sqrt(a*a+b*b+c*c)
  let s=0
  for(let i=0;i<n;i++)s+=arguments[i]*arguments[i]
  return sqrt(s)
}
function expm1(x){
  x=+x
  const u=exp(x)
  return u===1?x:u===0||u===Infinity?u-1:(u-1)*x/log(u)
}
function log1p(x){
  x=+x
  const u=1+x
  return u===1||u===Infinity?x:log(u)*x/(u-1)
}
const odd=fn=>x=>{x=+x;const v=fn(abs(x));return x<0||x===0&&1/x<0?-v:v}
const sinh=odd(a=>{const e=expm1(a);return e===Infinity?e:(e+e/(e+1))/2}),cosh=x=>{const e=exp(abs(x));return (e+1/e)/2}
const tanh=odd(a=>{if(a>22)return 1;const e=expm1(2*a);return e/(e+2)})
const asinh=odd(a=>a>1e8?log(a)+LN2:log1p(a+a*a/(1+sqrt(a*a+1)))),acosh=x=>x<1?NaN:x>1e8?log(x)+LN2:log(x+sqrt(x*x-1)),atanh=odd(a=>.5*log1p(2*a/(1-a)))

export const EXACT={sin,cos,tan,asin,acos,atan,atan2,exp,log,log2,log10,pow,cbrt,hypot,expm1,log1p,sinh,cosh,tanh,asinh,acosh,atanh}
Object.assign(Math,EXACT)
