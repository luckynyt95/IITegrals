'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {RNG,makeQuestion,makeRoundQuestions}=require('./lib/questions');

const PORT=process.env.PORT||3000;
const DATA_FILE=process.env.DATA_FILE||path.join(__dirname,'data','db.json');
const BLOB_TOKEN=process.env.BLOB_READ_WRITE_TOKEN||'';
const ADMIN_USERNAME=(process.env.ADMIN_USERNAME||'').toLowerCase();
const DEMO_FAST=process.env.DEMO_FAST==='1';

// ---------------- persistence ----------------
let db=null,saveTimer=null,blobUrl=null;
function emptyDb(){return{users:{},sessions:{},contests:[],usedHashes:{},practice:{},seq:1}}
async function blobFetch(url,opts={}){
  return fetch(url,{...opts,headers:{Authorization:`Bearer ${BLOB_TOKEN}`,'x-api-version':'7',...(opts.headers||{})}});
}
async function loadDb(){
  if(BLOB_TOKEN){
    try{
      const r=await blobFetch('https://blob.vercel-storage.com/?prefix=iitegrals-db.json');
      const j=await r.json();
      const blob=(j.blobs||[]).find(b=>b.pathname==='iitegrals-db.json');
      if(blob){blobUrl=blob.url;const rr=await fetch(blob.url);db=await rr.json();return;}
    }catch(e){console.error('Blob load failed, starting empty:',e.message)}
    db=emptyDb();return;
  }
  try{db=JSON.parse(fs.readFileSync(DATA_FILE,'utf8'))}
  catch(e){db=emptyDb()}
}
function save(){
  if(BLOB_TOKEN){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(async()=>{
      try{
        const r=await blobFetch('https://blob.vercel-storage.com/iitegrals-db.json',{
          method:'PUT',body:JSON.stringify(db),
          headers:{'content-type':'application/json','x-add-random-suffix':'0','x-allow-overwrite':'1'}});
        const j=await r.json();if(j.url)blobUrl=j.url;
      }catch(e){console.error('Blob save failed:',e.message)}
    },150);
    return;
  }
  fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true});
  const tmp=DATA_FILE+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(db));
  fs.renameSync(tmp,DATA_FILE);
}

// ---------------- helpers ----------------
const now=()=>Date.now();
const uid=p=>p+(db.seq++)+'_'+crypto.randomBytes(4).toString('hex');
function badge(rating){
  if(rating>=2400)return{name:'Grandmaster',color:'#ff3b30'};
  if(rating>=2100)return{name:'Master',color:'#ff9500'};
  if(rating>=1900)return{name:'Candidate Master',color:'#af52de'};
  if(rating>=1700)return{name:'Expert',color:'#0a84ff'};
  if(rating>=1500)return{name:'Specialist',color:'#32d6e0'};
  if(rating>=1300)return{name:'Pupil',color:'#30d158'};
  return{name:'Newbie',color:'#9aa0a6'};
}
function publicUser(u){
  if(!u)return null;
  return{id:u.id,username:u.username,rating:u.rating,badge:badge(u.rating),
    contestsPlayed:u.history.length,isAdmin:isAdmin(u),history:u.history.slice(-20).reverse()};
}
function isAdmin(u){
  if(!u)return false;
  if(ADMIN_USERNAME)return u.username.toLowerCase()===ADMIN_USERNAME;
  const first=Object.values(db.users).sort((a,b)=>a.created-b.created)[0];
  return first&&first.id===u.id;
}
function hashPass(pass,salt){return crypto.scryptSync(pass,salt,32).toString('hex')}
function scoreFor(elapsedSec){
  if(elapsedSec<=10)return 100;
  return Math.max(20,Math.round(100-(elapsedSec-10)));
}
const RATING_FLOOR=800;
// Rating delta by final rank: ONE smooth monotonic curve, log-interpolated
// (in log(rank)) through anchor points, rounded half away from zero.
// Top 30 always positive, rank 31+ always negative, beyond 500 = -40.
// No band jumps: biggest step is 16 at the very top (1st->2nd), tapering
// to 1-3 per rank after that. In a field of <=30 nobody loses.
const RATING_ANCHORS=[[1,80],[2,64],[3,52],[4,43],[5,36],[6,30],[7,25],
  [8,21],[12,14],[16,10],[20,7],[24,5],[30,2],[31,-1],[40,-8],[60,-16],
  [100,-24],[200,-32],[500,-40]];
