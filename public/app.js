'use strict';
const app=document.getElementById('app');
let me=null,pollTimer=null,clockOffset=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,opts={}){
  const r=await fetch(path,{headers:{'content-type':'application/json'},...opts});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||('Error '+r.status));
  return j;
}
function renderMath(el,latex,plain){
  if(window.katex){
    try{katex.render(latex,el,{displayMode:true,throwOnError:true});return}catch(e){}
  }
  el.textContent=plain||latex;
}
function badgeHtml(b,rating){
  if(!b)return'';
  return `<span class="badge" style="color:${b.color}">${esc(b.name)}${rating!=null?' · '+rating:''}</span>`;
}
function fmtCountdown(ms){
  if(ms<0)ms=0;
  const s=Math.floor(ms/1000),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),
        m=Math.floor(s%3600/60),ss=s%60;
  if(d>0)return `${d}d ${h}h ${m}m`;
  if(h>0)return `${h}h ${m}m ${ss}s`;
  return `${m}m ${String(ss).padStart(2,'0')}s`;
}
async function loadMe(){
  try{me=(await api('/api/me')).user}catch(e){me=null}
  const area=document.getElementById('auth-area');
  document.getElementById('nav-profile').classList.toggle('hidden',!me);
  document.getElementById('nav-admin').classList.toggle('hidden',!(me&&me.isAdmin));
  area.innerHTML=me
    ? `<span class="big">${esc(me.username)}</span> ${badgeHtml(me.badge,me.rating)}
       <button class="btn small ghost" id="logout">Log out</button>`
    : `<a class="btn small" href="#/login">Sign in</a> <a class="btn small ghost" href="#/signup">Sign up</a>`;
  const lo=document.getElementById('logout');
  if(lo)lo.onclick=async()=>{await api('/api/logout',{method:'POST'});me=null;loadMe();location.hash='#/'};
}
function stopPoll(){if(pollTimer){clearInterval(pollTimer);pollTimer=null}}

// ---------- home ----------
async function viewHome(){
  stopPoll();
  const{contests,serverNow}=await api('/api/contests');
  clockOffset=serverNow-Date.now();
  const upcoming=contests.filter(c=>c.phase!=='finished');
  const next=upcoming[0];
  app.innerHTML=`
  <section class="hero">
    <h1>∫ <span class="grad">IITegrals</span></h1>
    <p>Live integration battles for IITians. Tough integrals, integer answers,
    <b>90 seconds</b> each. Everyone enters Round 1 — top <b>16</b> survive,
    top <b>8</b> reach the final, one champion takes the crown.</p>
    <div class="chips">
      <span class="chip">⚡ 100 pts under 10s</span><span class="chip">🎯 4 options, one pick</span>
      <span class="chip">🏆 Rating points for top 8</span><span class="chip">📅 Every week</span>
    </div>
    ${next?`<div class="card center">
      <div class="qmeta">${next.phase==='lobby'?'Next contest':'Contest LIVE'} · ${esc(next.title)}${next.demo?' (demo)':''}</div>
      <div class="countdown" id="cd">${next.phase==='lobby'?fmtCountdown(next.startAt-(Date.now()+clockOffset)):'LIVE NOW'}</div>
      <p class="mut">${new Date(next.startAt).toLocaleString()} · ${next.playerCount} players in</p>
      <p style="margin-top:14px"><a class="btn" href="#/contest/${next.id}">${next.joined?'Enter arena':'Join contest'}</a></p>
    </div>`:`<div class="card center"><p class="big">No contest scheduled yet.</p>
      <p class="mut">${me&&me.isAdmin?'Create one from the Admin panel.':'Check back soon — battles run every week.'}</p></div>`}
  </section>
  <div class="grid">
    <div class="card"><h3>🥊 Round 1 — The Arena</h3><p>Unlimited players, 10 tough integrals, 90s each. Leaderboard after every question. Top 16 advance.</p></div>
    <div class="card"><h3>⚔️ Round 2 — The Cut</h3><p>16 warriors, 10 harder integrals. Five-minute breather before it starts. Top 8 advance.</p></div>
    <div class="card"><h3>👑 Round 3 — The Final</h3><p>8 finalists, 5 manipulative integrals. Podium for top 3. Top 30 gain rating — losses start only after rank 30.</p></div>
    <div class="card"><h3>🧮 Scoring</h3><p>Correct in ≤10s = <b>100</b>. Then it decays with time (20 at 90s). Wrong pick or no pick = 0. One pick, locked forever.</p></div>
    <div class="card"><h3>🎖️ Ratings</h3><p>Start at 1200 Newbie. Rating follows one smooth curve by final rank: +80 for 1st, +21 for 8th, +10 for 16th, +2 for 30th, then gently negative (−8 at 40th, −24 at 100th). No band jumps. Floor 800. Climb Pupil → Specialist → Expert → Master → Grandmaster.</p></div>
    <div class="card"><h3>♾️ Fresh questions</h3><p>Every integral is generated from 40+ manipulation families with new parameters, numerically verified, and never repeated.</p></div>
  </div>
  ${contests.length?`<div class="card"><h3>Contests</h3><table>
    <tr><th>Title</th><th>Starts</th><th>Players</th><th>Status</th><th></th></tr>
    ${contests.map(c=>`<tr><td>${esc(c.title)}${c.demo?' <span class="badge" style="color:#ffd166">demo</span>':''}</td>
      <td>${new Date(c.startAt).toLocaleString()}</td><td>${c.playerCount}</td>
      <td>${c.phase}</td><td><a class="btn small" href="#/contest/${c.id}">Open</a></td></tr>`).join('')}
  </table></div>`:''}`;
  if(next&&next.phase==='lobby'){
    pollTimer=setInterval(()=>{
      const el=document.getElementById('cd');
      if(!el)return stopPoll();
      const left=next.startAt-(Date.now()+clockOffset);
      el.textContent=left>0?fmtCountdown(left):'LIVE NOW';
      if(left<=0){stopPoll();viewHome()}
    },500);
  }
}

