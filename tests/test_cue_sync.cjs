// Subtitle/drawing sync probe: at every cue switch, how far is the voice clock from the cue's own start (s)?
// Also, at the end of each scene's last cue, how far is the voice from its end. Usage: URL=... SPEED=2 node tests/test_cue_sync.cjs [id,id,...]
const {chromium}=require('/workspace/tuotempo-lavagna1/tools/node_modules/playwright');
const URL=process.env.URL||'file:///workspace/tuotempo-lavagna1/index.html';const SPEED=process.env.SPEED||'2';const IDS=(process.argv[2]||'').split(',').filter(Boolean);
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(URL+'?auto=1&speed='+SPEED);await p.waitForFunction(()=>window.Whiteboard&&Whiteboard.getState().phase==='ready',null,{timeout:120000});
await p.evaluate(()=>{window.__sw=[];const o=showSubtitleAt;let lastCue=null;window.showSubtitleAt=function(cue,t){if(cue&&cue!==lastCue&&audio&&currentSection&&cue.start!=null){__sw.push({id:currentSection.id,lag:+(audio.currentTime-cue.start).toFixed(2)});}lastCue=cue;return o.apply(this,arguments);};});
await p.mouse.click(640,300);const t0=Date.now();
const ids=IDS.length?IDS:null;
if(ids){for(const id of ids){const t=await p.evaluate(id=>FLAT.find(f=>f.sec.id===id).start,id);await p.evaluate(t=>Whiteboard.seekTo(t),t);
 await p.waitForFunction(id=>{const s=Whiteboard.getState();return s.section===id&&['photo','pause','name','boardEnd'].includes(s.phase);},id,{timeout:200000});}}
else while(Date.now()-t0<900000){const s=await p.evaluate(()=>Whiteboard.getState());if(s.phase==='ended')break;await p.waitForTimeout(500);}
const sw=await p.evaluate(()=>__sw);const lags=sw.map(x=>x.lag);const abs=lags.map(Math.abs).sort((a,b)=>a-b);
console.log('cue switches',lags.length,'median |lag|',abs[Math.floor(abs.length/2)],'p90',abs[Math.floor(abs.length*.9)],'max',abs[abs.length-1],'min',Math.min(...lags),'max',Math.max(...lags),'errors',errs.length);
const worst=sw.filter(x=>Math.abs(x.lag)>0.6);console.log('|lag|>0.6s:',JSON.stringify(worst));await b.close();})();