function ratingBaseFor(rank){
  if(rank<=1)return 80;
  if(rank>=500)return -40;
  for(let i=0;i<RATING_ANCHORS.length-1;i++){
    const[x1,y1]=RATING_ANCHORS[i],[x2,y2]=RATING_ANCHORS[i+1];
    if(rank>=x1&&rank<=x2){
      const f=(Math.log(rank)-Math.log(x1))/(Math.log(x2)-Math.log(x1));
      const v=y1+f*(y2-y1);
      return Math.sign(v)*Math.round(Math.abs(v));
    }
  }
  return -40;
}
// Field-strength adjustment: compares pre-contest rating with the average
// of all other participants; beating a stronger field gains more / loses
// less. Small (±10 max) and sign-clamped: rank<=30 delta>=+1, rank>30 <=-1.
function ratingDeltaFor(rank,elimRound,playerRating,avgOpponentRating){
  const adj=Math.max(-10,Math.min(10,
    Math.round((avgOpponentRating-playerRating)/25)));
  let delta=ratingBaseFor(rank)+adj;
  if(rank<=30)delta=Math.max(1,delta);
  else delta=Math.min(-1,delta);
  return delta;
}
function applyRating(preRating,rawDelta){
  const rating=Math.max(RATING_FLOOR,preRating+rawDelta);
  return{rating,delta:rating-preRating}; // floor may soften a loss
}

