// ?lang=it presets Italian subtitles; works together with ?auto=1. Default URL stays EN.
// I still toggles the language. Share links carry lang=it (and auto=1 when continuous).
const {chromium}=require('/workspace/tuotempo-lavagna1/tools/node_modules/playwright');
const URL=process.env.URL||'file:///workspace/tuotempo-lavagna1/index.html';
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 let fails=0;const ok=(c,m,x)=>{console.log((c?'OK  ':'FAIL')+' '+m,x!==undefined?JSON.stringify(x):'');if(!c)fails++;};
 const errs=[];
 const open=async(q='')=>{
  const p=await b.newPage({viewport:{width:1280,height:720}});
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto(URL+q);
  await p.waitForFunction(()=>window.Whiteboard&&Whiteboard.getState().phase==='ready',null,{timeout:120000});
  return p;
 };
 const info=p=>p.evaluate(()=>{
  const s=Whiteboard.getState();
  return {lang:s.lang,continuous:s.continuous,phase:s.phase,
   btn:document.getElementById('langBtn').textContent,
   autoBtn:document.getElementById('autoBtn').textContent,
   link:Whiteboard.shareLink()};
 });

 {const p=await open();const z=await info(p);
  ok(z.lang==='en'&&z.btn==='Subtitles EN'&&!z.continuous&&z.autoBtn==='Continuous off','plain URL is EN, autorun off',z);
  ok(!/[?&]lang=/.test(z.link),'plain share link has no lang=',z.link);
  await p.close();}

 {const p=await open('?lang=it&auto=1');const z=await info(p);
  ok(z.lang==='it'&&z.btn==='Subtitles IT'&&z.continuous&&z.autoBtn==='Continuous on','?lang=it&auto=1 starts IT + autorun',z);
  ok(/[?&]lang=it(?:&|#|$)/.test(z.link)&&/[?&]auto=1(?:&|#|$)/.test(z.link),'share link carries lang=it and auto=1',z.link);
  await p.keyboard.press('i');const t=await info(p);
  ok(t.lang==='en'&&t.btn==='Subtitles EN'&&t.continuous,'I toggles IT → EN and keeps autorun',t);
  ok(!/[?&]lang=/.test(t.link)&&/[?&]auto=1(?:&|#|$)/.test(t.link),'share after I drops lang, keeps auto=1',t.link);
  await p.keyboard.press('i');const t2=await info(p);
  ok(t2.lang==='it'&&t2.btn==='Subtitles IT','I toggles EN → IT',t2);
  await p.close();}

 {const p=await open('?lang=IT');const z=await info(p);
  ok(z.lang==='it'&&z.btn==='Subtitles IT'&&!z.continuous,'?lang=IT (case-insensitive) is IT, autorun off',z);
  await p.close();}

 {const p=await open('?lang=fr');const z=await info(p);
  ok(z.lang==='en'&&z.btn==='Subtitles EN','unknown lang falls back to EN',z);
  await p.close();}

 ok(errs.length===0,'no page errors',errs);
 await b.close();
 if(fails){console.error(fails+' failed');process.exit(1);}
 console.log('PASS lang param + autorun');
})().catch(e=>{console.error(e);process.exit(1);});
