// Continuous playback (?auto=1 or C): every photo/name/empty/board-end stop, and the final
// carousel grid, advance on their own after ~6 s. Space pauses and resumes the 6 s hold.
// Manual mode (the default) still waits. The promo clip must finish before the 6 s hold starts.
const {chromium}=require('/workspace/tuotempo-lavagna1/tools/node_modules/playwright');
const URL=process.env.URL||'file:///workspace/tuotempo-lavagna1/index.html';
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
let fails=0;const ok=(c,m,x)=>{console.log((c?'OK  ':'FAIL')+' '+m,x!==undefined?JSON.stringify(x):'');if(!c)fails++;};const errs=[];
const open=async(q='')=>{const p=await b.newPage({viewport:{width:1920,height:1080}});p.on('pageerror',e=>errs.push(e.message));
 await p.goto(URL+q);await p.waitForFunction(()=>window.Whiteboard&&Whiteboard.getState().phase==='ready',null,{timeout:120000});return p;};
const st=p=>p.evaluate(()=>Whiteboard.getState());
const goStop=async(p,id)=>{const t=await p.evaluate(id=>{const x=FLAT.find(f=>f.sec.id===id);if(!x)throw new Error('no '+id);return x.start+x.dur-0.05;},id);
 await p.evaluate(t=>Whiteboard.seekTo(t),t);await p.waitForFunction(()=>['photo','pause','name','boardEnd'].includes(Whiteboard.getState().phase),null,{timeout:20000});};
const start=async p=>{await p.mouse.click(960,400);await p.waitForFunction(()=>Whiteboard.getState().phase!=='ready'&&Whiteboard.getState().phase!=='loading',null,{timeout:20000});};

// 1) default: a photo stop does not advance by itself
{const p=await open();await start(p);ok(!(await st(p)).continuous,'default is manual');
 await goStop(p,'football');const a=await st(p);await p.waitForTimeout(7000);const z=await st(p);
 ok(z.waiting&&z.section==='football'&&z.phase==='photo','manual: still on the football stop after 7 s',{phase:z.phase,sec:z.section,waiting:z.waiting});
 await p.close();}