// ---------------- contest engine ----------------
function timings(c){
  if(c.demo)return DEMO_FAST?{q:0.9,reveal:0.35,break:0.8}:{q:12,reveal:4,break:8};
  return{q:90,reveal:8,break:300};
}
function roundQuestions(c,r){return c.questions[r]||[]}
function phaseAt(c,t){
  // returns {phase, round, qIndex, phaseEndsAt, phaseStartedAt}
  if(c.status==='cancelled')return{phase:'cancelled'};
  if(t<c.startAt)return{phase:'lobby',phaseEndsAt:c.startAt};
  const {q,reveal,break:brk}=timings(c);
  let cur=c.startAt;
  const rounds=[{r:1,n:10},{r:2,n:10},{r:3,n:5}];
  for(let ri=0;ri<rounds.length;ri++){
    const{r,n}=rounds[ri];
    for(let i=0;i<n;i++){
      const qEnd=cur+q*1000;
      if(t<qEnd)return{phase:'question',round:r,qIndex:i,phaseStartedAt:cur,phaseEndsAt:qEnd};
      const rEnd=qEnd+reveal*1000;
      if(t<rEnd)return{phase:'reveal',round:r,qIndex:i,phaseStartedAt:qEnd,phaseEndsAt:rEnd};
      cur=rEnd;
    }
    if(ri<2){
      const bEnd=cur+brk*1000;
      if(t<bEnd)return{phase:'break',round:r,nextRound:r+1,phaseStartedAt:cur,phaseEndsAt:bEnd};
      cur=bEnd;
    }
  }
  return{phase:'finished',phaseStartedAt:cur};
}
function playerRoundStats(c,p,r){
  let score=0,time=0,correct=0,answered=0;
  for(let i=0;i<roundQuestions(c,r).length;i++){
    const a=p.answers[r+'-'+i];
    if(a){answered++;score+=a.points;time+=a.elapsed;if(a.correct)correct++;}
  }
  return{score,time,correct,answered};
}
function standings(c,r){
  const rows=Object.values(c.players).map(p=>{
    const s=playerRoundStats(c,p,r);
    const u=db.users[p.userId];
    return{userId:p.userId,username:p.username,isBot:!!p.isBot,
      rating:u?u.rating:null,badge:u?badge(u.rating):null,
      score:s.score,time:Math.round(s.time*10)/10,correct:s.correct,answered:s.answered,
      joinedAt:p.joinedAt};
  });
  rows.sort((a,b)=>b.score-a.score||a.time-b.time||a.joinedAt-b.joinedAt);
  rows.forEach((row,i)=>row.rank=i+1);
  return rows;
}
function eligibleIds(c,r){
  if(r===1)return new Set(Object.keys(c.players));
  const prev=standings(c,r-1);
  const cut=r===2?16:8;
  return new Set(prev.slice(0,cut).map(x=>x.userId));
}
function finalStandings(c){
  // Ranked by round 3, then round 2, then round 1 (for those eliminated earlier, by elimination round)
  const r3=standings(c,3),r2=standings(c,2),r1=standings(c,1);
  const elig3=eligibleIds(c,3),elig2=eligibleIds(c,2);
  const out=[];
  for(const row of r3)if(elig3.has(row.userId))out.push({...row,elimRound:3});
  for(const row of r2)if(elig2.has(row.userId)&&!elig3.has(row.userId))out.push({...row,elimRound:2});
  for(const row of r1)if(!elig2.has(row.userId))out.push({...row,elimRound:1});
  out.forEach((row,i)=>row.rank=i+1);
  return out;
}
const BOT_NAMES=['IntegralQueen','dx_dy','KingProperty','FeynmanFan','BetaBandit','WallisWall','ln2_larry','GammaRay','SubstitutionSam','PartialFrac','TrigTrickster','EulerId','SeriesSniper','GaussianGal','ArctanArchie','Mueller','CauchyCat','RiemannRex','TaylorSwiftMath','LaplaceLad'];
function addBots(c,count){
  const rng=new RNG(c.id+'bots');
  for(let i=0;i<count;i++){
    const id='bot-'+i;
    c.players[id]={userId:id,username:BOT_NAMES[i%BOT_NAMES.length]+(i>=BOT_NAMES.length?i:''),
      isBot:true,skill:0.35+rng.next()*0.55,joinedAt:c.startAt-60000+i,answers:{}};
  }
}
function materializeBots(c,t){
  const ph=phaseAt(c,t);
  if(ph.phase!=='question'&&ph.phase!=='reveal'&&ph.phase!=='break'&&ph.phase!=='finished')return;
  const rng=new RNG(c.id+'botanswers');
  // deterministic per (bot,round,q): regenerate decisions in fixed order
  const decisions={};
  for(const p of Object.values(c.players)){
    if(!p.isBot)continue;
    for(let r=1;r<=3;r++)for(let i=0;i<roundQuestions(c,r).length;i++){
      const willAnswer=rng.next()<0.92;
      const correct=rng.next()<(p.skill||0.5);
      const elapsed=3+rng.next()*70;
      decisions[p.userId+'-'+r+'-'+i]={willAnswer,correct,elapsed};
    }
  }
  const uptoRound=ph.phase==='finished'?3:(ph.round||1);
  for(const p of Object.values(c.players)){
    if(!p.isBot)continue;
    for(let r=1;r<=uptoRound;r++){
      if(!eligibleIds(c,r).has(p.userId))continue;
      const n=roundQuestions(c,r).length;
      const uptoQ=(r<uptoRound||ph.phase==='break'||ph.phase==='finished')?n-1:ph.qIndex;
      for(let i=0;i<=uptoQ;i++){
        const key=r+'-'+i;
        if(p.answers[key])continue;
        // only materialize if question phase has started
        const d=decisions[p.userId+'-'+r+'-'+i];
        if(!d||!d.willAnswer)continue;
        const q=roundQuestions(c,r)[i];
        const pick=d.correct?q.answer:q.options.find(o=>o!==q.answer);
        p.answers[key]={pick,correct:d.correct,elapsed:d.elapsed,
          points:d.correct?scoreFor(d.elapsed):0,at:t};
      }
    }
  }
}
function materialize(c){
  const t=now();
  materializeBots(c,t);
  const ph=phaseAt(c,t);
  if(ph.phase==='finished'&&!c.finalized){
    c.finalized=true;c.status='finished';
    const fin=finalStandings(c);
    c.finalResults=fin;
    if(!c.demo){
      // Capture pre-contest ratings first so field-strength adjustment is
      // computed against ratings as they were before this contest.
      const pre={};
      for(const row of fin){
        const u=db.users[row.userId];
        if(u&&!row.isBot)pre[row.userId]=u.rating;
      }
      const ratedIds=Object.keys(pre);
      const totalPre=ratedIds.reduce((s,id)=>s+pre[id],0);
      for(const row of fin){
        const u=db.users[row.userId];
        if(!u||row.isBot)continue;
        const others=ratedIds.length-1;
        const avgOpp=others>0?(totalPre-pre[row.userId])/others:pre[row.userId];
        const raw=ratingDeltaFor(row.rank,row.elimRound,pre[row.userId],avgOpp);
        const{rating:newRating,delta:applied}=applyRating(pre[row.userId],raw);
        u.rating=newRating;
        u.history.push({contestId:c.id,title:c.title,rank:row.rank,ratingDelta:applied,at:t});
        row.ratingDelta=applied;
      }
      // weekly recurrence
      if(c.recurring!==false){
        const nextStart=c.startAt+7*24*3600*1000;
        if(!db.contests.some(x=>x.startAt===nextStart&&x.status!=='cancelled')){
          createContest({title:c.title,startAt:nextStart,createdBy:c.createdBy,recurring:true});
        }
      }
    }
    save();
  }
  return ph;
}
function createContest({title,startAt,createdBy,demo=false,bots=0,recurring=true}){
  const id=uid('c');
  const used=new Set(Object.keys(db.usedHashes));
  const rng=new RNG(id+startAt+Math.random());
  const questions={
    1:makeRoundQuestions(rng,1,10,used),
    2:makeRoundQuestions(rng,2,10,used),
    3:makeRoundQuestions(rng,3,5,used),
  };
  for(const h of used)db.usedHashes[h]=id;
  const c={id,title:title||'IITegrals Weekly Battle',startAt,createdBy,demo:!!demo,
    recurring,status:'scheduled',players:{},questions,finalized:false,createdAt:now()};
  if(bots>0)addBots(c,Math.min(bots,40));
  db.contests.push(c);save();
  return c;
}
function contestView(c,user){
  const ph=materialize(c);
  const t=now();
  const view={
    id:c.id,title:c.title,startAt:c.startAt,demo:c.demo,status:c.status,
    phase:ph.phase,round:ph.round||null,qIndex:ph.qIndex??null,
    phaseEndsAt:ph.phaseEndsAt||null,phaseStartedAt:ph.phaseStartedAt||null,
    serverNow:t,playerCount:Object.keys(c.players).length,
    joined:!!(user&&c.players[user.id]),
    timings:timings(c),
  };
  const curRound=ph.round||1;
  if(ph.phase==='question'||ph.phase==='reveal'){
    const q=roundQuestions(c,ph.round)[ph.qIndex];
    view.question={latex:q.latex,plain:q.plain,options:q.options,family:q.family,
      index:ph.qIndex,total:roundQuestions(c,ph.round).length};
    if(ph.phase==='reveal'){
      view.question.answer=q.answer;
      view.question.solution=q.solution;
    }
    view.eligible=user?eligibleIds(c,ph.round).has(user.id):false;
    if(user&&c.players[user.id]){
      view.myAnswer=c.players[user.id].answers[ph.round+'-'+ph.qIndex]||null;
      if(view.myAnswer&&ph.phase==='question'){
        view.myAnswer={pick:view.myAnswer.pick,points:view.myAnswer.points,elapsed:view.myAnswer.elapsed};
      }
    }
    view.leaderboard=standings(c,ph.round).slice(0,30);
    view.cutLine=ph.round===1?16:ph.round===2?8:3;
  }
  if(ph.phase==='break'){
    view.nextRound=ph.nextRound;
    view.leaderboard=standings(c,ph.round).slice(0,30);
    view.advancing=[...eligibleIds(c,ph.nextRound)];
    view.cutLine=ph.nextRound===2?16:8;
  }
  if(ph.phase==='lobby'){
    view.players=Object.values(c.players).map(p=>({username:p.username,isBot:!!p.isBot}))
      .sort((a,b)=>a.username.localeCompare(b.username));
  }
  if(ph.phase==='finished'){
    view.finalResults=c.finalResults||finalStandings(c);
    view.podium=view.finalResults.slice(0,3);
  }
  return view;
}