// ---------- auth ----------
function viewAuth(mode){
  stopPoll();
  app.innerHTML=`<div class="card form">
    <h2>${mode==='signup'?'Create your account':'Welcome back'}</h2>
    <p class="mut" style="margin:8px 0">Your rating starts at 1200 (Newbie). Climb from there.</p>
    <label>Username</label><input id="u" autocomplete="username" maxlength="20">
    <label>Password</label><input id="p" type="password" autocomplete="${mode==='signup'?'new-password':'current-password'}">
    <div class="error" id="err"></div>
    <button class="btn" id="go" style="width:100%">${mode==='signup'?'Sign up & enter':'Sign in'}</button>
    <p class="center mut" style="margin-top:14px">${mode==='signup'
      ?'Already have an account? <a href="#/login" style="color:#ff8a00">Sign in</a>'
      :'New here? <a href="#/signup" style="color:#ff8a00">Sign up</a>'}</p>
  </div>`;
  const submit=async()=>{
    try{
      const j=await api('/api/'+mode,{method:'POST',body:JSON.stringify({
        username:document.getElementById('u').value.trim(),
        password:document.getElementById('p').value})});
      me=j.user;await loadMe();location.hash='#/';
    }catch(e){document.getElementById('err').textContent=e.message}
  };
  document.getElementById('go').onclick=submit;
  document.getElementById('p').onkeydown=e=>{if(e.key==='Enter')submit()};
}

// ---------- ratings ----------
async function viewRatings(){
  stopPoll();
  const{ratings}=await api('/api/ratings');
  app.innerHTML=`<div class="card"><h2>🏆 Global Ratings</h2>
  ${ratings.length?`<table><tr><th>#</th><th>Player</th><th>Rating</th><th>Badge</th><th>Contests</th></tr>
  ${ratings.map(r=>`<tr class="${me&&r.username===me.username?'me':''}">
    <td class="rank${r.rank<=3?r.rank:''}">${r.rank}</td><td>${esc(r.username)}</td>
    <td><b>${r.rating}</b></td><td>${badgeHtml(r.badge)}</td><td>${r.contestsPlayed}</td></tr>`).join('')}
  </table>`:'<p class="mut">No players yet. Be the first legend.</p>'}
  <p class="mut" style="margin-top:14px">Badges: Newbie &lt;1300 · Pupil 1300+ · Specialist 1500+ · Expert 1700+ ·
  Candidate Master 1900+ · Master 2100+ · Grandmaster 2400+. Rating delta is one smooth curve by final rank (log-interpolated, no bands): 1st +80 · 2nd +64 · 3rd +52 · 5th +36 · 8th +21 · 12th +14 · 16th +10 · 20th +7 · 24th +5 · 30th +2 · 31st −1 · 40th −8 · 60th −16 · 100th −24 · 200th −32 · 500th+ −40. Top 30 always gain, rank 31+ always loses (field of 30 or fewer: nobody loses). A small field-strength adjustment (±10 max) rewards beating stronger fields and softens losses against them, never flipping the sign. Rating floor: 800. Demo &amp; practice never change rating.</p></div>`;
}

