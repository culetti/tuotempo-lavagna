// Every voice section of every board: the audio loads (no 404 / no load error), has a real duration and a
// non-silent level, and while its scene is active the voice is playing, not muted, volume > 0 and advancing —
// in normal mode (jump to each scene, and a natural run with Space at each stop through boards 5–6) and in
// continuous mode (a natural run of the whole talk, ?auto=1, at 4× to keep it short).
const {chromium}=require('/workspace/tuotempo-lavagna1/tools/node_modules/playwright');
const URL=process.env.URL||'file:///workspace/tuotempo-lavagna1/index.html';
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox',...(process.env.CHROME_ARGS?process.env.CHROME_ARGS.split(' '):[])]});
let fails=0;const ok=(c,m,x)=>{console.log((c?'OK  ':'FAIL')+' '+m,x!==undefined?JSON.stringify(x):'');if(!c)fails++;};const errs=[],bad=[];
const open=async(q='')=>{const p=await b.newPage({viewport:{width:1280,height:720}});p.on('pageerror',e=>errs.push('PE '+e.message));
 p.on('response',r=>{if(r.status()>=400&&!/favicon/.test(r.url()))bad.push(r.status()+' '+r.url());});p.on('requestfailed',r=>{if(!/favicon/.test(r.url()))bad.push('failed '+r.url().slice(0,80));});
 await p.goto(URL+q);await p.waitForFunction(()=>window.Whiteboard&&Whiteboard.getState().phase==='ready',null,{timeout:120000});return p;};
const voiceNow=p=>p.evaluate(()=>{const a=audio,st=Whiteboard.getState(),sec=DATA.sections.find(s=>s.id===st.section);
 return {sec:st.section,phase:st.phase,has:!!a,same:!!(a&&sec&&a.getAttribute('src')===sec.audio),t:a?a.currentTime:null,paused:a?a.paused:null,muted:a?a.muted:null,vol:a?a.volume:null,err:a&&a.error?a.error.code:null,status:st.status};});
const playingOk=async(p,label)=>{const a=await voiceNow(p);await p.waitForTimeout(700);const b2=await voiceNow(p);
 const good=a.has&&a.same&&!a.paused&&!a.muted&&a.vol>0&&!a.err&&b2.t>a.t+0.2&&!/no voice/.test(b2.status);
 ok(good,label+' '+a.sec,good?undefined:{a,b:b2});return good;};

// 1) every section: loads, duration, level (decoded in the page)
{const p=await open();const r=await p.evaluate(async()=>{const ctx=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,44100,44100);const out=[];
 for(const s of DATA.sections){if(!s.audio){out.push({id:s.id,missing:true});continue;}
  try{const res=await fetch(s.audio);const buf=await res.arrayBuffer();const ab=await ctx.decodeAudioData(buf.slice(0));const d=ab.getChannelData(0);let sum=0;for(let i=0;i<d.length;i+=7)sum+=d[i]*d[i];
   const rms=Math.sqrt(sum/Math.ceil(d.length/7));const el=new Audio(s.audio);await new Promise((ok,ko)=>{el.onloadedmetadata=ok;el.onerror=()=>ko(new Error('media error '+(el.error&&el.error.code)));});
   out.push({id:s.id,status:res.status||200,bytes:buf.byteLength,dur:+ab.duration.toFixed(2),elDur:+el.duration.toFixed(2),db:+(20*Math.log10(rms||1e-9)).toFixed(1),cueEnd:Math.max(0,...(s.cues||[]).map(c=>c.end||0))});}
  catch(e){out.push({id:s.id,error:String(e)});}}return out;});
 for(const x of r)ok(!x.missing&&!x.error&&x.bytes>1000&&x.dur>1&&Math.abs(x.dur-x.elDur)<0.5&&x.db>-40&&(!x.cueEnd||x.cueEnd<=x.dur+0.6),`audio ${x.id}: ${x.dur}s, ${x.db} dBFS`,x.error||x.missing?x:undefined);
 ok(r.length>=34,'sections checked: '+r.length);await p.close();}

// 2) normal mode: jump into every scene, the voice must be playing there
{const p=await open();await p.mouse.click(640,300);await p.waitForTimeout(400);const ids=await p.evaluate(()=>FLAT.map(f=>f.sec.id).filter(id=>DATA.sections.find(s=>s.id===id).audio));
 for(const id of ids){const t=await p.evaluate(id=>{const x=FLAT.find(f=>f.sec.id===id);return x.start+Math.min(1.2,x.dur*0.3);},id);await p.evaluate(t=>Whiteboard.seekTo(t),t);
  try{await p.waitForFunction(id=>{const st=Whiteboard.getState();return st.section===id&&st.phase==='drawing'&&audio&&!audio.paused&&audio.currentTime>0.1;},id,{timeout:15000});}catch(e){}
  await playingOk(p,'normal (jump) voice playing in');}
 await p.close();}

// 3) normal mode, natural run with Space at every stop, boards 5 and 6 at 2×
{const p=await open('?speed=2');await p.mouse.click(640,300);const t5=await p.evaluate(()=>FLAT.find(f=>f.sec.id==='l5-manager').start+0.4);await p.evaluate(t=>Whiteboard.seekTo(t),t5);
 const seen={};const t0=Date.now();while(Date.now()-t0<300000){const s=await voiceNow(p);
  if(s.phase==='drawing'&&s.has&&!seen[s.sec]&&s.sec&&/^l[56]-/.test(s.sec)){seen[s.sec]=1;await playingOk(p,'normal (run, Space at stops) voice playing in');}
  if(['photo','pause','name','boardEnd'].includes(s.phase)&&!(await p.evaluate(()=>clipBusy()))){await p.waitForTimeout(500);await p.keyboard.press('Space');await p.waitForTimeout(400);}
  if(s.phase==='ended')break;await p.waitForTimeout(150);}
 ok(Object.keys(seen).length===10,'normal run reached all 10 scenes of boards 5–6',Object.keys(seen));await p.close();}

// 4) continuous mode, natural run of the whole talk (?auto=1, 4×), no key presses after the start
{const p=await open('?auto=1&speed=4');await p.mouse.click(640,300);const ids=await p.evaluate(()=>FLAT.map(f=>f.sec.id));const seen={};const t0=Date.now();
 while(Date.now()-t0<600000){const s=await voiceNow(p);
  if(s.phase==='drawing'&&s.has&&s.sec&&!seen[s.sec]){seen[s.sec]=1;await playingOk(p,'continuous voice playing in');}
  if(s.phase==='ended')break;await p.waitForTimeout(120);}
 const missed=ids.filter(id=>!seen[id]);ok(missed.length===0,'continuous run: voice checked in every scene ('+Object.keys(seen).length+'/'+ids.length+')',missed);await p.close();}

ok(bad.length===0,'no 404 / failed requests',bad.slice(0,5));ok(errs.length===0,'no page errors',errs.slice(0,5));
console.log(fails?'FAILS '+fails:'ALL OK');await b.close();process.exit(fails?1:0);})();