// ---------------- http ----------------
function send(res,code,obj,headers={}){
  const body=typeof obj==='string'?obj:JSON.stringify(obj);
  res.writeHead(code,{'content-type':typeof obj==='string'?'text/html; charset=utf-8':'application/json',...headers});
  res.end(body);
}
function readBody(req){
  return new Promise((resolve)=>{
    let data='';req.on('data',ch=>{data+=ch;if(data.length>1e6)req.destroy()});
    req.on('end',()=>{try{resolve(JSON.parse(data||'{}'))}catch(e){resolve({})}});
  });
}
function sessionUser(req){
  const cookie=req.headers.cookie||'';
  const m=cookie.match(/iitegrals_session=([a-f0-9]+)/);
  if(!m)return null;
  const userId=db.sessions[m[1]];
  return userId?db.users[userId]:null;
}
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};

let dbReady=null;
function ensureDb(){if(!dbReady)dbReady=loadDb();return dbReady}
async function handler(req,res){
  await ensureDb();
  const url=new URL(req.url,'http://x');
  const p=url.pathname;
  const user=sessionUser(req);
  try{
    // ---- API ----
    if(p==='/api/signup'&&req.method==='POST'){
      const{username,password}=await readBody(req);
      if(!username||!/^[A-Za-z0-9_]{3,20}$/.test(username))
        return send(res,400,{error:'Username: 3-20 chars, letters/numbers/underscore.'});
      if(!password||password.length<6)return send(res,400,{error:'Password must be at least 6 characters.'});
      if(Object.values(db.users).some(u=>u.username.toLowerCase()===username.toLowerCase()))
        return send(res,409,{error:'Username already taken.'});
      const salt=crypto.randomBytes(16).toString('hex');
      const u={id:uid('u'),username,salt,passHash:hashPass(password,salt),
        rating:1200,history:[],created:now()};
      db.users[u.id]=u;
      const token=crypto.randomBytes(24).toString('hex');
      db.sessions[token]=u.id;save();
      return send(res,200,{user:publicUser(u)},
        {'set-cookie':`iitegrals_session=${token}; HttpOnly; Path=/; Max-Age=${30*24*3600}; SameSite=Lax`});
    }
    if(p==='/api/login'&&req.method==='POST'){
      const{username,password}=await readBody(req);
      const u=Object.values(db.users).find(x=>x.username.toLowerCase()===(username||'').toLowerCase());
      if(!u||hashPass(password||'',u.salt)!==u.passHash)
        return send(res,401,{error:'Wrong username or password.'});
      const token=crypto.randomBytes(24).toString('hex');
      db.sessions[token]=u.id;save();
      return send(res,200,{user:publicUser(u)},
        {'set-cookie':`iitegrals_session=${token}; HttpOnly; Path=/; Max-Age=${30*24*3600}; SameSite=Lax`});
    }
    if(p==='/api/logout'&&req.method==='POST'){
      const m=(req.headers.cookie||'').match(/iitegrals_session=([a-f0-9]+)/);
      if(m)delete db.sessions[m[1]];
      save();
      return send(res,200,{ok:true},{'set-cookie':'iitegrals_session=; HttpOnly; Path=/; Max-Age=0'});
    }
    if(p==='/api/me')return send(res,200,{user:publicUser(user)});
    if(p==='/api/ratings'){
      const rows=Object.values(db.users)
        .sort((a,b)=>b.rating-a.rating)
        .map((u,i)=>({rank:i+1,username:u.username,rating:u.rating,badge:badge(u.rating),contestsPlayed:u.history.length}));
      return send(res,200,{ratings:rows});
    }
    if(p==='/api/contests'){
      const list=db.contests.filter(c=>c.status!=='cancelled')
        .sort((a,b)=>a.startAt-b.startAt)
        .map(c=>{const ph=materialize(c);return{id:c.id,title:c.title,startAt:c.startAt,
          demo:c.demo,phase:ph.phase,playerCount:Object.keys(c.players).length,
          joined:!!(user&&c.players[user.id])}});
      return send(res,200,{contests:list,serverNow:now()});
    }
    const cm=p.match(/^\/api\/contests\/([^/]+)(\/join|\/answer|\/cancel)?$/);
    if(cm){
      const c=db.contests.find(x=>x.id===cm[1]);
      if(!c)return send(res,404,{error:'Contest not found.'});
      if(!cm[2]&&req.method==='GET')return send(res,200,{contest:contestView(c,user)});
      if(cm[2]==='/join'&&req.method==='POST'){
        if(!user)return send(res,401,{error:'Sign in to join.'});
        const ph=materialize(c);
        if(ph.phase!=='lobby')return send(res,400,{error:'Contest already started — joining closed.'});
        if(!c.players[user.id]){
          c.players[user.id]={userId:user.id,username:user.username,joinedAt:now(),answers:{}};
          save();
        }
        return send(res,200,{contest:contestView(c,user)});
      }
      if(cm[2]==='/answer'&&req.method==='POST'){
        if(!user)return send(res,401,{error:'Sign in first.'});
        const{pick}=await readBody(req);
        const ph=materialize(c);
        if(ph.phase!=='question')return send(res,400,{error:'No question is live right now.'});
        const player=c.players[user.id];
        if(!player)return send(res,403,{error:'You are not in this contest.'});
        if(!eligibleIds(c,ph.round).has(user.id))
          return send(res,403,{error:'You did not advance to this round — spectating only.'});
        const key=ph.round+'-'+ph.qIndex;
        if(player.answers[key])return send(res,400,{error:'Already answered — pick is locked.'});
        const q=roundQuestions(c,ph.round)[ph.qIndex];
        if(!q.options.includes(pick))return send(res,400,{error:'Invalid option.'});
        const elapsed=(now()-ph.phaseStartedAt)/1000;
        const correct=pick===q.answer;
        player.answers[key]={pick,correct,elapsed,points:correct?scoreFor(elapsed):0,at:now()};
        save();
        return send(res,200,{ok:true,elapsed,points:player.answers[key].points});
      }
      if(cm[2]==='/cancel'&&req.method==='POST'){
        if(!isAdmin(user))return send(res,403,{error:'Admin only.'});
        c.status='cancelled';save();
        return send(res,200,{ok:true});
      }
    }
    if(p==='/api/admin/contests'&&req.method==='POST'){
      if(!isAdmin(user))return send(res,403,{error:'Admin only. (First registered user is admin, or set ADMIN_USERNAME.)'});
      const{title,startAt,demo,bots,startInSeconds}=await readBody(req);
      const start=startInSeconds!=null?now()+startInSeconds*1000:(startAt||now()+60000);
      const c=createContest({title,startAt:start,createdBy:user.id,demo:!!demo,bots:bots||0});
      return send(res,200,{contest:contestView(c,user)});
    }
    if(p==='/api/practice'&&req.method==='GET'){
      const rng=new RNG('practice'+now()+Math.random());
      const used=new Set(); // practice may repeat across sessions; not stored in contest history
      const q=makeQuestion(rng,{round:1,usedHashes:used});
      const id=uid('pq');
      db.practice[id]={answer:q.answer,solution:q.solution,at:now()};
      // prune old practice
      const keys=Object.keys(db.practice);
      if(keys.length>200)for(const k of keys.slice(0,keys.length-200))delete db.practice[k];
      save();
      return send(res,200,{id,latex:q.latex,plain:q.plain,options:q.options,family:q.family});
    }
    if(p==='/api/practice/answer'&&req.method==='POST'){
      const{id,pick,elapsed}=await readBody(req);
      const pq=db.practice[id];
      if(!pq)return send(res,404,{error:'Practice question expired.'});
      delete db.practice[id];save();
      const correct=pick===pq.answer;
      return send(res,200,{correct,answer:pq.answer,solution:pq.solution,
        points:correct?scoreFor(elapsed||90):0});
    }
    if(p.startsWith('/api/'))return send(res,404,{error:'Not found.'});

    // ---- static ----
    let file=p==='/'?'index.html':p.slice(1);
    if(file.includes('..'))return send(res,400,'Bad path');
    const fp=path.join(__dirname,'public',file);
    fs.readFile(fp,(err,data)=>{
      if(err){
        // SPA fallback
        fs.readFile(path.join(__dirname,'public','index.html'),(e2,d2)=>{
          if(e2)return send(res,404,'Not found');
          send(res,200,d2.toString());
        });
        return;
      }
      res.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream'});
      res.end(data);
    });
  }catch(e){
    console.error(e);
    send(res,500,{error:'Server error: '+e.message});
  }
}

async function main(){
  await loadDb();
  const server=http.createServer(handler);
  server.listen(PORT,()=>console.log(`IITegrals running at http://localhost:${PORT}`));
  return server;
}
if(require.main===module)main();
module.exports={main,handler,scoreFor,badge,RATING_FLOOR,RATING_ANCHORS,ratingBaseFor,ratingDeltaFor,applyRating,
  _test:{get db(){return db},loadDb,createContest,phaseAt,standings,finalStandings,eligibleIds}};
