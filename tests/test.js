'use strict';
// IITegrals test suite: node tests/test.js
const fs=require('fs'),os=require('os'),path=require('path');
const {RNG,makeQuestion,TEMPLATES}=require('../lib/questions');
let pass=0,fail=0;
function check(name,cond,extra=''){
  if(cond){pass++;console.log('  ok -',name)}
  else{fail++;console.log('  FAIL -',name,extra)}
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function main(){
  console.log('== Question generator ==');
  check('>=30 template families',TEMPLATES.length>=30,TEMPLATES.length+' families');
  const rng=new RNG('test-seed-1');const used=new Set();const fams=new Set();
  let allInt=true,allVerified=true,allOptions=true;
  for(let i=0;i<500;i++){
    const q=makeQuestion(rng,{round:(i%3)+1,usedHashes:used});
    used.add(q.hash);fams.add(q.template);
    if(!Number.isInteger(q.answer))allInt=false;
    if(Math.abs(q.verifiedValue-q.answer)>Math.max(0.02,Math.abs(q.answer)*0.002))allVerified=false;
    if(q.options.length!==4||new Set(q.options).size!==4||!q.options.includes(q.answer))allOptions=false;
  }
  check('500 questions generated, all unique hashes',used.size===500);
  check('all answers exact integers',allInt);
  check('all numerically verified vs claimed answer',allVerified);
  check('all have 4 distinct options incl. answer',allOptions);
  check('>=25 families exercised in 500 draws',fams.size>=25,fams.size+' families');

  console.log('== Scoring formula ==');
  process.env.DATA_FILE=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'iitegrals-')),'db.json');
  process.env.DEMO_FAST='1';
  const srv=require('../server');
  check('score <=10s = 100',srv.scoreFor(3)===100&&srv.scoreFor(10)===100);
  check('score 50s = 60',srv.scoreFor(50)===60);
  check('score 90s = 20',srv.scoreFor(90)===20);
  check('badge thresholds',srv.badge(1200).name==='Newbie'&&srv.badge(1500).name==='Specialist'
    &&srv.badge(2400).name==='Grandmaster');

  console.log('== Rating curve / field adjustment / floor ==');
  const rd=srv.ratingDeltaFor, rb=srv.ratingBaseFor;
  check('anchor values exact',
    srv.RATING_ANCHORS.every(([r,v])=>rb(r)===v)&&rb(501)===-40&&rb(5000)===-40);
  check('sample interpolated values 9:+19 10:+17 14:+12 18:+8 28:+3 35:-4 50:-12 80:-21 150:-29',
    [[9,19],[10,17],[14,12],[18,8],[28,3],[35,-4],[50,-12],[80,-21],[150,-29]]
      .every(([r,v])=>rb(r)===v));
  check('curve monotonic non-increasing (1..600); jump 16 at 1->2 tapering to <=3 after rank 8',
    (()=>{let ok=true;for(let r=1;r<600;r++){const d=rb(r)-rb(r+1);
      if(d<0)ok=false; if(r===1&&d!==16)ok=false; if(r>=8&&d>3)ok=false;}return ok;})());
  check('sign rule: top 30 positive, 31+ negative (even vs extreme fields)',
    [1,8,16,24,30].every(r=>rd(r,1,3000,800)>=1)&&
    [31,40,100,500].every(r=>rd(r,1,800,3000)<=-1));
  check('stronger field gains more / loses less (adj capped +10)',
    rd(1,3,1200,1600)===90&&rd(40,1,1200,1600)===-1); // -8+10=+2, sign-clamped to -1
  check('weaker field gains less / loses more (adj capped -10)',
    rd(30,1,1600,1200)===1&&rd(40,1,1600,1200)===-18);
  check('rating floor 800 softens loss',
    srv.applyRating(805,-25).rating===800&&srv.applyRating(805,-25).delta===-5&&
    srv.applyRating(800,-25).delta===0&&srv.applyRating(1200,80).rating===1280);

  console.log('== Full contest simulation (20 players) ==');
  process.env.PORT='0';
  const server=await srv.main();
  const port=server.address().port;
  const base=`http://127.0.0.1:${port}`;
  async function call(p,{method='GET',body,cookie}={}){
    const r=await fetch(base+p,{method,
      headers:{'content-type':'application/json',...(cookie?{cookie}:{})},
      body:body?JSON.stringify(body):undefined});
    const j=await r.json().catch(()=>({}));
    return{status:r.status,j,cookie:(r.headers.get('set-cookie')||'').split(';')[0]};
  }
  // signup 20 players (first = admin)
  const players=[];
  for(let i=0;i<20;i++){
    const r=await call('/api/signup',{method:'POST',
      body:{username:'player'+i,password:'secret'+i}});
    if(r.status!==200)throw new Error('signup failed '+JSON.stringify(r.j));
    players.push({username:'player'+i,cookie:r.cookie,id:r.j.user.id});
  }
  check('20 signups ok',players.length===20);
  const login=await call('/api/login',{method:'POST',body:{username:'player0',password:'secret0'}});
  check('login works',login.status===200);
  const badLogin=await call('/api/login',{method:'POST',body:{username:'player0',password:'wrong'}});
  check('wrong password rejected',badLogin.status===401);

  // admin creates demo contest starting in 1s (fast timers via DEMO_FAST)
  const created=await call('/api/admin/contests',{method:'POST',cookie:players[0].cookie,
    body:{title:'Test Battle',demo:true,bots:0,startInSeconds:1}});
  check('admin creates contest',created.status===200,JSON.stringify(created.j));
  const cid=created.j.contest.id;
  const nonAdmin=await call('/api/admin/contests',{method:'POST',cookie:players[1].cookie,
    body:{title:'Nope',demo:true,startInSeconds:5}});
  check('non-admin blocked from creating',nonAdmin.status===403);

  for(const p of players){
    const j=await call(`/api/contests/${cid}/join`,{method:'POST',cookie:p.cookie});
    if(j.status!==200)throw new Error('join failed '+JSON.stringify(j.j));
  }
  check('all 20 joined lobby',true);

  // read answers from db file (test-only) to simulate skill differences
  const readDb=()=>JSON.parse(fs.readFileSync(process.env.DATA_FILE,'utf8'));
  const contest=()=>readDb().contests.find(c=>c.id===cid);
  check('contest has 10/10/5 questions',
    contest().questions[1].length===10&&contest().questions[2].length===10&&contest().questions[3].length===5);
  const hashes=[1,2,3].flatMap(r=>contest().questions[r].map(q=>q.hash));
  check('no repeated question hash in contest',new Set(hashes).size===25);
  check('used hashes persisted',Object.keys(readDb().usedHashes).length>=25);

  // play: player i answers correctly with prob based on i (player19 strongest)
  const answered=new Set();
  let sawReveal=false,sawBreak=false,advancementOk=true,answerLeak=false;
  const t0=Date.now();
  while(Date.now()-t0<120000){
    const{ j }=await call(`/api/contests/${cid}`,{cookie:players[0].cookie});
    const c=j.contest;
    if(c.phase==='question'){
      if(c.question&&c.question.answer!==undefined)answerLeak=true;
      const key=c.round+'-'+c.qIndex;
      if(!answered.has(key)){
        answered.add(key);
        const q=contest().questions[c.round][c.qIndex];
        for(let i=0;i<20;i++){
          const skill=i/20; // player19 best
          const correct=Math.random()<0.25+skill*0.7;
          const pick=correct?q.answer:q.options.find(o=>o!==q.answer);
          await call(`/api/contests/${cid}/answer`,{method:'POST',
            cookie:players[i].cookie,body:{pick}});
        }
      }
    }
    if(c.phase==='reveal')sawReveal=true;
    if(c.phase==='break'){
      sawBreak=true;
      if(c.nextRound===2&&c.advancing.length!==16)advancementOk=false;
      if(c.nextRound===3&&c.advancing.length!==8)advancementOk=false;
    }
    if(c.phase==='finished'){
      check('contest finished with podium of 3',c.podium.length===3);
      check('final standings cover all 20 players',c.finalResults.length===20,
        c.finalResults.length+' rows');
      check('top 8 reached round 3',
        c.finalResults.slice(0,8).every(r=>r.elimRound===3));
      check('ranks 9-16 eliminated in round 2',
        c.finalResults.slice(8,16).every(r=>r.elimRound===2));
      check('ranks 17-20 eliminated in round 1',
        c.finalResults.slice(16).every(r=>r.elimRound===1));
      break;
    }
    await sleep(120);
  }
  check('reveal leaderboard phase seen',sawReveal);
  check('break phase seen',sawBreak);
  check('advancement exactly 16 then 8',advancementOk);
  check('correct answer never sent during question phase',!answerLeak);

  // rating awards: demo contest must not change ratings; run a rated check on logic instead
  const ratings=await call('/api/ratings');
  check('ratings endpoint lists 20 players',ratings.j.ratings.length===20);
  check('demo contest awarded no rating (all still 1200)',
    ratings.j.ratings.every(r=>r.rating===1200));

  // rated contest: create, join, fast-forward server clock by mutating startAt
  const rated=await call('/api/admin/contests',{method:'POST',cookie:players[0].cookie,
    body:{title:'Rated Battle',demo:false,bots:0,startInSeconds:60}});
  const rid=rated.j.contest.id;
  for(const p of players)await call(`/api/contests/${rid}/join`,{method:'POST',cookie:p.cookie});
  const rc=srv._test.db.contests.find(c=>c.id===rid);
  rc.startAt=Date.now()-100*60*1000; // beyond all phases
  const fin=await call(`/api/contests/${rid}`,{cookie:players[0].cookie});
  check('rated contest finishes and shows podium',fin.j.contest.phase==='finished'&&fin.j.contest.podium.length===3);
  const r2=await call('/api/ratings');
  const deltas=r2.j.ratings.map(r=>r.rating-1200).sort((a,b)=>b-a);
  check('rated deltas follow smooth curve ranks 1-20 (field <=30, nobody loses)',
    JSON.stringify(deltas)===JSON.stringify(
      Array.from({length:20},(_,i)=>srv.ratingBaseFor(i+1))),
    JSON.stringify(deltas));
  check('no rating below floor 800',r2.j.ratings.every(r=>r.rating>=800));
  check('weekly recurrence auto-created next contest',
    srv._test.db.contests.some(c=>c.startAt===rc.startAt+7*24*3600*1000&&c.id!==rid));

  // practice mode
  const pq=await call('/api/practice');
  check('practice question served without answer',
    pq.status===200&&pq.j.options.length===4&&pq.j.answer===undefined);
  const pa=await call('/api/practice/answer',{method:'POST',
    body:{id:pq.j.id,pick:pq.j.options[0],elapsed:5}});
  check('practice answer checked server-side',pa.status===200&&typeof pa.j.correct==='boolean');

  // homepage serves
  const home=await fetch(base+'/');
  const html=await home.text();
  check('homepage serves IITegrals HTML',home.status===200&&html.includes('IITegrals'));

  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail?1:0);
}
main().catch(e=>{console.error(e);process.exit(1)});