// ---------- profile ----------
async function viewProfile(){
  stopPoll();
  if(!me){location.hash='#/login';return}
  await loadMe();
  app.innerHTML=`<div class="card center">
    <h2>${esc(me.username)}</h2>
    <p style="margin:12px 0">${badgeHtml(me.badge,me.rating)}</p>
    <p class="mut">${me.contestsPlayed} rated contests played${me.isAdmin?' · Admin':''}</p>
  </div>
  <div class="card"><h3>Contest history</h3>
  ${me.history.length?`<table><tr><th>Contest</th><th>Rank</th><th>Rating Δ</th><th>Date</th></tr>
    ${me.history.map(h=>`<tr><td>${esc(h.title)}</td><td>#${h.rank}</td>
      <td><b style="color:${h.ratingDelta>=0?'#2ee66b':'#ff5c5c'}">${h.ratingDelta>0?'+':''}${h.ratingDelta}</b></td>
      <td>${new Date(h.at).toLocaleDateString()}</td></tr>`).join('')}</table>`
    :'<p class="mut">No rated contests yet. Join the next battle!</p>'}
  </div>`;
}

// ---------- admin ----------
function viewAdmin(){
  stopPoll();
  if(!me||!me.isAdmin){app.innerHTML='<div class="card center"><p class="big">Admin only.</p><p class="mut">The first registered user is admin (or set ADMIN_USERNAME on the server).</p></div>';return}
  const def=new Date(Date.now()+3600e3);def.setMinutes(0,0,0);
  const local=new Date(def.getTime()-def.getTimezoneOffset()*60000).toISOString().slice(0,16);
  app.innerHTML=`<div class="card form" style="max-width:560px">
    <h2>🛠️ Admin — create contest</h2>
    <label>Title</label><input id="t" value="IITegrals Weekly Battle">
    <label>Start date & time</label><input id="when" type="datetime-local" value="${local}">
    <label><input type="checkbox" id="demo" style="width:auto"> Demo mode (short timers, no rating)</label><br>
    <label>Bot players (demo/testing)</label><input id="bots" type="number" value="0" min="0" max="40">
    <div class="error" id="err"></div>
    <button class="btn" id="create" style="width:100%">Schedule contest</button>
    <button class="btn ghost" id="now" style="width:100%;margin-top:10px">Start in 15 seconds</button>
    <p class="mut" style="margin-top:12px">After a non-demo contest finishes, next week's contest is auto-created at the same time. Questions are generated fresh and never repeat.</p>
  </div>`;
  const create=async(startInSeconds)=>{
    try{
      const body={title:document.getElementById('t').value,
        demo:document.getElementById('demo').checked,
        bots:parseInt(document.getElementById('bots').value||'0',10)};
      if(startInSeconds!=null)body.startInSeconds=startInSeconds;
      else body.startAt=new Date(document.getElementById('when').value).getTime();
      const j=await api('/api/admin/contests',{method:'POST',body:JSON.stringify(body)});
      location.hash='#/contest/'+j.contest.id;
    }catch(e){document.getElementById('err').textContent=e.message}
  };
  document.getElementById('create').onclick=()=>create(null);
  document.getElementById('now').onclick=()=>create(15);
}

