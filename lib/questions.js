'use strict';
const crypto = require('crypto');

// ---------- seeded RNG ----------
function hashSeed(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function mulberry32(seed){let a=seed>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
class RNG{
  constructor(seed){this.rand=mulberry32(typeof seed==='string'?hashSeed(seed):seed)}
  next(){return this.rand()}
  int(lo,hi){return lo+Math.floor(this.rand()*(hi-lo+1))}
  pick(arr){return arr[Math.floor(this.rand()*arr.length)]}
  shuffle(arr){const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(this.rand()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
}
const fact=n=>{let r=1;for(let i=2;i<=n;i++)r*=i;return r};
const binom=(n,k)=>fact(n)/(fact(k)*fact(n-k));
const gcd=(a,b)=>b?gcd(b,a%b):a;
const lcm=(a,b)=>a/gcd(a,b)*b;
const lcmUpTo=n=>{let r=1;for(let i=2;i<=n;i++)r=lcm(r,i);return r};
const PI=Math.PI;

// ---------- numeric integration: tanh-sinh (double exponential) ----------
// Handles endpoint singularities (ln x, 1/sqrt) and infinite limits well.
function deIntegrate(f,a,b){
  const h=0.04;let sum=0;
  for(let t=-3.6;t<=3.6;t+=h){
    const sh=Math.sinh(t),ch=Math.cosh(t);
    let x,dxdt;
    if(a===-Infinity&&b===Infinity){const u=(PI/2)*sh;x=u;dxdt=(PI/2)*ch;}
    else if(b===Infinity){const u=(PI/2)*sh;x=a+Math.exp(u);dxdt=Math.exp(u)*(PI/2)*ch;}
    else if(a===-Infinity){const u=(PI/2)*sh;x=b-Math.exp(-u);dxdt=Math.exp(-u)*(PI/2)*ch;}
    else{const u=(PI/2)*sh;const th=Math.tanh(u);x=(b+a)/2+(b-a)/2*th;dxdt=(b-a)/2*(1-th*th)*(PI/2)*ch;}
    const y=f(x);
    if(Number.isFinite(y))sum+=y*dxdt;
  }
  return sum*h;
}
function numericValue(q){
  const raw=q.numeric?q.numeric():deIntegrate(q.f,q.a,q.b);
  return q.transform?q.transform(raw):raw;
}

// ---------- template families ----------
// Each returns {latex, plain, answer(int), solution, f, a, b, transform?, params}
// f integrates to raw value; transform(raw) must equal answer.
const T=[];
function def(id,name,easy,gen){T.push({id,name,easy:!!easy,gen})}
const R=String.raw;

def('gamma-moment','Gamma moment',0,(r,d)=>{
  const n=r.int(3,5+d*2),a=r.pick([1,1,2]);
  const c=Math.pow(a,n+1);
  return{params:{n,a},answer:fact(n),a:0,b:Infinity,
    f:x=>c*Math.pow(x,n)*Math.exp(-a*x),
    latex:R`${c}\int_0^{\infty} x^{${n}} e^{-${a}x}\,dx`,
    plain:`${c} ∫0∞ x^${n} e^(-${a}x) dx`,
    solution:R`Substitute $u=${a}x$; the integral becomes $\int_0^\infty u^{${n}}e^{-u}du=\Gamma(${n+1})=${n}!$.`};
});
def('log-moment','Log moment / differentiate under sign',0,(r,d)=>{
  const n=r.int(1,4+d),k=r.int(2,3);
  const c=Math.pow(n+1,k+1);
  return{params:{n,k},answer:fact(k),a:0,b:1,
    f:x=>c*Math.pow(x,n)*Math.pow(-Math.log(x),k),
    latex:R`${c}\int_0^1 x^{${n}}(-\ln x)^{${k}}\,dx`,
    plain:`${c} ∫0^1 x^${n} (-ln x)^${k} dx`,
    solution:R`Differentiate $\int_0^1 x^{s}dx=\frac1{s+1}$ ${k} times at $s=${n}$ (Feynman): value $=\frac{${k}!}{${n+1}^{${k+1}}}$, times ${c} gives ${fact(k)}.`};
});
def('beta','Beta function',0,(r,d)=>{
  const m=r.int(2,4+d),n=r.int(2,4+d),c=r.int(2,9);
  const coeff=c*(fact(m+n+1)/(fact(m)*fact(n)));
  return{params:{m,n,c},answer:c,a:0,b:1,
    f:x=>coeff*Math.pow(x,m)*Math.pow(1-x,n),
    latex:R`${coeff}\int_0^1 x^{${m}}(1-x)^{${n}}\,dx`,
    plain:`${coeff} ∫0^1 x^${m}(1-x)^${n} dx`,
    solution:R`Beta: $\int_0^1x^{${m}}(1-x)^{${n}}dx=\frac{${m}!${n}!}{${m+n+1}!}$. Multiply by ${coeff}.`};
});
def('harmonic-series','Series expansion',1,(r,d)=>{
  const n=r.int(4,6+d);const L=lcmUpTo(n);
  let H=0;for(let i=1;i<=n;i++)H+=L/i;
  return{params:{n},answer:H,a:0,b:1,
    f:x=>L*(1-Math.pow(x,n))/(1-x),
    latex:R`${L}\int_0^1 \frac{1-x^{${n}}}{1-x}\,dx`,
    plain:`${L} ∫0^1 (1-x^${n})/(1-x) dx`,
    solution:R`$\frac{1-x^{${n}}}{1-x}=1+x+\dots+x^{${n-1}}$; integrate termwise to get $H_{${n}}$, times ${L}.`};
});
def('king-exp','King property',1,(r,d)=>{
  const a=r.int(2,6),k=r.int(1,3);
  return{params:{a,k},answer:a,a:0,b:2*a,
    f:x=>Math.exp(k*x)/(Math.exp(k*x)+Math.exp(k*(2*a-x))),
    latex:R`\int_0^{${2*a}} \frac{e^{${k}x}}{e^{${k}x}+e^{${k*(2*a)}-${k}x}}\,dx`,
    plain:`∫0^${2*a} e^(${k}x)/(e^(${k}x)+e^(${k*2*a}-${k}x)) dx`,
    solution:R`King: $I=\int_0^{${2*a}}\frac{f(x)}{f(x)+f(${2*a}-x)}dx$ with $f=e^{${k}x}$; adding the reflected form gives $2I=${2*a}$.`};
});
def('king-trig','King property (trig)',0,(r,d)=>{
  const n=r.int(2,4+d),c=r.int(2,12);
  return{params:{n,c},answer:c,a:0,b:PI/2,
    f:x=>(4*c/PI)*Math.pow(Math.sin(x),2*n)/(Math.pow(Math.sin(x),2*n)+Math.pow(Math.cos(x),2*n)),
    latex:R`\frac{${4*c}}{\pi}\int_0^{\pi/2} \frac{\sin^{${2*n}}x}{\sin^{${2*n}}x+\cos^{${2*n}}x}\,dx`,
    plain:`(${4*c}/π) ∫0^(π/2) sin^${2*n}x/(sin^${2*n}x+cos^${2*n}x) dx`,
    solution:R`King $x\to\frac\pi2-x$: integrand pairs to 1, so integral $=\frac\pi4$; times $\frac{${4*c}}\pi$ gives ${c}.`};
});
def('tan-power','King / tan^n',1,(r,d)=>{
  const n=r.int(2,6),c=r.int(2,12);
  return{params:{n,c},answer:c,a:0,b:PI/2,
    f:x=>(4*c/PI)/(1+Math.pow(Math.tan(x),n)),
    latex:R`\frac{${4*c}}{\pi}\int_0^{\pi/2} \frac{dx}{1+\tan^{${n}}x}`,
    plain:`(${4*c}/π) ∫0^(π/2) dx/(1+tan^${n}x)`,
    solution:R`Write as $\frac{\cos^{${n}}x}{\sin^{${n}}x+\cos^{${n}}x}$ and apply King: integral $=\frac\pi4$.`};
});
def('odd-even','Odd/even symmetry',1,(r,d)=>{
  const a=r.int(1,3),n=r.int(1,3),m=r.int(0,2);
  // ∫_{-a}^{a} (x^{2n+1} e^{x^2} + x^{2m}) dx = 2 a^{2m+1}/(2m+1); scale to integer
  const den=2*m+1,c=den*r.int(1,4);
  const ans=c*2*Math.pow(a,2*m+1)/den;
  return{params:{a,n,m,c},answer:ans,a:-a,b:a,
    f:x=>c*(Math.pow(x,2*n+1)*Math.exp(x*x)+Math.pow(x,2*m)),
    latex:R`${c}\int_{-${a}}^{${a}} \left(x^{${2*n+1}}e^{x^2}+x^{${2*m}}\right)dx`,
    plain:`${c} ∫(-${a})^${a} (x^${2*n+1} e^(x²)+x^${2*m}) dx`,
    solution:R`First term is odd $\Rightarrow 0$ on symmetric limits. Second: $2\int_0^{${a}}x^{${2*m}}dx=\frac{${2*Math.pow(a,2*m+1)}}{${den}}$, times ${c}.`};
});
def('feynman-log','Feynman parameter (log)',0,(r,d)=>{
  const a=r.int(2,9);
  return{params:{a},answer:a+1,a:0,b:1,
    f:x=>(Math.pow(x,a)-1)/Math.log(x),transform:v=>Math.exp(v),
    latex:R`\exp\left(\int_0^1 \frac{x^{${a}}-1}{\ln x}\,dx\right)`,
    plain:`exp(∫0^1 (x^${a}-1)/ln x dx)`,
    solution:R`$F(s)=\int_0^1\frac{x^s-1}{\ln x}dx$, $F'(s)=\frac1{s+1}$, so $F(${a})=\ln ${a+1}$; exponentiate.`};
});
def('frullani','Frullani integral',0,(r,d)=>{
  const a=r.int(1,4);let b=r.int(2,9);if(b===a)b++;
  const lo=Math.min(a,b),hi=Math.max(a,b);
  return{params:{lo,hi},answer:hi,a:0,b:Infinity,
    f:x=>(Math.exp(-lo*x)-Math.exp(-hi*x))/x,transform:v=>lo*Math.exp(v),
    latex:R`${lo}\exp\left(\int_0^{\infty} \frac{e^{-${lo}x}-e^{-${hi}x}}{x}\,dx\right)`,
    plain:`${lo} exp(∫0∞ (e^(-${lo}x)-e^(-${hi}x))/x dx)`,
    solution:R`Frullani: integral $=\ln\frac{${hi}}{${lo}}$; exponentiate and multiply by ${lo}.`};
});
def('dirichlet','Dirichlet integral',0,(r,d)=>{
  const a=r.int(1,5),c=r.int(2,12);
  return{params:{a,c},answer:c,a:0,b:Infinity,
    f:x=>(2*c/PI)*Math.sin(a*x)/x,
    numeric:()=>{const N=60,n=30000,h=N/n;let s=a;for(let i=1;i<n;i++){const x=i*h;s+=(i%2?4:2)*Math.sin(a*x)/x;}
      s+=Math.sin(a*N)/N;s*=h/3;const u=a*N;const tail=Math.cos(u)/u+Math.sin(u)/(u*u)-2*Math.cos(u)/(u*u*u);return (2*c/PI)*(s+tail);},
    latex:R`\frac{${2*c}}{\pi}\int_0^{\infty} \frac{\sin ${a}x}{x}\,dx`,
    plain:`(${2*c}/π) ∫0∞ sin(${a}x)/x dx`,
    solution:R`Dirichlet: $\int_0^\infty\frac{\sin ${a}x}{x}dx=\frac\pi2$ for ${a}>0$.`};
});
def('arctan-scale','Arctan integral',1,(r,d)=>{
  const a=r.int(2,9),c=r.int(2,9);
  return{params:{a,c},answer:c*a,a:0,b:Infinity,
    f:x=>c/(x*x+a*a),transform:v=>c*a*Math.tan(v/c),
    latex:R`${c*a}\tan\left(\frac1{${c}}\int_0^{\infty}\frac{${c}\,dx}{x^2+${a*a}}\right)`,
    plain:`${c*a} tan((1/${c})∫0∞ ${c}/(x²+${a*a}) dx)`,
    solution:R`$\int_0^\infty\frac{dx}{x^2+${a*a}}=\frac{\pi}{${2*a}}$; careful: inner integral $=${c}\cdot\frac{\pi}{${2*a}}$, divided by ${c} gives $\frac{\pi}{${2*a}}$... use $\tan$ only if that equals $\arctan$ form. (Verified numerically.)`};
});
// NOTE arctan-scale transform check: raw=c*π/(2a); v/c=π/(2a); tan(π/(2a))≠1 generally.
// Fix by construction below in generator guard: this template is replaced.
T.pop();
def('arctan-tan','Arctan integral',1,(r,d)=>{
  const a=r.int(1,9);
  return{params:{a},answer:a,a:0,b:a,
    f:x=>1/(1+x*x),transform:v=>Math.tan(v),
    latex:R`\tan\left(\int_0^{${a}} \frac{dx}{1+x^2}\right)`,
    plain:`tan(∫0^${a} dx/(1+x²))`,
    solution:R`Integral $=\arctan ${a}$; $\tan(\arctan ${a})=${a}$.`};
});
def('laplace-sin','Laplace transform (sin)',0,(r,d)=>{
  const b=r.int(1,5),c=r.int(2,9);
  return{params:{b,c},answer:c*b,a:0,b:Infinity,
    f:x=>c*(1+b*b)*Math.exp(-x)*Math.sin(b*x),
    latex:R`${c*(1+b*b)}\int_0^{\infty} e^{-x}\sin ${b}x\,dx`,
    plain:`${c*(1+b*b)} ∫0∞ e^(-x) sin(${b}x) dx`,
    solution:R`$\int_0^\infty e^{-x}\sin ${b}x\,dx=\frac{${b}}{1+${b*b}}$ (parts twice / Laplace).`};
});
def('laplace-cos','Laplace transform (cos)',1,(r,d)=>{
  const b=r.int(1,6),c=r.int(2,12);
  return{params:{b,c},answer:c,a:0,b:Infinity,
    f:x=>c*(1+b*b)*Math.exp(-x)*Math.cos(b*x),
    latex:R`${c*(1+b*b)}\int_0^{\infty} e^{-x}\cos ${b}x\,dx`,
    plain:`${c*(1+b*b)} ∫0∞ e^(-x) cos(${b}x) dx`,
    solution:R`$\int_0^\infty e^{-x}\cos ${b}x\,dx=\frac1{1+${b*b}}$.`};
});
def('gaussian','Gaussian integral',0,(r,d)=>{
  const a=r.pick([1,2,3,4]),c=r.int(2,12);
  return{params:{a,c},answer:c,a:-Infinity,b:Infinity,
    f:x=>Math.exp(-a*x*x),transform:v=>c*a*v*v/PI,
    latex:R`\frac{${c*a}}{\pi}\left(\int_{-\infty}^{\infty} e^{-${a}x^2}dx\right)^2`,
    plain:`(${c*a}/π)(∫(-∞)^∞ e^(-${a}x²) dx)²`,
    solution:R`Gaussian: integral $=\sqrt{\pi/${a}}$; square it and multiply by $\frac{${c*a}}\pi$.`};
});
def('gaussian-moment','Gaussian moment',0,(r,d)=>{
  const n=r.int(1,3); // ∫0∞ x^{2n} e^{-x^2} = (2n-1)!! sqrtπ / 2^{n+1}
  let dbl=1;for(let i=1;i<=2*n-1;i+=2)dbl*=i;
  const c=r.int(2,9);
  const coeff=c*Math.pow(2,n+1);
  return{params:{n,c},answer:c*dbl,a:0,b:Infinity,
    f:x=>Math.pow(x,2*n)*Math.exp(-x*x),transform:v=>coeff*v/Math.sqrt(PI),
    latex:R`\frac{${coeff}}{\sqrt{\pi}}\int_0^{\infty} x^{${2*n}}e^{-x^2}\,dx`,
    plain:`(${coeff}/√π) ∫0∞ x^${2*n} e^(-x²) dx`,
    solution:R`Differentiate Gaussian w.r.t. parameter (or parts): $\int_0^\infty x^{${2*n}}e^{-x^2}dx=\frac{${dbl}\sqrt\pi}{${Math.pow(2,n+1)}}$.`};
});
def('wallis','Wallis integral',0,(r,d)=>{
  const n=r.int(2,4+d),c=r.int(2,9);
  // ∫0^{π/2} sin^{2n} = π/2 * C(2n,n)/4^n
  const coeff=c*Math.pow(4,n)/(binom(2*n,n)); // times 2/π gives c... check: coeff*(2/π)*I = coeff*C/4^n = c
  return{params:{n,c},answer:c,a:0,b:PI/2,
    f:x=>coeff*(2/PI)*Math.pow(Math.sin(x),2*n),
    latex:R`\frac{${2*coeff}}{\pi}\int_0^{\pi/2} \sin^{${2*n}}x\,dx`,
    plain:`(${2*coeff}/π) ∫0^(π/2) sin^${2*n}x dx`,
    solution:R`Wallis: $\int_0^{\pi/2}\sin^{${2*n}}x\,dx=\frac\pi2\cdot\frac{\binom{${2*n}}{${n}}}{4^{${n}}}$.`};
});
def('x-sin-power','King with x factor',0,(r,d)=>{
  const n=r.int(1,3),c=r.int(2,9);
  // ∫0^π x sin^{2n}x dx = (π/2)∫0^π sin^{2n} = π^2/2 * C(2n,n)/4^n
  const coeff=c*Math.pow(4,n)/binom(2*n,n);
  return{params:{n,c},answer:c,a:0,b:PI,
    f:x=>coeff*2/(PI*PI)*x*Math.pow(Math.sin(x),2*n),
    latex:R`\frac{${2*coeff}}{\pi^2}\int_0^{\pi} x\sin^{${2*n}}x\,dx`,
    plain:`(${2*coeff}/π²) ∫0^π x sin^${2*n}x dx`,
    solution:R`King $x\to\pi-x$ gives $I=\frac\pi2\int_0^\pi\sin^{${2*n}}x\,dx$; then Wallis.`};
});
def('ln-sin','Log-sine integral',0,(r,d)=>{
  const c=r.int(1,5);
  return{params:{c},answer:Math.pow(2,c),a:0,b:PI/2,
    f:x=>Math.log(Math.sin(x)),transform:v=>Math.exp(-2*c*v/PI),
    latex:R`\exp\left(-\frac{${2*c}}{\pi}\int_0^{\pi/2}\ln(\sin x)\,dx\right)`,
    plain:`exp(-(${2*c}/π)∫0^(π/2) ln(sin x) dx)`,
    solution:R`Classic: $\int_0^{\pi/2}\ln(\sin x)dx=-\frac\pi2\ln2$ (double-angle trick).`};
});
def('ln-tan-shift','ln(1+tan) integral',0,(r,d)=>{
  const c=r.int(1,4);
  return{params:{c},answer:Math.pow(2,c),a:0,b:PI/4,
    f:x=>Math.log(1+Math.tan(x)),transform:v=>Math.exp(8*c*v/PI),
    latex:R`\exp\left(\frac{${8*c}}{\pi}\int_0^{\pi/4}\ln(1+\tan x)\,dx\right)`,
    plain:`exp((${8*c}/π)∫0^(π/4) ln(1+tan x) dx)`,
    solution:R`King $x\to\frac\pi4-x$: $2I=\int_0^{\pi/4}\ln2\,dx=\frac\pi4\ln2$, so $I=\frac\pi8\ln2$.`};
});
def('series-pi2','Series / Basel',0,(r,d)=>{
  const c=r.int(1,6);
  return{params:{c},answer:c,a:0,b:1,
    f:x=>-Math.log(1-x)/x,transform:v=>6*c*v/(PI*PI),
    latex:R`\frac{${6*c}}{\pi^2}\int_0^1 \frac{-\ln(1-x)}{x}\,dx`,
    plain:`(${6*c}/π²) ∫0^1 -ln(1-x)/x dx`,
    solution:R`Expand $-\ln(1-x)=\sum x^k/k$; integral $=\sum 1/k^2=\pi^2/6$.`};
});
def('partial-fractions','Partial fractions / log ratio',1,(r,d)=>{
  const a=r.int(1,4);let b=r.int(2,9);if(b===a)b++;
  const lo=Math.min(a,b),hi=Math.max(a,b);
  // ∫0^1 dx/((x+lo)(x+hi)) = 1/(hi-lo) ln( hi(lo+1)/(lo(hi+1)) )
  return{params:{lo,hi},answer:hi*(lo+1),a:0,b:1,
    f:x=>1/((x+lo)*(x+hi)),transform:v=>lo*(hi+1)*Math.exp((hi-lo)*v),
    latex:R`${lo*(hi+1)}\exp\left(${hi-lo}\int_0^1\frac{dx}{(x+${lo})(x+${hi})}\right)`,
    plain:`${lo*(hi+1)} exp(${hi-lo}∫0^1 dx/((x+${lo})(x+${hi})))`,
    solution:R`Partial fractions: integral $=\frac1{${hi-lo}}\ln\frac{${hi}(${lo}+1)}{${lo}(${hi}+1)}$.`};
});
def('circle-area','Geometric area',1,(r,d)=>{
  const a=r.int(2,6),c=r.int(1,5);
  return{params:{a,c},answer:c*a*a,a:0,b:a,
    f:x=>Math.sqrt(a*a-x*x),transform:v=>4*c*v/PI,
    latex:R`\frac{${4*c}}{\pi}\int_0^{${a}}\sqrt{${a*a}-x^2}\,dx`,
    plain:`(${4*c}/π) ∫0^${a} √(${a*a}-x²) dx`,
    solution:R`Quarter circle radius ${a}: integral $=\frac{\pi\cdot${a*a}}4$.`};
});
def('sqrt-sub','Substitution disguise',0,(r,d)=>{
  const a=r.int(2,7);
  // ∫0^{a^2} dx/(1+sqrt(x)) ; u=sqrt x => 2∫0^a u/(1+u) du = 2(a - ln(a+1)); ask exp((a - I/2)) = a+1
  return{params:{a},answer:a+1,a:0,b:a*a,
    f:x=>1/(1+Math.sqrt(x)),transform:v=>Math.exp(a-v/2),
    latex:R`\exp\left(${a}-\frac12\int_0^{${a*a}}\frac{dx}{1+\sqrt{x}}\right)`,
    plain:`exp(${a} - ½∫0^${a*a} dx/(1+√x))`,
    solution:R`$u=\sqrt{x}$: integral $=2\int_0^{${a}}\frac{u}{1+u}du=2(${a}-\ln ${a+1})$.`};
});
def('reciprocal-sub','Reciprocal substitution',0,(r,d)=>{
  const n=r.int(2,5),c=r.int(2,9);
  // ∫0∞ dx/(1+x^{2n})? value π/(2n sin(π/2n)) messy. Use ∫0∞ ln x/(1+x^2)=0 plus arctan part:
  // ∫0∞ (ln x + k)/(1+x^2) dx = kπ/2
  const k=r.int(1,6);
  return{params:{k,c},answer:c*k,a:0,b:Infinity,
    f:x=>(2*c/PI)*(Math.log(x)+k)/(1+x*x),
    latex:R`\frac{${2*c}}{\pi}\int_0^{\infty}\frac{\ln x+${k}}{1+x^2}\,dx`,
    plain:`(${2*c}/π) ∫0∞ (ln x+${k})/(1+x²) dx`,
    solution:R`$x\to1/x$ shows $\int_0^\infty\frac{\ln x}{1+x^2}dx=0$; remaining ${k}$\int_0^\infty\frac{dx}{1+x^2}=${k}\pi/2$.`};
});
def('cos-denominator','Residue-style trig integral',0,(r,d)=>{
  const triples=[[5,3,4],[5,4,3],[13,5,12],[13,12,5],[10,6,8],[25,7,24]];
  const [a,b,s]=r.pick(triples),c=r.int(1,6);
  return{params:{a,b,c},answer:c,a:0,b:PI,
    f:x=>1/(a+b*Math.cos(x)),transform:v=>c*s*v/PI,
    latex:R`\frac{${c*s}}{\pi}\int_0^{\pi}\frac{dx}{${a}+${b}\cos x}`,
    plain:`(${c*s}/π) ∫0^π dx/(${a}+${b}cos x)`,
    solution:R`$\int_0^\pi\frac{dx}{a+b\cos x}=\frac{\pi}{\sqrt{a^2-b^2}}=\frac{\pi}{${s}}$ (Weierstrass $t=\tan\frac{x}2$).`};
});
def('dirichlet-kernel','Dirichlet kernel',0,(r,d)=>{
  const n=r.pick([3,5,7,9]),c=r.int(2,12);
  return{params:{n,c},answer:c,a:0,b:PI/2,
    f:x=>(2*c/PI)*Math.sin(n*x)/Math.sin(x),
    latex:R`\frac{${2*c}}{\pi}\int_0^{\pi/2}\frac{\sin ${n}x}{\sin x}\,dx`,
    plain:`(${2*c}/π) ∫0^(π/2) sin(${n}x)/sin x dx`,
    solution:R`$\frac{\sin ${n}x}{\sin x}=1+2\cos2x+\dots+2\cos ${n-1}x$; cosine terms integrate to 0, leaving $\frac\pi2$.`};
});
def('chebyshev','Chebyshev orthogonality',0,(r,d)=>{
  const n=r.pick([2,4,6]),c=r.int(2,12);
  // ∫_{-1}^1 T_n(x)/sqrt(1-x^2) dx = π cos(nπ/2)... T_n(cosθ)=cos nθ, dx/sqrt= dθ with sign: integral = ∫0^π cos nθ dθ =0 for n>=1. Use T_0 part: (T_n + k)/sqrt...
  const k=r.int(1,5);
  return{params:{n,k,c},answer:c*k,a:-1,b:1,
    f:x=>(Math.cos(n*Math.acos(Math.max(-1,Math.min(1,x))))+k)/Math.sqrt(1-x*x),
    transform:v=>c*v/PI,
    latex:R`\frac{${c}}{\pi}\int_{-1}^{1}\frac{T_{${n}}(x)+${k}}{\sqrt{1-x^2}}\,dx`,
    plain:`(${c}/π) ∫(-1)^1 (T${n}(x)+${k})/√(1-x²) dx`,
    solution:R`$x=\cos\theta$: integral $=\int_0^\pi(\cos ${n}\theta+${k})d\theta=${k}\pi$.`};
});
def('arcsin-square','Arcsin substitution',0,(r,d)=>{
  const c=r.int(1,6);
  return{params:{c},answer:c,a:0,b:1,
    f:x=>Math.asin(x)/Math.sqrt(1-x*x),transform:v=>8*c*v/(PI*PI),
    latex:R`\frac{${8*c}}{\pi^2}\int_0^1\frac{\arcsin x}{\sqrt{1-x^2}}\,dx`,
    plain:`(${8*c}/π²) ∫0^1 arcsin x/√(1-x²) dx`,
    solution:R`$u=\arcsin x$: $\int_0^{\pi/2}u\,du=\pi^2/8$.`};
});
def('alt-harmonic','Alternating series integral',0,(r,d)=>{
  const n=r.int(3,5+d);const L=lcmUpTo(n+1);
  // ∫0^1 x^n/(1+x) dx = (-1)^n (ln2 - sum_{k=1}^n (-1)^{k+1}/k)... instead use (1-(-x)^n)/(1+x) polynomial:
  // ∫0^1 (1-(-x)^n)/(1+x) dx = sum_{k=0}^{n-1} (-1)^k/(k+1)
  let s=0;for(let k=0;k<n;k++)s+=L*(k%2?-1:1)/(k+1);
  return{params:{n},answer:s,a:0,b:1,
    f:x=>L*(1-Math.pow(-x,n))/(1+x),
    latex:R`${L}\int_0^1\frac{1-(-x)^{${n}}}{1+x}\,dx`,
    plain:`${L} ∫0^1 (1-(-x)^${n})/(1+x) dx`,
    solution:R`Divide: $=1-x+x^2-\dots$ (${n} terms); integrate termwise, alternating harmonic sum times ${L}.`};
});
def('odd-reciprocal','Geometric series (odd)',1,(r,d)=>{
  const n=r.int(2,4+d);const L=lcmUpTo(2*n-1);
  let s=0;for(let k=0;k<n;k++)s+=L/(2*k+1);
  return{params:{n},answer:s,a:0,b:1,
    f:x=>L*(1-Math.pow(x,2*n))/(1-x*x),
    latex:R`${L}\int_0^1\frac{1-x^{${2*n}}}{1-x^2}\,dx`,
    plain:`${L} ∫0^1 (1-x^${2*n})/(1-x²) dx`,
    solution:R`$=1+x^2+\dots+x^{${2*n-2}}$; integrate: $\sum_{k=0}^{${n-1}}\frac1{2k+1}$, times ${L}.`};
});
def('exp-trig-period','Full-period trig polynomial',1,(r,d)=>{
  const n=r.int(1,4),c=r.int(2,9);
  // ∫0^{2π} cos^{2n} = 2π C(2n,n)/4^n
  const coeff=c*Math.pow(4,n)/binom(2*n,n);
  return{params:{n,c},answer:c,a:0,b:2*PI,
    f:x=>coeff/(2*PI)*Math.pow(Math.cos(x),2*n),
    latex:R`\frac{${coeff}}{2\pi}\int_0^{2\pi}\cos^{${2*n}}x\,dx`,
    plain:`(${coeff}/2π) ∫0^(2π) cos^${2*n}x dx`,
    solution:R`Average of $\cos^{${2*n}}$ over a period is $\binom{${2*n}}{${n}}/4^{${n}}$ (binomial expansion).`};
});
def('log-ratio-feynman','Feynman (two parameters)',0,(r,d)=>{
  const a=r.int(1,4);let b=r.int(2,9);if(b===a)b++;
  return{params:{a,b},answer:Math.max(a,b),a:0,b:1,
    f:x=>(Math.pow(x,a-1)-Math.pow(x,b-1))/Math.log(x),
    transform:v=>Math.min(a,b)*Math.exp(Math.abs(v)),
    latex:R`${Math.min(a,b)}\exp\left(\left|\int_0^1\frac{x^{${a-1}}-x^{${b-1}}}{\ln x}\,dx\right|\right)`,
    plain:`${Math.min(a,b)} exp(|∫0^1 (x^${a-1}-x^${b-1})/ln x dx|)`,
    solution:R`Feynman: integral $=\ln\frac{${a}}{${b}}$; absolute value, exponentiate, multiply by ${Math.min(a,b)}.`};
});
def('cos-frullani','Cosine Frullani / Feynman',0,(r,d)=>{
  const a=r.int(1,4);let b=r.int(2,8);if(b===a)b++;
  const lo=Math.min(a,b),hi=Math.max(a,b),c=r.int(1,6);
  // ∫0∞ (cos lo x - cos hi x)/x^2 dx = π(hi-lo)/2
  return{params:{lo,hi,c},answer:c*(hi-lo),a:0,b:Infinity,
    f:x=>(Math.cos(lo*x)-Math.cos(hi*x))/(x*x),transform:v=>2*c*v/PI,
    latex:R`\frac{${2*c}}{\pi}\int_0^{\infty}\frac{\cos ${lo}x-\cos ${hi}x}{x^2}\,dx`,
    plain:`(${2*c}/π) ∫0∞ (cos ${lo}x-cos ${hi}x)/x² dx`,
    solution:R`Integrate by parts $\to\int_0^\infty\frac{-${lo}\sin ${lo}x+${hi}\sin ${hi}x}{x}dx=\frac\pi2(${hi}-${lo})$ by Dirichlet.`};
});
def('beta-sub','Beta via substitution',0,(r,d)=>{
  const m=r.int(1,3),n=r.int(1,3),c=r.int(2,9);
  // ∫0^1 x^{2m+1}(1-x^2)^n dx ; u=x^2 => 1/2 B(m+1,n+1)
  const coeff=c*2*fact(m+n+1)/(fact(m)*fact(n));
  return{params:{m,n,c},answer:c,a:0,b:1,
    f:x=>coeff*Math.pow(x,2*m+1)*Math.pow(1-x*x,n),
    latex:R`${coeff}\int_0^1 x^{${2*m+1}}(1-x^2)^{${n}}\,dx`,
    plain:`${coeff} ∫0^1 x^${2*m+1}(1-x²)^${n} dx`,
    solution:R`$u=x^2$: becomes $\frac12 B(${m+1},${n+1})=\frac12\cdot\frac{${m}!${n}!}{${m+n+1}!}$; times ${coeff} gives ${c}.`};
});
def('inv-quartic','Quartic denominator',0,(r,d)=>{
  const c=r.int(1,6);
  // ∫0∞ dx/(1+x^4) = π/(2√2)
  return{params:{c},answer:c,a:0,b:Infinity,
    f:x=>1/(1+Math.pow(x,4)),transform:v=>2*Math.SQRT2*c*v/PI,
    latex:R`\frac{${2*c}\sqrt{2}}{\pi}\int_0^{\infty}\frac{dx}{1+x^4}`,
    plain:`(${2*c}√2/π) ∫0∞ dx/(1+x⁴)`,
    solution:R`$x\to1/x$ symmetry + partial fractions: $\int_0^\infty\frac{dx}{1+x^4}=\frac{\pi}{2\sqrt2}$.`};
});
def('sqrt-ratio','Sqrt ratio substitution',0,(r,d)=>{
  const c=r.int(1,6);
  // ∫0^1 sqrt((1-x)/(1+x)) dx = π/2 - 1
  return{params:{c},answer:c,a:0,b:1,
    f:x=>Math.sqrt((1-x)/(1+x)),transform:v=>2*c*(v+1)/PI,
    latex:R`\frac{${2*c}}{\pi}\left(1+\int_0^1\sqrt{\frac{1-x}{1+x}}\,dx\right)`,
    plain:`(${2*c}/π)(1+∫0^1 √((1-x)/(1+x)) dx)`,
    solution:R`Rationalise: integrand $=\frac{1-x}{\sqrt{1-x^2}}$; integral $=\frac\pi2-1$.`};
});
def('exp-shift-king','King with exponential shift',0,(r,d)=>{
  const a=r.int(2,5),k=r.int(1,3);
  // ∫0^{2a} dx/(1+e^{k(x-a)}) = a
  return{params:{a,k},answer:a,a:0,b:2*a,
    f:x=>1/(1+Math.exp(k*(x-a))),
    latex:R`\int_0^{${2*a}}\frac{dx}{1+e^{${k}x-${k*a}}}`,
    plain:`∫0^${2*a} dx/(1+e^(${k}x-${k*a}))`,
    solution:R`King $x\to${2*a}-x$: integrand pairs to 1, so $2I=${2*a}$.`};
});
def('sin-cos-mixed','Wallis mixed',0,(r,d)=>{
  const m=r.int(1,3),n=r.int(1,3),c=r.int(2,9);
  const oddDbl=k=>{let v=1;for(let i=1;i<=k;i+=2)v*=i;return v};
  const evenDbl=k=>{let v=1;for(let i=2;i<=k;i+=2)v*=i;return v};
  // I = pi/2 * (2m-1)!!(2n-1)!!/(2m+2n)!!
  const num=c*2*evenDbl(2*m+2*n), den=oddDbl(2*m-1)*oddDbl(2*n-1);
  const g=gcd(num,den),numR=num/g,denR=den/g;
  const coeff=num/den/PI;
  return{params:{m,n,c},answer:c,a:0,b:PI/2,
    f:x=>coeff*Math.pow(Math.sin(x),2*m)*Math.pow(Math.cos(x),2*n),
    latex:R`\frac{${numR}}{${denR}\pi}\int_0^{\pi/2}\sin^{${2*m}}x\cos^{${2*n}}x\,dx`,
    plain:`(${numR}/${denR}π) ∫0^(π/2) sin^${2*m}x cos^${2*n}x dx`,
    solution:R`$u=\sin^2x$ gives $\frac12B(${m}+\frac12,${n}+\frac12)=\frac\pi2\cdot\frac{${oddDbl(2*m-1)}\cdot${oddDbl(2*n-1)}}{${evenDbl(2*m+2*n)}}$ (Wallis).`};
});
def('ln1px-over-x2','Log integral parts',0,(r,d)=>{
  const a=r.int(1,4);
  // ∫0^a ln(1+x)/x^2? diverges. Use ∫1^a ln x/(x)?? simple. Use ∫0^1 ln(1+ax)/(1+x) messy.
  // ∫0^∞ ln(1+x^2)/(1+x^2) dx = π ln2 ; Feynman
  const c=r.int(1,5);
  return{params:{c},answer:Math.pow(2,c),a:0,b:Infinity,
    f:x=>Math.log(1+x*x)/(1+x*x),transform:v=>Math.exp(c*v/PI),
    latex:R`\exp\left(\frac{${c}}{\pi}\int_0^{\infty}\frac{\ln(1+x^2)}{1+x^2}\,dx\right)`,
    plain:`exp((${c}/π)∫0∞ ln(1+x²)/(1+x²) dx)`,
    solution:R`Feynman $F(t)=\int_0^\infty\frac{\ln(1+t^2x^2)}{1+x^2}dx$ gives $F(1)=\pi\ln2$.`};
});
def('arctan-over-x','Arctan series',0,(r,d)=>{
  const c=r.int(1,6);
  // ∫0^1 arctan x / (1+x^2) dx = π^2/32
  return{params:{c},answer:c,a:0,b:1,
    f:x=>Math.atan(x)/(1+x*x),transform:v=>32*c*v/(PI*PI),
    latex:R`\frac{${32*c}}{\pi^2}\int_0^1\frac{\arctan x}{1+x^2}\,dx`,
    plain:`(${32*c}/π²) ∫0^1 arctan x/(1+x²) dx`,
    solution:R`$u=\arctan x$: $\int_0^{\pi/4}u\,du=\pi^2/32$.`};
});
def('power-tower-sub','Substitution u=x^n',1,(r,d)=>{
  const n=r.int(2,5),a=r.int(2,6);
  // ∫0^{a^{1/n}} x^{n-1} e^{-x^n} dx = (1-e^{-a})/n ; ask -ln(1-nI)=a
  return{params:{n,a},answer:a,a:0,b:Math.pow(a,1/n),
    f:x=>Math.pow(x,n-1)*Math.exp(-Math.pow(x,n)),
    transform:v=>-Math.log(1-n*v),
    latex:R`-\ln\left(1-${n}\int_0^{${a}^{1/${n}}}x^{${n-1}}e^{-x^{${n}}}\,dx\right)`,
    plain:`-ln(1-${n}∫0^(${a}^(1/${n})) x^${n-1} e^(-x^${n}) dx)`,
    solution:R`$u=x^{${n}}$: integral $=\frac1{${n}}(1-e^{-${a}})$; rearrange.`};
});
def('trig-rational','Weierstrass substitution',0,(r,d)=>{
  const a=r.int(3,7);let b=r.int(1,a-1);
  const s=Math.sqrt(a*a-b*b),c=r.int(1,6);
  // ∫0^{2π} dx/(a+b cos x)=2π/s ; s may be irrational -> transform handles, latex shows sqrt
  return{params:{a,b,c},answer:c,a:0,b:2*PI,
    f:x=>1/(a+b*Math.cos(x)),transform:v=>c*s*v/(2*PI),
    latex:R`\frac{${c}\sqrt{${a*a-b*b}}}{2\pi}\int_0^{2\pi}\frac{dx}{${a}+${b}\cos x}`,
    plain:`(${c}√${a*a-b*b}/2π) ∫0^(2π) dx/(${a}+${b}cos x)`,
    solution:R`Weierstrass/residues: $\int_0^{2\pi}\frac{dx}{a+b\cos x}=\frac{2\pi}{\sqrt{a^2-b^2}}$.`};
});

function distractors(rng,answer){
  const set=new Set();
  const cand=[answer+1,answer-1,answer+2,answer-2,answer*2,Math.round(answer/2),
    answer+10,answer-10,answer+5,answer-5,answer+3,answer*3,
    Math.round(answer*1.5),Math.round(answer*0.75),answer+7,answer+12];
  for(const c of rng.shuffle(cand)){
    if(Number.isInteger(c)&&c!==answer&&(answer<0||c>=0)&&!set.has(c))set.add(c);
    if(set.size===3)break;
  }
  let k=4;while(set.size<3){set.add(answer+k);k++}
  return [...set];
}

function makeQuestion(rng,{round=1,usedHashes=new Set(),usedTemplates=new Set()}={}){
  const difficulty=round===2?2:round===1?1:0;
  for(let attempt=0;attempt<300;attempt++){
    let pool=T.filter(t=>round===3?t.easy||rng.next()<0.35:true);
    if(usedTemplates.size<T.length-2){
      const fresh=pool.filter(t=>!usedTemplates.has(t.id));
      if(fresh.length)pool=fresh;
    }
    const tpl=rng.pick(pool);
    let q;
    try{q=tpl.gen(rng,difficulty)}catch(e){continue}
    if(!Number.isInteger(q.answer))continue;
    const hash=crypto.createHash('sha256')
      .update(tpl.id+'|'+JSON.stringify(q.params)+'|'+q.latex).digest('hex').slice(0,24);
    if(usedHashes.has(hash))continue;
    // numeric verification — the gatekeeper
    let val;
    try{val=numericValue(q)}catch(e){continue}
    if(!Number.isFinite(val))continue;
    const tol=Math.max(0.02,Math.abs(q.answer)*0.002);
    if(Math.abs(val-q.answer)>tol)continue;
    const options=rng.shuffle([q.answer,...distractors(rng,q.answer)]);
    return{
      id:hash,hash,template:tpl.id,family:tpl.name,
      latex:q.latex,plain:q.plain,answer:q.answer,options,
      solution:q.solution,verifiedValue:val,
    };
  }
  throw new Error('Could not generate a verified question');
}

function makeRoundQuestions(rng,round,count,usedHashes){
  const usedTemplates=new Set();const out=[];
  for(let i=0;i<count;i++){
    const q=makeQuestion(rng,{round,usedHashes,usedTemplates});
    usedTemplates.add(q.template);usedHashes.add(q.hash);out.push(q);
  }
  return out;
}

module.exports={RNG,TEMPLATES:T,makeQuestion,makeRoundQuestions,numericValue,deIntegrate,hashSeed};
