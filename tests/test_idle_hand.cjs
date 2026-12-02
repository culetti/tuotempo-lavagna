// Idle-hand probe: while a scene's voice is playing, the hand must be drawing (moving) – not hidden or frozen.
// Reports, per scene, how many audio-seconds the hand was idle (hidden or not moving for >IDLE_MS) while the voice ran.
// Usage: URL=file:///.../index.html SPEED=4 node tests/test_idle_hand.cjs [sectionIdPrefix]
const {chromium}=require('/workspace/tuotempo-lavagna1/tools/node_modules/playwright');
const URL=process.env.URL||'file:///workspace/tuotempo-lavagna1/index.html';const SPEED=process.env.SPEED||'4';
const ONLY=process.argv[2]||'';const MAXIDLE=Number(process.env.MAXIDLE||0.6);
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(URL+'?auto=1&speed='+SPEED);await p.waitForFunction(()=>window.Whiteboard&&Whiteboard.getState().phase==='ready',null,{timeout:120000});
await p.evaluate(()=>{window.__idle={};window.__ev=[];let last=null,lastMove=null,idleStart=null,lastKey=null;
 const f=()=>{const st=Whiteboard.getState(),sid=st.section,a=audio;
  const playing=!!(a&&!a.paused&&!a.ended&&stage==='section'&&sid&&st.phase!=='photo');
  const now=performance.now(),ct=a?a.currentTime:0;
  const hk=hand?Math.round(hand.x)+','+Math.round(hand.y):null;
  if(hk!==lastKey){lastKey=hk;lastMove=now;}
  const R=window.__idle[sid]=window.__idle[sid]||{idle:0,play:0,runs:[],cur:null};
  if(playing&&last!=null&&ct>=last.ct&&ct-last.ct<1){const dct=ct-last.ct;R.play+=dct;
   const handBusy=hk!==null&&(now-lastMove)<250;
   if(!handBusy){R.idle+=dct;if(!R.cur)R.cur={t:+ct.toFixed(2),d:0,ph:st.phase,hand:hk!==null};R.cur.d+=dct;}
   else if(R.cur){if(R.cur.d>0.25)R.runs.push({...R.cur,d:+R.cur.d.toFixed(2)});R.cur=null;}}
  else if(R.cur&&!playing){if(R.cur.d>0.25)R.runs.push({...R.cur,d:+R.cur.d.toFixed(2)});R.cur=null;}
  last={ct};requestAnimationFrame(f);};requestAnimationFrame(f);});
await p.mouse.click(640,300);
if(ONLY){const t=await p.evaluate(id=>{const x=FLAT.find(f=>f.sec.id===id);return x.start;},ONLY);await p.evaluate(t=>Whiteboard.seekTo(t),t);}
const t0=Date.now();let lastSec=null;
while(Date.now()-t0<900000){const st=await p.evaluate(()=>Whiteboard.getState());
 if(ONLY&&st.section&&st.section!==ONLY&&st.section!==lastSec&&lastSec)break;if(st.section)lastSec=st.section;
 if(['photo','pause','name','boardEnd'].includes(st.phase)&&ONLY&&st.section===ONLY){await p.waitForTimeout(500);break;}
 if(st.phase==='ended')break;await p.waitForTimeout(250);}
const R=await p.evaluate(()=>{for(const k in __idle){const r=__idle[k];if(r.cur&&r.cur.d>0.25)r.runs.push({...r.cur,d:+r.cur.d.toFixed(2)});delete r.cur;}return __idle;});
let tot=0,idle=0,worst=0;for(const [id,r] of Object.entries(R)){if(!r.play)continue;tot+=r.play;idle+=r.idle;worst=Math.max(worst,r.idle);
 console.log((r.idle>MAXIDLE?'IDLE ':'ok   ')+id.padEnd(14),'voice',r.play.toFixed(1)+'s','idle',r.idle.toFixed(2)+'s',JSON.stringify(r.runs.map(x=>`${x.t}s+${x.d}${x.hand?'(still)':'(hidden)'}/${x.ph}`)));}
console.log('TOTAL voice',tot.toFixed(1),'idle',idle.toFixed(1),'worst scene',worst.toFixed(2),'errors',errs.length);await b.close();})();