// ---------- practice ----------
let practiceState=null;
async function viewPractice(){
  stopPoll();
  app.innerHTML=`<div class="card question-box">
    <div class="qmeta">Practice · no rating at stake</div>
    <div class="timer-num" id="ptimer">90.0</div>
    <div class="timer-wrap"><div class="timer-bar" id="pbar" style="width:100%"></div></div>
    <div class="qmath" id="pq">Loading…</div>
    <div class="options" id="popts"></div>
    <div id="presult"></div>
    <p style="margin-top:18px"><button class="btn" id="pnext">Next integral →</button></p>
  </div>`;
  const load=async()=>{
    const q=await api('/api/practice');
    practiceState={...q,started:Date.now(),done:false};
    document.getElementById('presult').innerHTML='';
    renderMath(document.getElementById('pq'),q.latex,q.plain);
    const box=document.getElementById('popts');box.innerHTML='';
    q.options.forEach(o=>{
      const b=document.createElement('button');b.className='opt';b.textContent=o;
      b.onclick=()=>answerPractice(o,b);
      box.appendChild(b);
    });
  };
  document.getElementById('pnext').onclick=load;
  pollTimer=setInterval(()=>{
    if(!practiceState||practiceState.done)return;
    const left=Math.max(0,90-(Date.now()-practiceState.started)/1000);
    const el=document.getElementById('ptimer');if(!el)return stopPoll();
    el.textContent=left.toFixed(1);
    el.classList.toggle('urgent',left<10);
    document.getElementById('pbar').style.width=(left/90*100)+'%';
  },100);
  load();
}
async function answerPractice(pick,btn){
  if(!practiceState||practiceState.done)return;
  practiceState.done=true;
  const elapsed=(Date.now()-practiceState.started)/1000;
  const j=await api('/api/practice/answer',{method:'POST',
    body:JSON.stringify({id:practiceState.id,pick,elapsed})});
  document.querySelectorAll('#popts .opt').forEach(b=>{
    b.disabled=true;
    if(parseInt(b.textContent,10)===j.answer)b.classList.add('correct');
    else if(b===btn)b.classList.add('wrong');
  });
  const res=document.getElementById('presult');
  res.innerHTML=`<p class="big" style="margin-top:16px">${j.correct?'✅ Correct! +'+j.points+' pts':'❌ Answer was '+j.answer}</p>
    <div class="solution" id="psol"></div>`;
  renderMath(document.getElementById('psol'),'\\text{'+j.solution.replace(/\$/g,'')+'}',j.solution.replace(/\$/g,''));
  document.getElementById('psol').textContent=j.solution.replace(/\$/g,'');
}