// 2) ?auto=1: the same stop advances after ~6 s
{const p=await open('?auto=1');await start(p);ok((await st(p)).continuous,'?auto=1 turns continuous on');
 await goStop(p,'football');const t0=Date.now();
 await p.waitForFunction(()=>Whiteboard.getState().section!=='football'||!Whiteboard.getState().waiting,null,{timeout:12000});
 const dt=Date.now()-t0;const z=await st(p);
 ok(dt>=4500&&dt<=8500&&!z.waiting&&z.section!=='football',`auto: football stop advanced after ${(dt/1000).toFixed(1)} s`,{phase:z.phase,sec:z.section,dt});
 const link=await p.evaluate(()=>Whiteboard.shareLink());
 ok(/[?&]auto=1(?:&|#|$)/.test(link),'share link carries auto=1',link);
 await p.close();}

// 3) Space pauses the 6 s hold, Space resumes, then it advances
{const p=await open('?auto=1');await start(p);await goStop(p,'football');await p.waitForTimeout(1500);
 await p.keyboard.press('Space');await p.waitForTimeout(400);let z=await st(p);
 ok(z.paused&&z.waiting&&z.section==='football','Space pauses during the hold',{paused:z.paused,phase:z.phase});
 await p.waitForTimeout(3500);z=await st(p);
 ok(z.paused&&z.waiting&&z.section==='football','still paused 3.5 s later',{paused:z.paused,sec:z.section});
 await p.keyboard.press('Space');const t0=Date.now();
 await p.waitForFunction(()=>Whiteboard.getState().section!=='football'||!Whiteboard.getState().waiting,null,{timeout:12000});
 const dt=Date.now()-t0;
 ok(dt>=3500&&dt<=8000,`resumed hold finished in ${(dt/1000).toFixed(1)} s (about the remaining 4.5 s)`);
 await p.close();}

// 4) C toggles: from manual, C then the stop advances; from auto, C off and it waits
{const p=await open();await start(p);await goStop(p,'football');await p.keyboard.press('c');
 ok((await st(p)).continuous,'C turns continuous on');
 await p.waitForFunction(()=>Whiteboard.getState().section!=='football'||!Whiteboard.getState().waiting,null,{timeout:12000});
 ok(true,'after C, the current stop advanced by itself');
 await goStop(p,'remote');await p.keyboard.press('c');ok(!(await st(p)).continuous,'C turns it off');
 await p.waitForTimeout(7000);const z=await st(p);
 ok(z.waiting&&z.section==='remote','manual again: still on the stop after 7 s',{sec:z.section,waiting:z.waiting});
 await p.close();}

// 5) empty pause (no photo) also auto-advances; name card too
{const p=await open('?auto=1');await start(p);
 await goStop(p,'l5-trasloco');ok((await st(p)).phase==='pause','l5-trasloco is an empty pause');
 await p.waitForFunction(()=>Whiteboard.getState().section!=='l5-trasloco'||!Whiteboard.getState().waiting,null,{timeout:12000});
 const tName=await p.evaluate(()=>{const x=FLAT.find(f=>f.sec.id==='name');return x.start+0.8;});
 await p.evaluate(t=>Whiteboard.seekTo(t),tName);
 await p.waitForFunction(()=>Whiteboard.getState().phase==='name',null,{timeout:40000});
 ok((await st(p)).phase==='name'&&(await st(p)).waiting,'name card stop');
 const t0=Date.now();
 await p.waitForFunction(()=>Whiteboard.getState().phase!=='name'||!Whiteboard.getState().waiting,null,{timeout:12000});
 const dt=Date.now()-t0;ok(dt>=4500&&dt<=8500,`name card advanced after ${(dt/1000).toFixed(1)} s`);
 await p.close();}

// 6) promo clip is not cut: after the still + clip (~13 s) the 6 s hold starts
{const p=await open('?auto=1');await start(p);await goStop(p,'l2-clients');
 await p.waitForTimeout(3000);let z=await p.evaluate(()=>{const v=document.querySelector('#photoContent video');return {phase:Whiteboard.getState().phase,section:Whiteboard.getState().section,video:!!(v&&!v.paused&&!v.ended),waiting:!!Whiteboard.getState().waiting};});
 ok(z.section==='l2-clients'&&(z.video||z.phase==='photo'),'clip stop still up at 3 s (clip playing or still shown)',z);
 await p.waitForTimeout(8000);z=await p.evaluate(()=>{const v=document.querySelector('#photoContent video');return {section:Whiteboard.getState().section,waiting:!!Whiteboard.getState().waiting,ended:v?v.ended:null,t:v?+v.currentTime.toFixed(1):null};});
 ok(z.section==='l2-clients'&&z.waiting,'clip has not skipped the stop at ~11 s',z);
 const t0=Date.now();
 await p.waitForFunction(()=>Whiteboard.getState().section!=='l2-clients'||!Whiteboard.getState().waiting,null,{timeout:20000});
 const dt=Date.now()-t0;
 ok(dt>=4000&&dt<=10000,`after the clip, the 6 s hold ended in ${(dt/1000).toFixed(1)} s`);
 await p.close();}

// 7) final carousel grid advances, then the finale runs (single board 6)
{const p=await open('?lavagna=6&auto=1');await start(p);ok((await st(p)).continuous,'lavagna=6&auto=1');
 const tot=(await st(p)).total;await p.evaluate(t=>Whiteboard.seekTo(t),tot-0.1);
 await p.waitForFunction(()=>Whiteboard.getState().phase==='carousel',null,{timeout:15000});
 const c=(await st(p)).carousel;ok(c&&c.total>20000,'carousel starts',c);
 await p.waitForFunction(()=>Whiteboard.getState().phase==='photo',null,{timeout:60000});
 const t0=Date.now();
 await p.waitForFunction(()=>['final','ended'].includes(Whiteboard.getState().phase),null,{timeout:20000});
 const dt=Date.now()-t0;const z=await st(p);
 ok(dt>=4000&&dt<=12000&&['final','ended'].includes(z.phase),`grid stop advanced after ${(dt/1000).toFixed(1)} s`,{phase:z.phase,dt});
 await p.close();}

ok(errs.length===0,'no page errors '+JSON.stringify(errs));
console.log(fails?'FAILS '+fails:'ALL OK');await b.close();process.exit(fails?1:0);})();