// ---------- contest ----------
let contestId=null,lastPhaseKey='';
function leaderboardHtml(rows,cutLine){
  if(!rows||!rows.length)return'<p class="mut">No players yet.</p>';
  return`<table><tr><th>#</th><th>Player</th><th>Score</th><th>Correct</th><th>Time</th></tr>
  ${rows.map(r=>`<tr class="${r.rank===cutLine?'cut':''} ${me&&r.username===me.username?'me':''}">
    <td class="rank${r.rank<=3?r.rank:''}">${r.rank}</td>
    <td>${esc(r.username)}${r.isBot?' 🤖':''} ${r.badge?badgeHtml(r.badge,r.rating):''}</td>
    <td><b>${r.score}</b></td><td>${r.correct}/${r.answered}</td><td>${r.time}s</td></tr>`).join('')}
  </table>${cutLine?`<p class="mut" style="margin-top:8px">Cut line: top ${cutLine} advance.</p>`:''}`;
}
async function viewContest(id){
  contestId=id;lastPhaseKey='';
  app.innerHTML='<div class="card center"><p class="big">Entering arena…</p></div>';
  const tick=async()=>{
    if(contestId!==id)return;
    try{
      const{contest:c}=await api('/api/contests/'+id);
      clockOffset=c.serverNow-Date.now();
      renderContest(c);
    }catch(e){
      app.innerHTML=`<div class="card center"><p class="big">${esc(e.message)}</p></div>`;
      stopPoll();
    }
  };
  stopPoll();
  await tick();
  pollTimer=setInterval(tick,1000);
}
function renderContest(c){
  const key=[c.phase,c.round,c.qIndex,c.joined,c.playerCount,
    c.myAnswer?c.myAnswer.pick:'',c.leaderboard?c.leaderboard.map(r=>r.score).join(','):''].join('|');
  const nowMs=Date.now()+clockOffset;
  const left=c.phaseEndsAt?Math.max(0,(c.phaseEndsAt-nowMs)/1000):0;
  // update timers without full re-render
  const tEl=document.getElementById('ctimer');
  if(tEl&&key===lastPhaseKey){
    tEl.textContent=c.phase==='lobby'||c.phase==='break'?fmtCountdown(left*1000):left.toFixed(1);
    tEl.classList.toggle('urgent',c.phase==='question'&&left<10);
    const bar=document.getElementById('cbar');
    if(bar&&c.phaseStartedAt&&c.phaseEndsAt)
      bar.style.width=Math.max(0,Math.min(100,left*1000/(c.phaseEndsAt-c.phaseStartedAt)*100))+'%';
    return;
  }
  lastPhaseKey=key;
  let html='';
  if(c.phase==='lobby'){
    html=`<div class="card center">
      <div class="qmeta">Lobby · ${esc(c.title)}${c.demo?' · demo':''}</div>
      <div class="countdown" id="ctimer">${fmtCountdown(left*1000)}</div>
      <p class="mut">Starts ${new Date(c.startAt).toLocaleString()} · ${c.playerCount} players in</p>
      ${c.joined?'<p class="big" style="margin-top:14px">✅ You are in. Stay on this page — Round 1 starts automatically.</p>'
        :me?`<p style="margin-top:16px"><button class="btn" id="join">Join contest</button></p>`
        :'<p style="margin-top:16px"><a class="btn" href="#/login">Sign in to join</a></p>'}
    </div>
    <div class="card"><h3>Players (${c.playerCount})</h3>
      <div class="chips" style="justify-content:flex-start">
      ${(c.players||[]).map(p=>`<span class="chip">${esc(p.username)}${p.isBot?' 🤖':''}</span>`).join('')||'<span class="mut">Nobody yet — be first.</span>'}
      </div></div>`;
  }else if(c.phase==='question'||c.phase==='reveal'){
    const q=c.question;
    html=`<div class="card question-box">
      <div class="qmeta">Round ${c.round} · Question ${q.index+1}/${q.total} · ${esc(q.family)}</div>
      <div class="timer-num" id="ctimer">${left.toFixed(1)}</div>
      <div class="timer-wrap"><div class="timer-bar" id="cbar" style="width:100%"></div></div>
      <div class="qmath" id="cq"></div>
      <div class="options" id="copts"></div>
      ${c.phase==='question'&&!c.joined?'<p class="mut" style="margin-top:14px">Spectating — you are not in this contest.</p>':''}
      ${c.phase==='question'&&c.joined&&!c.eligible?'<p class="mut" style="margin-top:14px">You did not advance — spectating this round.</p>':''}
      ${c.myAnswer?`<p class="big" style="margin-top:14px">Locked: ${c.myAnswer.pick} · ${c.myAnswer.elapsed.toFixed(1)}s${c.phase==='reveal'?' · +'+c.myAnswer.points+' pts':''}</p>`:''}
      ${c.phase==='reveal'?`<div class="solution"><b>Answer: ${q.answer}</b><div id="csol"></div></div>`:''}
    </div>
    <div class="card"><h3>${c.phase==='reveal'?'📊 Leaderboard':'Live standings'}</h3>
      ${leaderboardHtml(c.leaderboard,c.cutLine)}</div>`;
  }else if(c.phase==='break'){
    const advancing=c.advancing||[];
    const iAdvance=me&&advancing.includes(me.id);
    html=`<div class="card center">
      <div class="qmeta">Round ${c.round} complete · break</div>
      <div class="countdown" id="ctimer">${fmtCountdown(left*1000)}</div>
      <p class="big">${c.joined?(iAdvance?`🎉 You advanced to Round ${c.nextRound}!`:'You were eliminated — spectate the rest.'):
        `Round ${c.nextRound} starts soon.`}</p>
      <p class="mut">Top ${c.cutLine} advance. Breathe. Hydrate. Differentiate something for fun.</p>
    </div>
    <div class="card"><h3>📊 Round ${c.round} standings</h3>${leaderboardHtml(c.leaderboard,c.cutLine)}</div>`;
  }else if(c.phase==='finished'){
    const pod=c.podium||[];
    const order=[pod[1],pod[0],pod[2]].filter(Boolean);
    html=`<section class="hero"><h1>🏆 <span class="grad">Champions</span></h1>
      <p>${esc(c.title)} — final results</p></section>
    <div class="podium">${order.map(r=>{
      const cls=r.rank===1?'p1':r.rank===2?'p2':'p3';
      const medal=r.rank===1?'🥇':r.rank===2?'🥈':'🥉';
      return`<div class="pod ${cls}"><div class="medal">${medal}</div>
        <div class="name">${esc(r.username)}</div>
        <div>${r.score} pts</div>
        ${r.ratingDelta!=null?`<div class="badge" style="color:${r.ratingDelta>=0?'#2ee66b':'#ff5c5c'}">${r.ratingDelta>0?'+':''}${r.ratingDelta} rating</div>`:''}
      </div>`}).join('')}</div>
    <div class="card"><h3>Final standings</h3>
      <table><tr><th>#</th><th>Player</th><th>Score</th><th>Reached</th><th>Rating Δ</th></tr>
      ${(c.finalResults||[]).map(r=>`<tr class="${me&&r.username===me.username?'me':''}">
        <td class="rank${r.rank<=3?r.rank:''}">${r.rank}</td>
        <td>${esc(r.username)}${r.isBot?' 🤖':''} ${r.badge?badgeHtml(r.badge,r.rating):''}</td>
        <td><b>${r.score}</b></td><td>Round ${r.elimRound}</td>
        <td>${r.ratingDelta!=null?`<b style="color:${r.ratingDelta>=0?'#2ee66b':'#ff5c5c'}">${r.ratingDelta>0?'+':''}${r.ratingDelta}</b>`:'—'}</td></tr>`).join('')}
      </table>
      <p class="center" style="margin-top:16px"><a class="btn" href="#/ratings">See global ratings</a>
      <a class="btn ghost" href="#/">Home</a></p></div>`;
    stopPoll();
  }else if(c.phase==='cancelled'){
    html='<div class="card center"><p class="big">This contest was cancelled.</p></div>';
    stopPoll();
  }
  app.innerHTML=html;
  if(c.phase==='lobby'){
    const j=document.getElementById('join');
    if(j)j.onclick=async()=>{
      try{const r=await api('/api/contests/'+c.id+'/join',{method:'POST'});lastPhaseKey='';renderContest(r.contest)}
      catch(e){alert(e.message)}
    };
  }
  if(c.question){
    renderMath(document.getElementById('cq'),c.question.latex,c.question.plain);
    const box=document.getElementById('copts');
    c.question.options.forEach(o=>{
      const b=document.createElement('button');
      b.className='opt';b.textContent=o;
      const canAnswer=c.phase==='question'&&c.joined&&c.eligible&&!c.myAnswer;
      b.disabled=!canAnswer;
      if(c.myAnswer&&c.myAnswer.pick===o)b.classList.add('picked');
      if(c.phase==='reveal'){
        if(o===c.question.answer)b.classList.add('correct');
        else if(c.myAnswer&&c.myAnswer.pick===o)b.classList.add('wrong');
      }
      b.onclick=async()=>{
        b.disabled=true;
        try{
          await api('/api/contests/'+c.id+'/answer',{method:'POST',body:JSON.stringify({pick:o})});
          lastPhaseKey='';
        }catch(e){alert(e.message)}
      };
      box.appendChild(b);
    });
    if(c.phase==='reveal'){
      const sol=document.getElementById('csol');
      if(sol)sol.textContent=c.question.solution.replace(/\$/g,'');
    }
  }
}

// ---------- router ----------
async function route(){
  const hash=location.hash||'#/';
  contestId=null;
  if(hash==='#/'||hash==='#')return viewHome();
  if(hash==='#/login')return viewAuth('login');
  if(hash==='#/signup')return viewAuth('signup');
  if(hash==='#/ratings')return viewRatings();
  if(hash==='#/profile')return viewProfile();
  if(hash==='#/admin')return viewAdmin();
  if(hash==='#/practice')return viewPractice();
  const m=hash.match(/^#\/contest\/(.+)$/);
  if(m)return viewContest(m[1]);
  return viewHome();
}
window.addEventListener('hashchange',route);
loadMe().then(route);
