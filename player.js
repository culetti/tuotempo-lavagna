/* POC v2 extended: same canvas world + masked reveal, explicit cancellable playback. */
'use strict';
const DATA=JSON.parse(document.getElementById('scene-data').textContent);
const $=id=>document.getElementById(id),ctx=$('cv').getContext('2d');
const W=1920,H=1080,RED='#bd282b';
let lang=(new URLSearchParams(location.search).get('lang')||'').toLowerCase()==='it'?'it':'en',runToken=0,waiter=null,currentCue=null,currentSection=null,phase='loading',hand=null,audio=null,finalProgress=0,finals={};
// Boards share one world; each has its own marker colour, region and closing mark.
const ALL_BOARDS=DATA.boards||[{id:'lavagna1',years:DATA.final.years,color:RED,sections:DATA.sections.map(s=>s.id),region:{x:0,y:0,w:DATA.board.width,h:DATA.board.height},final:{circle:DATA.final.tooth,yearsAt:[1800,2480]}}];
// Single-board link: ?lavagna=3 or #lavagna3 plays only that board and ends on its own closing.
const ONLY=(()=>{const m=(new URLSearchParams(location.search).get('lavagna')||'').match(/^\d+$/)||location.hash.match(/^#lavagna(\d+)$/i);const n=m&&Number(m[1]??m[0]);return n&&ALL_BOARDS[n-1]?ALL_BOARDS[n-1]:null;})();
const BOARDS=ONLY?[ONLY]:ALL_BOARDS;const PLAY_SECTIONS=BOARDS.reduce((n,b)=>n+b.sections.length,0);
const boardOf=id=>BOARDS.find(b=>b.sections.includes(id))||BOARDS[0];
let nameGag=null;let cam={cx:900,cy:480,w:2000},objects={},handImage=null,startAt=0;
let speed=Math.max(.02,Math.min(20,Number(new URLSearchParams(location.search).get('speed'))||1));
// Continuous playback (?auto=1 or C): photo stops, the name card, empty pauses, the end of a board and the final grid after the carousel all advance on their own after AUTO_HOLD ms. Space pauses and resumes. Manual mode (the default) still waits for Space on each stop.
const AUTO_HOLD=6000;
let continuous=new URLSearchParams(location.search).get('auto')==='1';
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
class Cancelled extends Error{}
function loadImage(src){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('Cannot load image: '+src.slice(0,80)));im.src=src;});}
function setPhase(p){phase=p;document.body.dataset.phase=p;updateStatus();}
function updateStatus(){const autoStop='Continuous · Space to pause';
 const names={loading:'Loading…',ready:'Ready · EN',camera:'',drawing:'',hold:'',photo:continuous?autoStop:'Stop · Space to continue',carousel:'Modules · → to skip',pause:continuous?autoStop:'Stop · Space to continue',boardEnd:continuous?autoStop:'End of board · Space to continue',name:continuous?autoStop:'The name · Space to continue',final:'',ended:'All boards done · R to restart'};const sc=['camera','drawing','hold','photo','pause','name','carousel'].includes(phase)&&stage!=='finale'?sceneNow():'';$('status').textContent=paused?'Paused · '+sc+' · Space to resume':[sc,names[phase]??''].filter(Boolean).join(' · ')+(noVoice&&['drawing','hold'].includes(phase)?' · no voice':'');}
function subtitle(cue=currentCue){showSubtitleAt(cue, cue===currentCue?subProgress:0);}
let subProgress=0;
function splitSubtitle(text, maxLen=72){
 const raw=String(text||'').replace(/\s+/g,' ').trim();
 if(!raw)return [''];
 if(raw.length<=maxLen)return [raw];
 const chunks=[];
 let remaining=raw;
 const minCut=Math.max(20, Math.floor(maxLen*0.38));
 while(remaining.length>maxLen){
  const slice=remaining.slice(0, maxLen+1);
  let cut=-1;
  const re=/[.!?;:]["”')\]]?(?=\s|$)|,\s*| — | – | - /g;
  let m,last=-1;
  while((m=re.exec(slice))){
   const end=m.index+m[0].length;
   if(end<=maxLen && m.index>=minCut) last=end;
  }
  if(last>0) cut=last;
  else{
   const space=slice.lastIndexOf(' ', maxLen);
   cut=space>=minCut?space:maxLen;
  }
  chunks.push(remaining.slice(0,cut).trim());
  remaining=remaining.slice(cut).trim();
 }
 if(remaining) chunks.push(remaining);
 for(let i=chunks.length-1;i>0;i--){
  if(chunks[i].length<16 && chunks[i-1].length+1+chunks[i].length<=maxLen+24){
   chunks[i-1]+=' '+chunks[i];
   chunks.splice(i,1);
  }
 }
 return chunks.length?chunks:[''];
}
function showSubtitleAt(cue, t){
 currentCue=cue;
 subProgress=Math.min(1, Math.max(0, Number(t)||0));
 const el=$('sub');
 if(!cue){el.textContent='';el.classList.remove('on');updateStatus();return;}
 const chunks=splitSubtitle(cue[lang]||'');
 const weights=chunks.map(c=>Math.max(10,c.length));
 const total=weights.reduce((a,b)=>a+b,0)||1;
 let acc=0, idx=chunks.length-1;
 const p=Math.min(0.999, subProgress)*total;
 for(let i=0;i<chunks.length;i++){acc+=weights[i];if(p<acc){idx=i;break;}}
 const next=chunks[idx]||'';
 if(el.textContent!==next) el.textContent=next;
 el.classList.toggle('on',!!next);
 updateStatus();
}
function cueProgress(cue, t, sectionAudio){
 if(cue&&cue.start!=null&&cue.end!=null&&sectionAudio&&Number.isFinite(sectionAudio.currentTime)){
  return (sectionAudio.currentTime-cue.start)/Math.max(0.05, cue.end-cue.start);
 }
 return t;
}
function check(token){if(token!==runToken)throw new Cancelled();}
function tween(ms,fn,token){return new Promise((resolve,reject)=>{let last=performance.now(),el=0;function tick(now){if(token!==runToken)return reject(new Cancelled());if(paused){last=now;requestAnimationFrame(tick);return;}el+=Math.max(0,now-last)*speed;last=now;const t=Math.min(1,el/ms);fn(t);render();if(t<1)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});}
// penFrom/penTo (world coords, optional): while the camera pans the hand travels from where it stopped to where it will
// draw next, so it is never hidden or parked while the voice goes on.
async function moveCamera(target,token,ms=560,penFrom=null,penTo=null){setPhase('camera');const from={...cam};await tween(ms,t=>{const e=ease(t);for(const k of ['cx','cy','w'])cam[k]=from[k]+(target[k]-from[k])*e;if(penFrom&&penTo)hand={x:penFrom.x+(penTo.x-penFrom.x)*e,y:penFrom.y+(penTo.y-penFrom.y)*e};},token);}
function cameraFor(o){const height=o.h*o.scale;const width=Math.max(o.width*1.14,height*1.7778*1.28);return {cx:o.x+o.width/2,cy:o.y+height/2+height*.055,w:width};}
function drawSheet(g,s){if(s.alpha<=0)return;ctx.save();ctx.globalAlpha=s.alpha;ctx.translate(g.cx+s.dx,g.cy);ctx.rotate(s.rot);ctx.fillStyle='#fffdf6';ctx.strokeStyle='#555';ctx.lineWidth=3;ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(-g.sw/2,-g.sh/2);ctx.lineTo(g.sw/2+3,-g.sh/2+2);ctx.lineTo(g.sw/2,g.sh/2);ctx.lineTo(-g.sw/2-2,g.sh/2-2);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();}
function drawNameSheets(g){drawSheet(g,g.frame.oldSheet);drawSheet(g,g.frame.newSheet);}
let paperDone=false;
function markPaper(){const L=Object.values(objects);L.forEach((c,j)=>{c.paper=L.slice(0,j).some(a=>{const ix=Math.min(a.x+a.width,c.x+c.width)-Math.max(a.x,c.x),iy=Math.min(a.y+a.h*a.scale,c.y+c.h*c.scale)-Math.max(a.y,c.y);return ix>0&&iy>0&&ix*iy>.2*Math.min(a.width*a.h*a.scale,c.width*c.h*c.scale);});});paperDone=L.length>0;}
function render(){ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);const z=W/cam.w;ctx.setTransform(z,0,0,z,W/2-cam.cx*z,H/2-cam.cy*z);
 // Each group is part of the same permanent whiteboard, never a slide replacement.
 // Drawings are composited with 'multiply': their white paper never cuts ink already on the board (descenders of g j p q y,
 // accents, lines of a neighbouring drawing); on the white board they look the same. Only a drawing laid largely on top of an
 // earlier one (>20% of the smaller, e.g. Valencia over the map) keeps its opaque paper, so the scene underneath does not show through.
 if(!paperDone)markPaper();
 if(nameGag)drawNameSheets(nameGag);
 for(const o of Object.values(objects)){if(!o.shown)continue;if(o.dirty){const c=o.comp.getContext('2d');c.globalCompositeOperation='copy';c.drawImage(o.mask,0,0);c.globalCompositeOperation='source-in';c.drawImage(o.image,0,0);o.dirty=false;}if(!o.paper)ctx.globalCompositeOperation='multiply';ctx.drawImage(o.comp,o.x,o.y,o.width,o.h*o.scale);ctx.globalCompositeOperation='source-over';}
 ctx.font='54px Hand';
 for(const l of (DATA.labels||[])){const sec=DATA.sections.find(s=>s.id===l.section);if(sec&&(l.small||sec.art.some(a=>objects[a]&&objects[a].shown))){ctx.fillStyle=boardOf(l.section).color;if(l.small){drawSign(l);}else{ctx.font='54px Hand';ctx.fillText(l.text,l.x,l.y);}}}
 ctx.font='54px Hand';
 for(const b of BOARDS){const fp=finals[b.id]||0;if(fp<=0)continue;const p=b.final.circle,col=b.color;ctx.strokeStyle=col;ctx.lineWidth=8;ctx.lineCap='round';ctx.beginPath();ctx.ellipse(p.x,p.y,p.rx,p.ry,-.13,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,fp*1.6));ctx.stroke();if(fp>.65){ctx.font='72px Hand';ctx.fillStyle=col;const text=boardLabel(b);ctx.fillText(text.slice(0,Math.ceil((fp-.65)/.35*text.length)),b.final.yearsAt[0],b.final.yearsAt[1]);}}
 drawClosing();
 if(nameGag){const g=nameGag,f=g.frame,lh=Math.min(78,(g.sh-70)/f.list.length),top=g.cy-lh*(f.list.length-1)/2+20;g.hand=null;ctx.save();ctx.font='60px Hand';ctx.textAlign='left';
  if(f.oldSheet.alpha>0){ctx.save();ctx.globalAlpha=f.oldSheet.alpha;ctx.translate(g.cx+f.oldSheet.dx,g.cy);ctx.rotate(f.oldSheet.rot);ctx.translate(-g.cx,-g.cy);
   f.list.forEach((it,i)=>{if(it.write<=0)return;const y=top+i*lh,w=ctx.measureText(it.label).width,x=g.cx-w/2;ctx.save();ctx.beginPath();ctx.rect(x-10,y-Math.max(lh,75),(w+20)*it.write,Math.max(lh,75)+30);ctx.clip();ctx.fillStyle='#333';ctx.fillText(it.label,x,y);ctx.restore();
    if(it.cut>0){ctx.strokeStyle=RED;ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x-12,y-18);ctx.lineTo(x-12+(w+24)*it.cut,y-15-3*it.cut);ctx.stroke();}
    if(f.handAt&&f.handAt.i===i&&f.oldSheet.dx===0)g.hand={x:x+w*f.handAt.p,y:f.handAt.kind==='cut'?y-16:y-8};});
   ctx.restore();}
  ctx.restore();}
 if(hand&&handImage){ctx.save();ctx.translate(hand.x,hand.y);ctx.rotate(DATA.hand.rotation);const hs=DATA.hand.width/handImage.width/(Math.max(1,z*.48));ctx.drawImage(handImage,-DATA.hand.tip[0]*hs,-DATA.hand.tip[1]*hs,handImage.width*hs,handImage.height*hs);ctx.restore();}
}
function prepareSegments(o){const segs=[];let prev=null,total=0;for(const p of o.path){if(p===null){prev=null;continue;}if(prev){const len=Math.hypot(p[0]-prev[0],p[1]-prev[1]);if(len){segs.push({a:prev,b:p,len,start:total});total+=len;}}prev=p;}o.segments=segs;o.total=total;o.drawn=0;o.si=0;}
function revealTo(o,progress){o.shown=true;const m=o.mask.getContext('2d');m.strokeStyle='#000';m.lineWidth=o.radius*2.1;m.lineCap='round';m.lineJoin='round';const target=o.total*progress;let point=null;
 while(o.si<o.segments.length){const s=o.segments[o.si];if(s.start>target)break;const f=Math.min(1,(target-s.start)/s.len);const p=[s.a[0]+(s.b[0]-s.a[0])*f,s.a[1]+(s.b[1]-s.a[1])*f];m.beginPath();m.moveTo(...s.a);m.lineTo(...p);m.stroke();point=p;if(f>=1)o.si++;else break;}
 if(progress>=1){m.fillStyle='#000';m.fillRect(0,0,o.w,o.h);}o.progress=progress;o.dirty=true;if(point)hand={x:o.x+point[0]*o.scale,y:o.y+point[1]*o.scale};
}
function clearAudio(){if(audio){try{audio.pause();}catch(e){}audio=null;}voiceHint(false);stopPhotoVideo();if(!paused)musicApply(280);}
// Photo stops with photo.video: the still is shown for photo.videoDelay seconds, then the clip plays in the same frame,
// with its own sound; at the end it stays on its last frame. R, ←, →, Space (leaving the stop) stop it.
let photoVideo=null,photoSeq=0;const clipEls={};
// Video elements for photo clips are created and "unlocked" on the first click/key of the user, so that later, when the
// stop is reached from a timer, they may play with sound (Safari/Chrome autoplay rules). The unlock is play()+pause() in
// the same tick with the element muted and at volume 0: the clip never actually runs. (Before 27/11/2026 the unlock let
// the clip run muted until the play() promise resolved and unmuted it in that callback: in some browsers the promo voice
// was heard right at the start.) A clip is unmuted only by playPhotoVideo, inside its own stop; any other 'play' of a
// clip element (not the current photoVideo) is stopped and muted at once.
function clipSilence(v){try{v.pause();}catch(e){}v.muted=true;v.volume=0;}
function clipEl(src){let v=clipEls[src];if(!v){v=document.createElement('video');v.src=src;v.playsInline=true;v.preload='auto';v.muted=true;v.volume=0;
 const guard=()=>{if(photoVideo!==v){clipSilence(v);if(v.currentTime)try{v.currentTime=0;}catch(e){}}};v.addEventListener('play',guard);v.addEventListener('playing',guard);clipEls[src]=v;}return v;}
function unlockClips(){for(const s of DATA.sections){const src=s.photo&&s.photo.video;if(!src)continue;const v=clipEl(src);if(v._unlocked)continue;v._unlocked=true;
 v.muted=true;v.volume=0;let p;try{p=v.play();}catch(e){}clipSilence(v);if(p&&p.catch)p.catch(()=>{}).finally(()=>{if(photoVideo!==v)clipSilence(v);});}}
['pointerdown','keydown','touchend'].forEach(ev=>document.addEventListener(ev,unlockClips,{capture:true}));
function stopPhotoVideo(){photoSeq++;clipPending=false;$('soundHint').classList.remove('on');if(photoVideo){try{photoVideo.pause();photoVideo.currentTime=0;}catch(e){}}photoVideo=null;for(const v of Object.values(clipEls))clipSilence(v);}
// A pause that counts only frames actually shown (a frame blocked by decoding the photo counts at most 100 ms).
function holdFrames(ms,token){return new Promise((res,rej)=>{let el=0,last=null;const tick=now=>{if(token!==runToken)return rej(new Cancelled());if(paused){last=now;requestAnimationFrame(tick);return;}if(last!==null)el+=Math.min(100,Math.max(0,now-last))*speed;last=now;if(el>=ms)res();else requestAnimationFrame(tick);};requestAnimationFrame(tick);});}
async function playPhotoVideo(ph,token){const seq=++photoSeq;clipPending=true;try{await holdFrames((ph.videoDelay??1.5)*1000,token);}catch(e){return;}finally{if(seq===photoSeq)clipPending=false;}
 if(seq!==photoSeq||token!==runToken||!$('photo').classList.contains('on'))return;
 const v=clipEl(ph.video);v.pause();v.currentTime=0;v.muted=false;v.volume=1;v.playbackRate=speed;v.setAttribute('aria-label',ph.caption);photoVideo=v;
 const img=$('photoContent').querySelector('img');
 const show=()=>{if(photoVideo!==v)return;if(img&&img.isConnected)img.replaceWith(v);else if(!v.isConnected)$('photoContent').append(v);};
 v.addEventListener('playing',show,{once:true});
 try{await v.play();if(paused&&photoVideo===v)v.pause();}catch(e){if(photoVideo!==v)return;
  // Sound refused by the browser: play muted and offer «click for sound».
  try{v.muted=true;await v.play();if(paused&&photoVideo===v)v.pause();}catch(e2){if(photoVideo===v)photoVideo=null;return;}
  const h=$('soundHint');h.classList.add('on');h.onclick=ev=>{ev.stopPropagation();v.muted=false;v.play().catch(()=>{});h.classList.remove('on');};}}
// Module carousel (photo.carousel, end of scene 6.5): the «Tuotempo 20» cards come to the front one by one in
// chronological order, each with its year written in marker, then slide away for the next one; the last card (Claim Hub)
// becomes its cell in the full grid, which zooms out; then the usual photo stop (the grid, Space to continue).
// Time runs only on shown frames: Space/click pauses it, → skips to the grid, ← restarts it (or the scene), R/seek cancel it.
const CAR={period:1600,enter:380,exit:330,write:520,lastHold:2400,zoom:2600,tail:500};
let car=null;
const carTotal=c=>(c.items.length-1)*CAR.period+CAR.enter+CAR.lastHold+CAR.zoom+CAR.tail;
// Closing music (Lele 1/12/2026: «El Bimbo», Jean-Marc Dompierre): starts with the module carousel (after the 6.5 voice).
// Lele 1/12 later: raise the level so the music is clearly heard when there is no voice (MUSIC_VOL); a light duck
// (MUSIC_DUCK) only while the narration is actually playing. 2 s fade-in, follows pause/resume, 2.5 s fade-out when
// the closing grid stop is left, stops at once on R/seek/scene change.
const MUSIC_VOL=0.9,MUSIC_DUCK=0.32;let musicEl=null,musicFadeT=null;
function musicFade(to,ms,then){const m=musicEl;if(!m)return;clearInterval(musicFadeT);const from=m.volume,t0=performance.now();
 musicFadeT=setInterval(()=>{const k=Math.min(1,(performance.now()-t0)/ms);m.volume=Math.max(0,Math.min(1,from+(to-from)*k));if(k>=1){clearInterval(musicFadeT);musicFadeT=null;if(then)then();}},40);}
function voiceIsOn(){return !!(audio&&!audio.paused&&!audio.ended&&!audio.muted);}
function musicLevel(){return voiceIsOn()?MUSIC_DUCK:MUSIC_VOL;}
function musicApply(ms){if(!musicEl||musicEl.paused)return;musicFade(musicLevel(),ms||280);}
function musicStart(src){if(!src)return;const m=music();if(m.getAttribute('src')!==src){m.src=src;m.load();}
 try{m.currentTime=0;}catch(e){}m.volume=0;m.muted=false;m.playbackRate=speed;m.defaultPlaybackRate=speed;
 const p=m.play();if(p&&p.catch)p.catch(()=>{});musicFade(musicLevel(),2000);}
function musicStop(fadeMs){const m=musicEl;if(!m||m.paused)return;if(fadeMs)musicFade(0,fadeMs,()=>{try{m.pause();}catch(e){}});else{clearInterval(musicFadeT);try{m.pause();}catch(e){}m.volume=0;}}
function carouselOff(fade){const ov=$('carousel');if(!ov)return;car=null;if(!ov.classList.contains('on'))return;
 if(fade){ov.classList.add('fade');setTimeout(()=>{if(!car)ov.classList.remove('on','fade');},520);}else ov.classList.remove('on','fade');}
function carouselBuild(c){const ov=$('carousel');ov.replaceChildren();ov.classList.remove('fade');const mk=(tag,cls,parent=ov)=>{const e=document.createElement(tag);if(cls)e.className=cls;parent.append(e);return e;};
 const els={title:mk('div','ctitle'),note:mk('div','cnote'),tl:mk('div','ctl'),grid:mk('img','cgrid'),cards:[],years:[]};
 els.title.textContent=c.title||'Twenty years of modules';els.note.textContent=c.note||'';els.grid.src=c.grid.src;els.grid.alt='The full grid of modules';
 const line=mk('i','cline',els.tl);els.ticks=c.items.map(()=>mk('b','',els.tl));const ys=c.items.map(it=>parseInt(it.year,10));const y0=Math.min(...ys),y1=Math.max(...ys);
 els.tickAt=ys.map(y=>(y-y0)/Math.max(1,y1-y0));const a=mk('span','cend',els.tl);a.textContent=y0;a.style.left='0%';const b=mk('span','cend',els.tl);b.textContent=y1;b.style.left='100%';line.style.width='100%';
 for(const it of c.items){const im=mk('img','ccard');im.src=it.src;im.alt=it.name+' · '+it.year;els.cards.push(im);const nm=mk('div','cname');nm.textContent=it.name;(els.names=els.names||[]).push(nm);const y=mk('div','cyear');y.textContent=it.year;els.years.push(y);}
 return els;}
function carFrame(c,els,ms){const ov=$('carousel'),FW=ov.clientWidth||1920,FH=ov.clientHeight||1080,n=c.items.length,col=c.color||'#cc1f63';
 const cl=v=>Math.min(1,Math.max(0,v)),eo=t=>1-Math.pow(1-t,3),ei=t=>t*t*t;
 const zoomAt=(n-1)*CAR.period+CAR.enter+CAR.lastHold,zt=cl((ms-zoomAt)/CAR.zoom),ze=ease(zt);
 // Card + year layout: the year (measured in the real font) must fit whole inside the frame with a margin, so a wide
 // card is moved left and, if needed, shrunk; only as a last resort the year gets smaller (1920×1080 and 1280×720 alike).
 if(els.ywFW!==FW||els.ywFH!==FH){els.yr=els.years.map(ye=>{ye.style.fontSize='100px';return Math.max(ye.scrollWidth,ye.getBoundingClientRect().width)/100;});els.ywFW=FW;els.ywFH=FH;}
 const cardBox=i=>{const it=c.items[i];let h=FH*(it.tall?.7:.56),w=h*it.w/it.h,fs=Math.min(FW*.1,FH*.178);const gap=FW*.04,L=FW*.05,R=FW*.05,yr=(els.yr&&els.yr[i])||2.4;
  let yw=fs*yr;const room=FW-L-R-gap;if(w+yw>room){const k=Math.max(.6,(room-yw)/w);w*=k;h*=k;}if(w+yw>room){fs*=(room-w)/yw;yw=fs*yr;}
  const cx=Math.max(L+w/2,Math.min(FW*.39,FW-R-yw-gap-w/2));return {w,h,cx,cy:FH*.47,fs,yx:cx+w/2+gap};};
 let cur=0;for(let i=0;i<n;i++){const s=i*CAR.period;const el=els.cards[i],ye=els.years[i];const B=cardBox(i);
  let x=B.cx,op=0,sc=1,rot=(i%2?1.4:-1.4);
  if(ms>=s){cur=i;const tin=cl((ms-s)/CAR.enter),e=eo(tin);x=B.cx+(1-e)*FW*.62;sc=.82+.18*e;rot*=e;rot+=(1-e)*5;op=cl(tin*2.2);
   const out=i<n-1?cl((ms-s-CAR.period)/CAR.exit):0;if(out>0){const o=ei(out);x=B.cx-o*FW*.75;sc=1-.14*o;rot=rot-o*4;op=1-o;}
   if(i===n-1&&zt>0){op=1-cl(zt*3);}}
  el.style.width=B.w+'px';el.style.height=B.h+'px';el.style.opacity=op;el.style.transform=`translate(${x-B.w/2}px,${B.cy-B.h/2}px) rotate(${rot}deg) scale(${sc})`;
  // year written in marker to the right of the card
  const fs=B.fs;ye.style.fontSize=fs+'px';ye.style.color=col;// padding around the digits: the marker glyphs overhang their advance width, and the «writing» clip-path
  // works on the element box, so without it the last digit was cut on the right (fixed 27/11/2026).
  const yx=B.yx-fs*.12;ye.style.left=yx+'px';ye.style.top=(B.cy-fs*.62-fs*.12)+'px';
  const wt=ms>=s?cl((ms-s-CAR.enter*.45)/CAR.write):0;let yop=ms>=s?1:0;const yout=i<n-1?cl((ms-s-CAR.period)/(CAR.exit*.7)):cl(zt*3);yop*=1-yout;
  ye.style.opacity=yop;ye.style.clipPath=`inset(0 ${100-wt*100}% 0 0)`;ye.style.transform=`translateX(${-yout*FW*.12}px)`;
  // Donatello 29/11/2026: the product name is written big next to the card, the year smaller under it
  const nm=els.names[i],colW=FW-FW*.05-B.yx;let nfs=Math.min(FH*.13,FW*.075);nm.style.width=colW+'px';nm.style.fontSize=nfs+'px';
  for(let k=0;k<12&&(nm.scrollWidth>colW+1||nm.scrollHeight>nfs*2.5);k++){nfs*=.9;nm.style.fontSize=nfs+'px';}
  const lines=Math.round(nm.scrollHeight/(nfs*1.05))||1,yfs=Math.min(fs*.55,FH*.085),blockH=lines*nfs*1.05+yfs*1.2,top=B.cy-blockH/2;
  nm.style.left=(B.yx-nfs*.08)+'px';nm.style.top=top+'px';nm.style.color='#2b2b2b';nm.style.opacity=yop;nm.style.clipPath=`inset(0 ${100-wt*100}% 0 0)`;nm.style.transform=ye.style.transform;
  ye.style.fontSize=yfs+'px';ye.style.top=(top+lines*nfs*1.05+yfs*.05)+'px';ye.style.left=(B.yx-yfs*.12)+'px';
  const wt2=ms>=s?cl((ms-s-CAR.enter*.45-CAR.write*.6)/CAR.write):0;ye.style.clipPath=`inset(0 ${100-wt2*100}% 0 0)`;}
 // timeline strip: a dot per module, filled when its card arrives; the current one is larger
 els.tl.style.opacity=1-cl(zt*2.5);els.ticks.forEach((t,i)=>{t.style.left=(els.tickAt[i]*100)+'%';const on=ms>=i*CAR.period;t.style.background=on?col:'#ddd';t.style.transform=`translate(-50%,-50%) scale(${i===cur&&zt<=0?1.9:1})`;});
 // last card → its cell in the full grid → zoom out
 const g=c.grid,last=cardBox(n-1),[x0,y0,x1,y1]=g.claim,gw0=last.w/(x1-x0),gh0=gw0*g.h/g.w,gl0=last.cx-last.w/2-x0*gw0,gt0=last.cy-last.h/2-y0*gh0;
 const gw1=Math.min(FW*.86,FH*.74*g.w/g.h),gh1=gw1*g.h/g.w,gl1=(FW-gw1)/2,gt1=(FH-gh1)/2+FH*.02;
 if(zt>0){const gw=gw0+(gw1-gw0)*ze,gh=gh0+(gh1-gh0)*ze;els.grid.style.display='block';els.grid.style.opacity=cl(zt*4);els.grid.style.width=gw+'px';els.grid.style.height=gh+'px';els.grid.style.transform=`translate(${gl0+(gl1-gl0)*ze}px,${gt0+(gt1-gt0)*ze}px)`;}
 else els.grid.style.display='none';}
async function playCarousel(c,token){check(token);const ov=$('carousel');const els=carouselBuild(c);
 await Promise.all([els.grid,...els.cards].map(im=>im.decode?im.decode().catch(()=>{}):null));check(token);
 const total=carTotal(c);car={ms:0,skip:false,total};ov.classList.add('on');setPhase('carousel');carFrame(c,els,0);musicStart(c.music);
 await new Promise((res,rej)=>{let last=null;const tick=now=>{if(token!==runToken||!car)return rej(new Cancelled());
  if(car.skip){car.skip=false;car.ms=Math.max(car.ms,total-CAR.tail);}
  if(paused){last=now;requestAnimationFrame(tick);return;}if(last!==null)car.ms+=Math.min(100,Math.max(0,now-last))*speed;last=now;
  carFrame(c,els,Math.min(car.ms,total));if(car.ms>=total)res();else requestAnimationFrame(tick);};requestAnimationFrame(tick);});}
// Narration: ONE <audio> element for every section (and the photo intros), unlocked on the first click/key like
// the photo clips and then reused by swapping its src. Before 29/11/2026 each section created a new Audio(): every
// later play() had to be allowed again by the browser's autoplay rules (no click right before it in continuous mode)
// and the old players piled up; if a play() was refused the scene went on silently («no voice»). Now a refused
// play() shows «Click for sound» instead of failing silently.
let voiceEl=null;
function voice(){if(!voiceEl){voiceEl=document.createElement('audio');voiceEl.preload='auto';voiceEl.setAttribute('playsinline','');voiceEl.id='voice';
 ['playing','play'].forEach(ev=>voiceEl.addEventListener(ev,()=>musicApply(250)));
 ['ended','pause'].forEach(ev=>voiceEl.addEventListener(ev,()=>{if(!paused)musicApply(280);}));}return voiceEl;}
function music(){if(!musicEl){musicEl=document.createElement('audio');musicEl.preload='auto';musicEl.setAttribute('playsinline','');musicEl.id='music';document.body.append(musicEl);}return musicEl;}
function unlockOne(el,src){if(!el||el._unlocked)return;el._unlocked=true;if(el.getAttribute('src')&&!el.paused)return;
 if(!el.getAttribute('src')&&src)el.src=src;el.muted=true;let pr;try{pr=el.play();}catch(e){}try{el.pause();}catch(e){}el.muted=false;if(pr&&pr.catch)pr.catch(()=>{});}
function unlockVoice(){const first=(DATA.sections.find(x=>x.audio)||{}).audio;unlockOne(voice(),first);
 const mus=((DATA.sections.find(x=>x.photo&&x.photo.carousel)||{}).photo||{}).carousel||{};unlockOne(music(),mus.music);}
['pointerdown','keydown','touchend'].forEach(ev=>document.addEventListener(ev,unlockVoice,{capture:true}));
function voiceHint(on){const h=$('voiceHint');if(!h)return;h.classList.toggle('on',!!on);}
async function playVoice(src,token,at=0){const a=voice();try{a.pause();}catch(e){}
 if(a.getAttribute('src')!==src){a.src=src;a.load();}a.muted=false;a.volume=1;a.playbackRate=speed;a.defaultPlaybackRate=speed;audio=a;
 if(a.readyState<1)await new Promise((r,j)=>{const ok=()=>{a.removeEventListener('error',ko);r();},ko=()=>{a.removeEventListener('loadedmetadata',ok);j(a.error||new Error('voice load error'));};a.addEventListener('loadedmetadata',ok,{once:true});a.addEventListener('error',ko,{once:true});});
 check(token);try{a.currentTime=at>0?at:0;}catch(e){}a.playbackRate=speed;
 try{await a.play();}catch(e){if(e instanceof Cancelled)throw e;check(token);
  if(e&&e.name==='AbortError')return a;  // a pause (Space) or a new src interrupted the start: not a missing voice
  if(e&&e.name==='NotAllowedError'){voiceHint(true);const h=$('voiceHint');h.onclick=ev=>{ev.stopPropagation();voiceHint(false);if(audio===a&&!paused)a.play().catch(()=>{});};return a;}throw e;}
 check(token);voiceHint(false);if(paused){a.pause();return a;}
 await voiceRolling(a,token,at);return a;}
// play() resolving (and even 'playing') does not mean the voice is audible: Chrome first has to open an audio
// output stream for the element, and on a cold one that took 0.8–1.5 s (measured: currentTime frozen at 0 or
// 0.15 with paused=false and readyState 4). Meanwhile the drawing and subtitles had already started — at 4× that
// is 3–6 s of story ahead of the voice, and the 1.1 check of test_voice_all saw a voice «stuck at the start».
// So the scene waits until the voice clock actually moves (up to ~3.5 s, re-kicking play() once at 2 s), then draws.
// «Moving» means two readings that differ: a cold start can jump to 0.15 s (the first decoded buffer) and freeze
// there until the output stream is open, so a single reading past the start point is not enough.
async function voiceRolling(a,token,at){const t0=performance.now();let kicked=false,seen=null;
 while(true){check(token);if(audio!==a||paused||a.paused||a.ended)return;
  const ct=a.currentTime;if(ct>at+0.02){if(seen!=null&&ct>seen+0.01)return;if(seen==null)seen=ct;}
  const dt=performance.now()-t0;if(dt>3500)return;
  if(!kicked&&dt>2000){kicked=true;seen=null;try{a.pause();a.currentTime=at>0?at:0;a.playbackRate=speed;await a.play();}catch(e){if(e instanceof Cancelled)throw e;return;}}
  await new Promise(r=>setTimeout(r,30));}}
async function startAudio(section,token,at=0){if(!section.audio)return null;try{return await playVoice(section.audio,token,at);}catch(e){if(e instanceof Cancelled)throw e;clearAudio();noVoice=true;updateStatus();return null;}}
function waitForNext(token){check(token);return new Promise((resolve,reject)=>{const w={token,resolve,reject};waiter=w;armAutoWait(w);});}
function armAutoWait(w){if(!w)w=waiter;if(!continuous||!w)return;
 const go=()=>{if(!continuous||waiter!==w)return;holdFrames(AUTO_HOLD,w.token).then(()=>{if(continuous&&waiter===w)next();}).catch(()=>{});};
 const ready=()=>{if(!continuous||waiter!==w)return;if(paused||clipBusy()){requestAnimationFrame(ready);return;}go();};
 ready();}
function setContinuous(on,silent){continuous=!!on;document.body.dataset.continuous=continuous?'1':'';
 const lab=continuous?'Continuous on':'Continuous off';const btn=$('autoBtn');if(btn){btn.textContent=lab;btn.title='C · continuous playback, stops advance after 6 s';}
 const st=$('startStops');if(st)st.textContent=continuous?'Continuous playback · photo stops advance after 6 s (?auto=1, C to turn off)':'Subtitles EN / IT (I) · C continuous playback (?auto=1)';
 if(!silent)uiToast(continuous?'Continuous playback · stops advance after 6 s':'Manual stops · Space to continue');
 if(waiter)armAutoWait(waiter);}

async function showPhoto(section,token){check(token);stage='stop';clearAudio();subtitle(null);hand=null;render();const ph=section.photo;
 if(!ph){setPhase('pause');await waitForNext(token);check(token);return;}
 if(ph.carousel)await playCarousel(ph.carousel,token);
 $('pol').className='pol '+ph.kind;$('photoContent').replaceChildren();
 if(ph.src){const img=document.createElement('img');img.src=ph.src;img.alt=ph.caption;$('photoContent').append(img);}else{const box=document.createElement('div');box.className='missing';const strong=document.createElement('strong');strong.textContent=ph.display;const span=document.createElement('span');span.textContent=ph.disclosure;box.append(strong,span);$('photoContent').append(box);}
 $('caption').textContent=ph.caption;$('disclosure').textContent=ph.disclosure||'';$('photo').classList.add('on');setPhase('photo');if(ph.carousel)carouselOff(true);if(ph.video)playPhotoVideo(ph,token);
 if(ph.intro){const introCue={en:ph.intro.en,it:ph.intro.it};showSubtitleAt(introCue,0);if(ph.introAudio){try{await playVoice(ph.introAudio,token);}catch(e){if(e instanceof Cancelled)throw e;clearAudio();}if(audio&&Number.isFinite(audio.duration)){const left=Math.max(0,(audio.duration-audio.currentTime)*1000);if(left>80)await tween(left,t=>{const p=audio&&Number.isFinite(audio.duration)&&audio.duration>0?audio.currentTime/audio.duration:t;showSubtitleAt(introCue,p);},token);}clearAudio();}}
 await waitForNext(token);check(token);stopPhotoVideo();if(ph.carousel)musicStop(2500);$('photo').classList.remove('on');subtitle(null);
}
// Pure time-based filter: remembered alternatives, not a claimed historical order.
function nameFilterFrame(section,seconds){
 // Hand writes the remembered names on a sheet, strikes them one by one, swaps the sheet, then TuoTempo is drawn on the new one.
 const cues=section.cues,stop=cues[cues.length-1].start,cutStart=cues.length>1?cues[1].start:stop*.6;
 const index=cues.findIndex(c=>seconds<c.end),cueIndex=index<0?cues.length-1:index;
 const names=section.candidateNames,n=names.length,clamp=v=>Math.min(1,Math.max(0,v));
 const writeStart=Math.min(.12,cutStart*.1),writeEach=Math.max(.2,(cutStart-writeStart-.05)/n);  // writing, striking and the final reveal are stretched over the voice (no idle hand)
 const swapDur=Math.min(.5,(stop-cutStart)*.25),cutEnd=stop-swapDur,cutEach=Math.max(.2,(cutEnd-cutStart-.03)/n);
 const list=names.map((label,i)=>({label,write:clamp((seconds-writeStart-i*writeEach)/(writeEach*.9)),cut:clamp((seconds-cutStart-i*cutEach)/(cutEach*.85))}));
 const swap=clamp((seconds-cutEnd)/swapDur),e=swap*swap*(3-2*swap);
 const revealDur=Math.max(section.nameSequence.finalReveal,Math.min(4,(section.audioDuration||0)-stop-.3));const final=seconds>=stop?Math.min(1,(seconds-stop)/revealDur):0;
 let handAt=null;
 if(seconds<cutStart){const i=Math.min(n-1,Math.max(0,Math.floor((seconds-writeStart)/writeEach)));if(seconds>=writeStart&&list[i].write<1)handAt={kind:'write',i,p:list[i].write};}
 else if(seconds<cutEnd){const i=Math.min(n-1,Math.floor((seconds-cutStart)/cutEach));if(list[i].cut<1)handAt={kind:'cut',i,p:list[i].cut};}
 return {cueIndex,list,handAt,oldSheet:{dx:-e*1300,rot:-e*.35,alpha:1-e},newSheet:{dx:(1-e)*1300,rot:(1-e)*.3,alpha:swap>0?Math.min(1,swap*1.5):0},swap,final};
}
async function nameStop(section,token){subtitle(null);const o=objects.name;
 // Focus the actual lettering (the source image includes a wide blank margin).
 const points=o.path.filter(Boolean),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const cx=o.x+(Math.min(...xs)+Math.max(...xs))/2*o.scale,cy=o.y+(Math.min(...ys)+Math.max(...ys))/2*o.scale;
 await moveCamera({cx,cy,w:900},token);
 const bw=(Math.max(...xs)-Math.min(...xs))*o.scale,bh=(Math.max(...ys)-Math.min(...ys))*o.scale;
 nameGag={cx,cy,sw:Math.max(520,bw+120),sh:Math.max(470,bh+140),frame:nameFilterFrame(section,0)};
 subtitle(section.cues[0]);setPhase('hold');const a=await startAudio(section,token);check(token);setPhase('drawing');
 const total=(a&&Number.isFinite(a.duration)&&a.duration>0?a.duration:section.audioDuration)*1000;
 await tween(total,t=>{const seconds=a&&Number.isFinite(a.duration)?a.currentTime:t*total/1000;
  nameGag.frame=nameFilterFrame(section,seconds);
  const cue=section.cues[nameGag.frame.cueIndex];const local=cue&&cue.start!=null&&cue.end!=null?(seconds-cue.start)/Math.max(0.05,cue.end-cue.start):0;showSubtitleAt(cue, local);
  if(nameGag.frame.final>0)revealTo(o,nameGag.frame.final);else hand=nameGag.hand||null;
 },token);
 revealTo(o,1);hand=null;render();clearAudio();subtitle(null);setPhase('name');await waitForNext(token);check(token);nameGag=null;subtitle(null);}
async function playSection(section,token,at=0){currentSection=section;stage='section';$('chapter').textContent='';
 if(section.id==='name'){await nameStop(section,token);return;}
 await writeSign(section,token,at);
 // All subtitle timings are editable. Optional cue.start/end override proportional local audio timing.
 let activeArt=null,sectionAudio=null;const totalTime=section.cues.reduce((s,c)=>s+c.duration,0);let durationFactor=1;
  const plan=planTargets(section);let lastPen=null;
 // 'drawing' only once the voice is really running: while the voice starts (load + voiceRolling) the phase is 'hold',
 // not the 'drawing' left by the sign or by the previous scene (test_voice_all saw 3.1 «drawing» with the voice still paused).
 if(section.cues.length){
  // The camera goes to the first drawing while the voice is starting, so the hand can draw from the first word.
  let pan=null;const o0=objects[section.cues[0].art];if(at<=0&&o0){pan=moveCamera(cameraFor(o0),token);pan.catch(()=>{});activeArt=section.cues[0].art;}
  setPhase('hold');sectionAudio=await startAudio(section,token,at);if(pan)await pan;if(sectionAudio&&Number.isFinite(sectionAudio.duration)&&sectionAudio.duration>0)durationFactor=sectionAudio.duration/totalTime;}
 for(let i=0;i<section.cues.length;i++){check(token);const cue=section.cues[i],o=objects[cue.art];
  if(at>0&&cue.end!=null&&cue.end<=at){revealTo(o,Math.max(o.progress||0,plan[i]));hand=null;continue;}  // seek: cues already past
  if(activeArt!==cue.art){subtitle(null);const pt=penPoint(o,o.progress||0);await moveCamera(cameraFor(o),token,560,lastPen&&pt?lastPen:null,lastPen&&pt?pt:null);activeArt=cue.art;lastPen=null;}
  check(token);showSubtitleAt(cue,0);setPhase('drawing');const target=Math.max(o.progress||0,plan[i]);
  if(at>0&&cue.start!=null&&cue.end!=null&&cue.start<at){const f0=o.progress||0;revealTo(o,f0+(target-f0)*Math.min(1,(at-cue.start)/Math.max(.05,cue.end-cue.start)));hand=null;}  // seek: inside this cue
  const from=o.progress||0;
  let duration=(cue.start!=null&&cue.end!=null)?(cue.end-cue.start)*1000:cue.duration*durationFactor*1000;
  if(sectionAudio&&Number.isFinite(sectionAudio.currentTime)&&cue.end!=null)duration=Math.max(160,(cue.end-sectionAudio.currentTime)*1000);
  const revealSpan=Math.max(0,target-from);
  const drawMs=revealSpan>0.002?duration:(sectionAudio?0:Math.min(duration,Math.max(200,1850)));
  const followSub=t=>{showSubtitleAt(cue, cueProgress(cue,t,sectionAudio));};
  if(drawMs)await tween(drawMs,t=>{revealTo(o,from+revealSpan*t);followSub(t);},token);
  else {revealTo(o,target);render();if(sectionAudio&&duration>30)await tween(duration,followSub,token);}
  const nextSame=i+1<section.cues.length&&section.cues[i+1].art===cue.art;
  if(!nextSame){lastPen=hand;hand=null;render();}
 }
 // Keep images not referenced by a subtitle visible only if explicitly in section.art.
 for(const key of section.art){if(!objects[key].shown){await moveCamera(cameraFor(objects[key]),token);await tween(850,t=>revealTo(objects[key],t),token);}}
 if(sectionAudio&&Number.isFinite(sectionAudio.duration)){
  const left=Math.max(0,(sectionAudio.duration-sectionAudio.currentTime)*1000);
  if(left>80)await tween(left,()=>{},token);
 }
 await showPhoto(section,token);
}
// Board label: "In casa · 2007–2011" (tag, when the board has one, then the years).
const boardLabel=b=>b.tag?b.tag+' · '+b.years:b.years;
// Closing shot: after the last board, zoom out over every board of the talk and draw one timeline under them all.
// The timeline is in years (2005 → 2026); boards whose years overlap (2 and 3) run on parallel tracks.
let closing=0;const TL_Y=2840,TRACK=560;
function timeline(){const xs=BOARDS.map(b=>b.region.x),x0=Math.min(...xs)+40,x1=Math.max(...BOARDS.map(b=>b.region.x+b.region.w))-40;
 const yr=b=>{const m=String(b.years).match(/(\d{4})\D+(\d{4})/);return m?[+m[1],+m[2]]:null;};const spans=BOARDS.map(yr);
 if(spans.some(x=>!x)){return BOARDS.map((b,i)=>({b,a:Math.max(x0,b.region.x),e:i<BOARDS.length-1?BOARDS[i+1].region.x:x1,y:TL_Y})).map(t=>({...t,x0,x1}));}
 const Y0=Math.min(...spans.map(x=>x[0])),Y1=Math.max(...spans.map(x=>x[1])),X=y=>x0+(y-Y0)/Math.max(1,Y1-Y0)*(x1-x0),ends=[];
 return BOARDS.map((b,i)=>{const [a,e]=spans[i];let k=ends.findIndex(v=>v<=a);if(k<0){k=ends.length;ends.push(e);}else ends[k]=e;return {b,a:X(a),e:X(e),y:TL_Y+k*TRACK,x0,x1};});}
function drawClosing(){if(closing<=0)return;const T=timeline(),x0=T[0].x0,x1=T[0].x1,tip=x0+(x1-x0)*closing;ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.textAlign='center';ctx.font='170px Hand';
 T.forEach(({b,a,e,y})=>{if(tip<=a)return;const end=Math.min(tip,e);ctx.strokeStyle=b.color;ctx.lineWidth=28;ctx.beginPath();ctx.moveTo(a,y);ctx.lineTo(end,y);ctx.stroke();ctx.beginPath();ctx.moveTo(a,y-90);ctx.lineTo(a,y+90);ctx.stroke();
  if(tip>=e){ctx.beginPath();ctx.moveTo(e,y-60);ctx.lineTo(e,y+60);ctx.stroke();}
  const mid=(a+e)/2;if(tip>mid){ctx.fillStyle=b.color;ctx.fillText(boardLabel(b),mid,y+250);}});
 if(closing>=1){const t=T[T.length-1];ctx.strokeStyle=t.b.color;ctx.lineWidth=28;ctx.beginPath();ctx.moveTo(t.e-120,t.y-90);ctx.lineTo(t.e,t.y);ctx.lineTo(t.e-120,t.y+90);ctx.stroke();}
 ctx.restore();}
async function closingShot(token){if(BOARDS.length<2)return;await tween(900,()=>{},token);const T=timeline(),x0=Math.min(...BOARDS.map(b=>b.region.x)),x1=Math.max(...BOARDS.map(b=>b.region.x+b.region.w)),y0=Math.min(...BOARDS.map(b=>b.region.y)),y1=Math.max(...T.map(t=>t.y))+420;await moveCamera({cx:(x0+x1)/2,cy:(y0+y1)/2,w:Math.max(x1-x0+360,(y1-y0+240)*16/9)},token,3200);setPhase('final');
 await tween(3600,t=>{closing=t;const tip=T[0].x0+(T[0].x1-T[0].x0)*t;let cur=T[0];for(const s of T)if(s.a<=tip)cur=s;hand={x:Math.min(tip,cur.e),y:cur.y};},token);hand=null;render();}
async function finale(board,token,last){stage='finale';subtitle(null);$('chapter').textContent='';const r=board.region;await moveCamera({cx:r.x+r.w/2,cy:r.y+r.h/2,w:Math.max(r.w+220,(r.h+180)*16/9)},token,1100);setPhase('final');const [yx,yy]=board.final.yearsAt;await tween(1300,t=>{finals[board.id]=t;finalProgress=t;const p=board.final.circle;if(t<.65){const a=-Math.PI/2+t/.65*Math.PI*2;hand={x:p.x+Math.cos(a)*p.rx,y:p.y+Math.sin(a)*p.ry};}else hand={x:yx+(t-.65)/.35*340,y:yy-20};},token);hand=null;render();if(last){await closingShot(token);setPhase('ended');$('progress').style.width='100%';}else{setPhase('boardEnd');await waitForNext(token);check(token);}}
function cancel(){runToken++;musicStop(0);if(waiter){waiter.reject(new Cancelled());waiter=null;}clearAudio();hand=null;}
// Timeline of the talk (or of the single board): one segment per section, voice time only.
let stage='idle',curIdx=0;
const FLAT=[];BOARDS.forEach((b,bi)=>b.sections.forEach(id=>{const sec=DATA.sections.find(x=>x.id===id);if(sec)FLAT.push({sec,bi})}));
{let t=0;for(const f of FLAT){const c=f.sec.cues||[];const ends=c.map(x=>x.end).filter(x=>x!=null);f.dur=Math.max(1,ends.length?Math.max(...ends):(c.reduce((a,x)=>a+(x.duration||0),0)||f.sec.audioDuration||2));f.start=t;t+=f.dur;}}
const TOTAL=FLAT.reduce((a,f)=>a+f.dur,0);
// Cue targets end on a finished object (art.breaks from tools/stroke_order.py), never halfway through one.
// Per-cue drawing targets of a section. A cue ends on a finished object (snapT), but never so that its own span collapses:
// every cue draws at least MIN_SPAN of its nominal share, so the hand keeps moving for the whole cue and its speed stays
// close to constant (the drawing is stretched over the narration, it is never finished early and parked until the voice
// catches up). Targets are monotonic per art and reach 1 on the art's last cue.
const MIN_SPAN=0.5;
function planTargets(section){const cues=section.cues,totals={},rest={},cum={},prev={},plan=[];
 for(const c of cues)totals[c.art]=(totals[c.art]||0)+c.duration;
 for(const c of cues)rest[c.art]=(rest[c.art]||0)+c.duration;
 for(const c of cues){const o=objects[c.art],share=c.duration/totals[c.art];cum[c.art]=(cum[c.art]||0)+c.duration;rest[c.art]-=c.duration;
  const n=cum[c.art]/totals[c.art],from=prev[c.art]||0;let t;
  if(!o||n>=.999)t=Math.min(1,n);
  else{const lo=from+MIN_SPAN*share,cap=1-MIN_SPAN*(rest[c.art]/totals[c.art]);let best=null,d=SNAP;
   for(const b of o.breaks||[]){if(b<lo-1e-6||b>cap+1e-6)continue;const e=Math.abs(b-n);if(e<d){d=e;best=b;}}
   t=best!=null?best:Math.min(cap,Math.max(n,lo));}
  prev[c.art]=t;plan.push(t);}
 return plan;}
function penPoint(o,progress){const sg=o.segments;if(!sg||!sg.length)return null;const L=o.total*progress;let k=o.si||0;while(k<sg.length-1&&sg[k].start+sg[k].len<L)k++;const s=sg[k],f=Math.max(0,Math.min(1,(L-s.start)/s.len));return {x:o.x+(s.a[0]+(s.b[0]-s.a[0])*f)*o.scale,y:o.y+(s.a[1]+(s.b[1]-s.a[1])*f)*o.scale};}
function snapT(o,t,min=0){if(t>=.999||!o.breaks||!o.breaks.length)return Math.min(1,t);let best=t,d=SNAP;for(const b of o.breaks){if(b<min-1e-6)continue;const e=Math.abs(b-t);if(e<d){d=e;best=b;}}return Math.max(min,Math.min(1,best));}
const SNAP=0.08;  // a cue may draw up to 8% more or less of its drawing so it ends on a finished object
// Handwritten signs (label.small): the hand follows the letter strokes, not a left-to-right wipe.
// The font is rendered, skeletonized (Zhang–Suen) and traced; ink is revealed along that path
// with short lifts between letters. Used by writeSign; render() composites the masked text.
const SIGN_FONT='italic 64px Hand',SIGN_PAD=10,SIGN_TOP=110,SIGN_BOX_H=180,SIGN_SCALE=2,SIGN_BRUSH=14,SIGN_LIFT=28;
function signLocalX(l){return -SIGN_PAD;}
function signLocalY(l){return -SIGN_TOP;}
function zhangSuen(grid,w,h){
 const idx=(x,y)=>y*w+x,A=grid,B=new Uint8Array(grid);
 const nbr=(x,y)=>[A[idx(x,y-1)],A[idx(x+1,y-1)],A[idx(x+1,y)],A[idx(x+1,y+1)],A[idx(x,y+1)],A[idx(x-1,y+1)],A[idx(x-1,y)],A[idx(x-1,y-1)]];
 const trans=n=>{let t=0;for(let i=0;i<8;i++)if(n[i]===0&&n[(i+1)%8]===1)t++;return t;};
 let changed=true,guard=0;
 while(changed&&guard++<64){
  changed=false;
  for(const pass of [0,1]){
   const kill=[];
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    if(!A[idx(x,y)])continue;
    const n=nbr(x,y),s=n.reduce((a,b)=>a+b,0),t=trans(n);
    if(s<2||s>6||t!==1)continue;
    if(pass===0){if(n[0]*n[2]*n[4]!==0||n[2]*n[4]*n[6]!==0)continue;}
    else{if(n[0]*n[2]*n[6]!==0||n[0]*n[4]*n[6]!==0)continue;}
    kill.push(idx(x,y));
   }
   for(const i of kill){A[i]=0;changed=true;}
  }
 }
 return A;
}
function traceSkeleton(grid,w,h){
 const idx=(x,y)=>y*w+x,seen=new Uint8Array(grid.length);
 const nbs=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
 const neigh=(x,y)=>{const o=[];for(const [dx,dy] of nbs){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<w&&yy<h&&grid[idx(xx,yy)])o.push([xx,yy]);}return o;};
 const pts=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(grid[idx(x,y)])pts.push([x,y]);
 const degree=p=>neigh(p[0],p[1]).length;
 const strokes=[];
 const walk=(sx,sy)=>{
  const st=[];let x=sx,y=sy;
  while(true){
   seen[idx(x,y)]=1;st.push([x,y]);
   const nxt=neigh(x,y).filter(p=>!seen[idx(p[0],p[1])]);
   if(!nxt.length)break;
   // prefer continuing in the same direction
   if(st.length>=2&&nxt.length>1){
    const dx=x-st[st.length-2][0],dy=y-st[st.length-2][1];
    nxt.sort((a,b)=>(Math.abs((b[0]-x)-dx)+Math.abs((b[1]-y)-dy))-(Math.abs((a[0]-x)-dx)+Math.abs((a[1]-y)-dy)));
    nxt.reverse();
   }
   x=nxt[0][0];y=nxt[0][1];
  }
  return st;
 };
 // endpoints first, then leftover loops
 const ends=pts.filter(p=>degree(p)===1);
 for(const [x,y] of ends)if(!seen[idx(x,y)]){const st=walk(x,y);if(st.length>=2)strokes.push(st);}
 for(const [x,y] of pts)if(!seen[idx(x,y)]){const st=walk(x,y);if(st.length>=2)strokes.push(st);}
 return strokes;
}
function orderSignStrokes(strokes){
 // write left to right; start each stroke at its leftmost (then top) end
 const norm=strokes.map(st=>{
  const a=st[0],b=st[st.length-1];
  if(b[0]<a[0]-1||(Math.abs(b[0]-a[0])<=1&&b[1]<a[1]))st=st.slice().reverse();
  return st;
 });
 norm.sort((s,t)=>s[0][0]-t[0][0]||s[0][1]-t[0][1]);
 return norm;
}
function downsampleStroke(st,step=1.2){
 if(st.length<=2)return st;
 const out=[st[0]];let acc=0,prev=st[0];
 for(let i=1;i<st.length;i++){
  const d=Math.hypot(st[i][0]-prev[0],st[i][1]-prev[1]);acc+=d;prev=st[i];
  if(acc>=step){out.push(st[i]);acc=0;}
 }
 if(out[out.length-1]!==st[st.length-1])out.push(st[st.length-1]);
 return out;
}
function buildSign(l){
 if(l._sign)return l._sign;
 const g0=ctx;g0.font=SIGN_FONT;const tw=g0.measureText(l.text).width;
 const sc=SIGN_SCALE,boxW=Math.ceil(tw+SIGN_PAD*2),boxH=SIGN_BOX_H;
 const c=document.createElement('canvas');c.width=Math.max(2,Math.ceil(boxW*sc));c.height=Math.max(2,Math.ceil(boxH*sc));
 const g=c.getContext('2d');g.scale(sc,sc);g.font=SIGN_FONT;g.fillStyle='#000';g.textBaseline='alphabetic';g.fillText(l.text,SIGN_PAD,SIGN_TOP);
 const img=g.getImageData(0,0,c.width,c.height).data,w=c.width,h=c.height;
 const grid=new Uint8Array(w*h);
 for(let i=0;i<w*h;i++)grid[i]=img[i*4+3]>80?1:0;
 zhangSuen(grid,w,h);
 let strokes=orderSignStrokes(traceSkeleton(grid,w,h)).map(st=>downsampleStroke(st,1.6).map(([x,y])=>[x/sc,y/sc]));
 strokes=strokes.filter(st=>{
  let len=0;for(let i=1;i<st.length;i++)len+=Math.hypot(st[i][0]-st[i-1][0],st[i][1]-st[i-1][1]);
  return len>=1.2;
 });
 // segments: ink strokes + short lifts between them
 const segs=[];let total=0,prevEnd=null;
 const add=(a,b,lift)=>{const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!len)return;segs.push({a,b,len,start:total,lift:!!lift});total+=len;};
 for(const st of strokes){
  if(prevEnd){
   const dist=Math.hypot(st[0][0]-prevEnd[0],st[0][1]-prevEnd[1]);
   if(dist>1.5){const lift=Math.min(SIGN_LIFT,Math.max(10,dist*0.4));add(prevEnd,st[0],true);segs[segs.length-1].len=lift;/* fix start/total */}
  }
  for(let i=1;i<st.length;i++)add(st[i-1],st[i],false);
  prevEnd=st[st.length-1];
 }
 // rebuild start offsets after lift-length override
 total=0;for(const s of segs){s.start=total;total+=s.len;}
 const paper=document.createElement('canvas');paper.width=boxW;paper.height=boxH;
 const pg=paper.getContext('2d');pg.font=SIGN_FONT;pg.fillStyle=boardOf(l.section).color;pg.textBaseline='alphabetic';pg.fillText(l.text,SIGN_PAD,SIGN_TOP);
 const mask=document.createElement('canvas');mask.width=boxW;mask.height=boxH;
 const comp=document.createElement('canvas');comp.width=boxW;comp.height=boxH;
 l._sign={tw,boxW,boxH,ox:-SIGN_PAD,oy:-SIGN_TOP,segs,total:total||1,paper,mask,comp,si:0};
 return l._sign;
}
function revealSign(l,t){
 const s=buildSign(l);const target=s.total*Math.max(0,Math.min(1,t));
 const m=s.mask.getContext('2d');
 if(t<=0){m.clearRect(0,0,s.boxW,s.boxH);s.si=0;}
 m.strokeStyle='#000';m.lineWidth=SIGN_BRUSH;m.lineCap='round';m.lineJoin='round';
 let point=null,lifting=false;
 while(s.si<s.segs.length){
  const seg=s.segs[s.si];
  if(seg.start>target)break;
  const f=Math.min(1,(target-seg.start)/Math.max(1e-6,seg.len));
  const p=[seg.a[0]+(seg.b[0]-seg.a[0])*f,seg.a[1]+(seg.b[1]-seg.a[1])*f];
  if(!seg.lift){m.beginPath();m.moveTo(seg.a[0],seg.a[1]);m.lineTo(p[0],p[1]);m.stroke();}
  point=p;lifting=!!seg.lift;
  if(f>=1)s.si++;else break;
 }
 if(t>=1){m.fillStyle='#000';m.fillRect(0,0,s.boxW,s.boxH);point=s.segs.length?s.segs[s.segs.length-1].b:point;}
 const c=s.comp.getContext('2d');c.globalCompositeOperation='copy';c.drawImage(s.mask,0,0);c.globalCompositeOperation='source-in';c.drawImage(s.paper,0,0);
 return point?{x:l.x+s.ox+point[0],y:l.y+s.oy+point[1],lift:lifting}:null;
}
function drawSign(l){
 const w=l.write||0;if(w<=0)return;
 ctx.font=SIGN_FONT;ctx.fillStyle=boardOf(l.section).color;
 if(w>=1&&!(l._sign)){ctx.fillText(l.text,l.x,l.y);return;}
 const s=l._sign||buildSign(l);
 if(w>=1){ctx.fillText(l.text,l.x,l.y);return;}
 ctx.drawImage(s.comp,l.x+s.ox,l.y+s.oy);
}

// A small hand-written sign (label.small) is written at the start of its section, before the voice: e.g. «intanto, all’estero…» on Lavagna 3.
const signOf=sec=>(DATA.labels||[]).find(l=>l.small&&l.section===sec.id);
async function writeSign(section,token,at){const l=signOf(section);if(!l)return;if(at>0||l.write>=1){l.write=1;return;}
 const s=buildSign(l);s.si=0;s.mask.getContext('2d').clearRect(0,0,s.boxW,s.boxH);await moveCamera({cx:l.x+s.tw/2,cy:l.y-20,w:1500},token,700);setPhase('drawing');
 const ms=Math.max(1800,Math.min(3200,s.total*2.4));
 await tween(ms,t=>{l.write=t;const h=revealSign(l,t);if(h)hand={x:h.x,y:h.y};},token);hand=null;l.write=1;render();setPhase('hold');await tween(600,()=>{},token);}
function instantDone(sec){const l=signOf(sec);if(l)l.write=1;for(const c of sec.cues||[])if(objects[c.art])revealTo(objects[c.art],1);for(const k of sec.art||[])if(objects[k])revealTo(objects[k],1);hand=null;}
// opts.from = index in FLAT, opts.at = seconds into that section's voice, opts.stop = go straight to its photo/pause stop.
async function run(opts={}){cancel();noVoice=false;pendingStart=null;$('startHint').classList.remove('on');setPaused(false);const token=runToken;startAt=performance.now();currentCue=null;currentSection=null;finalProgress=0;finals={};closing=0;for(const o of Object.values(objects)){o.mask.getContext('2d').clearRect(0,0,o.w,o.h);o.shown=false;o.dirty=true;o.progress=0;o.si=0;}for(const l of DATA.labels||[])if(l.small){l.write=0;if(l._sign){l._sign.si=0;l._sign.mask.getContext('2d').clearRect(0,0,l._sign.boxW,l._sign.boxH);}}
 const k=Math.max(0,Math.min(FLAT.length-1,opts.from||0)),kb=FLAT.length?FLAT[k].bi:0,at=opts.at>0.3?opts.at:0;curIdx=k;stage='section';
 $('photo').classList.remove('on');carouselOff(false);nameGag=null;subtitle(null);$('start').style.display='none';if(phase==='ready')setPhase('hold');uiPoke(false);$('progress').style.width=(k/PLAY_SECTIONS*95)+'%';cam={cx:BOARDS[0].region.x+900,cy:480,w:2000};
 for(let i=0;i<k+(opts.stop?1:0);i++)instantDone(FLAT[i].sec);for(let bi=0;bi<kb;bi++)finals[BOARDS[bi].id]=1;
 if(k>0||at||opts.stop){const a0=objects[(FLAT[k].sec.cues[0]||{}).art||FLAT[k].sec.art[0]];if(a0)cam={...cameraFor(a0)};}
 render();
 try{let done=k;for(let bi=kb;bi<BOARDS.length;bi++){const b=BOARDS[bi],secs=b.sections.map(id=>DATA.sections.find(s=>s.id===id)).filter(Boolean);
  let j0=0;if(bi===kb)j0=Math.max(0,secs.indexOf(FLAT[k].sec));else if(secs.length){const first=objects[secs[0].art[0]];if(first)await moveCamera(cameraFor(first),token,1600);}
  for(let j=j0;j<secs.length;j++){const sec=secs[j];check(token);curIdx=FLAT.findIndex(f=>f.sec===sec);
   if(bi===kb&&j===j0&&opts.stop){currentSection=sec;await showPhoto(sec,token);}
   else await playSection(sec,token,bi===kb&&j===j0?at:0);
   done++;$('progress').style.width=(done/PLAY_SECTIONS*95)+'%';}
  await finale(b,token,bi===BOARDS.length-1);}}catch(e){if(!(e instanceof Cancelled))showError(e);}
}
// Position on the timeline (seconds of voice).
function position(){const f=FLAT[curIdx];if(!f)return 0;if(phase==='ended')return TOTAL;if(stage==='finale')return f.start+f.dur;if(stage==='stop'||['photo','pause','name'].includes(phase))return f.start+f.dur;
 if(audio&&currentSection===f.sec&&Number.isFinite(audio.currentTime))return f.start+Math.min(f.dur,audio.currentTime);return f.start;}
function seekTo(t){if(phase==='loading'||!FLAT.length)return;t=Math.max(0,Math.min(TOTAL,t));let k=FLAT.findIndex(f=>t<f.start+f.dur);if(k<0)k=FLAT.length-1;const f=FLAT[k],at=t-f.start;
 if(at>f.dur-0.35)run({from:k,stop:true});else run({from:k,at:f.sec.id==='name'?0:at});}
// → : at a stop, continue; while a scene plays, jump to that scene's stop (photo or pause). ← : start of this scene, or of the previous one.
function skipForward(){if(phase==='loading')return;if(car){car.skip=true;if(paused)resume();return;}if(phase==='ready'){startFromReady();return;}if(waiter){next();return;}if(stage==='section')run({from:curIdx,stop:true});}
function skipBack(){if(phase==='loading')return;if(phase==='ready'){startFromReady();return;}const f=FLAT[curIdx];if(!f)return;if(car&&car.ms>1500){run({from:curIdx,stop:true});return;}const into=position()-f.start;
 if(stage==='section'&&into>2)run({from:curIdx});else if(stage==='stop'||stage==='finale')run({from:curIdx});else run({from:Math.max(0,curIdx-1)});}
const SPEEDS=[1,2,4];
function setSpeed(v){speed=v;if(audio)audio.playbackRate=v;if(photoVideo)photoVideo.playbackRate=v;if(musicEl)musicEl.playbackRate=v;const b=$('speedBadge');if(b){b.textContent=v+'×';b.style.display=v===1?'none':'block';}const sb=$('speedBtn');if(sb)sb.textContent='Speed '+v+'×';}
function speedStep(d){const i=SPEEDS.indexOf(speed);const n=i<0?(d>0?SPEEDS.find(x=>x>speed)||4:[...SPEEDS].reverse().find(x=>x<speed)||1):SPEEDS[Math.max(0,Math.min(SPEEDS.length-1,i+d))];setSpeed(n);}
// Controls (seek bar, buttons) and cursor: in 'auto' mode they appear as soon as the pointer moves and fade out
// after 2 s without movement (never while the pointer is over them or the bar is being dragged); the cursor hides with them.
// H cycles: auto → always shown → always hidden → auto. The "Nascondi comandi" button pins them hidden (H brings them back).
let uiMode='auto',uiTimer=null,uiOver=false,uiDrag=false;const UI_IDLE=2000;
const uiShow=on=>$('frame').classList.toggle('ui',on);
function uiPoke(show=true){clearTimeout(uiTimer);if(uiMode!=='auto'){uiShow(uiMode==='shown');return;}if(show)uiShow(true);
 uiTimer=setTimeout(()=>{if(paused||phase==='ready'||uiOver||uiDrag||$('start').style.display!=='none'){uiPoke(false);return;}uiShow(false);},show?UI_IDLE:600);}
function uiToast(t){const el=$('uiToast');el.textContent=t;el.classList.add('on');clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove('on'),1400);}
function uiSetMode(m){uiMode=m;$('hideBtn').textContent=m==='hidden'?'Show controls':'Hide controls';uiToast({auto:'Controls: automatic (move the mouse)',shown:'Controls: always visible',hidden:'Controls hidden · H to bring them back'}[m]);if(m==='auto')uiPoke(true);else{clearTimeout(uiTimer);uiShow(m==='shown');}}
function uiCycle(){uiSetMode({auto:'shown',shown:'hidden',hidden:'auto'}[uiMode]);}
function uiInit(){const tb=$('toolbar');let lx=-1,ly=-1;
 document.addEventListener('pointermove',e=>{if(Math.abs(e.clientX-lx)+Math.abs(e.clientY-ly)<2)return;lx=e.clientX;ly=e.clientY;uiPoke(true);});
 document.addEventListener('pointerdown',()=>uiPoke(true));
 tb.addEventListener('pointerenter',()=>{uiOver=true;uiPoke(true);});tb.addEventListener('pointerleave',()=>{uiOver=false;uiPoke(true);});
 $('seek').addEventListener('pointerdown',()=>{uiDrag=true;});document.addEventListener('pointerup',()=>{if(uiDrag){uiDrag=false;uiPoke(true);}});
 uiShow(true);}
// Seek bar: board colours, photo-stop marks, click or drag to jump.
function buildSeek(){const bar=$('seek');if(!bar)return;const tr=bar.querySelector('.track');
 BOARDS.forEach((b,bi)=>{const fs=FLAT.filter(f=>f.bi===bi);if(!fs.length)return;const a=fs[0].start,e=fs[fs.length-1].start+fs[fs.length-1].dur;const seg=document.createElement('i');seg.className='bseg';seg.style.left=(a/TOTAL*100)+'%';seg.style.width=((e-a)/TOTAL*100)+'%';seg.style.background=b.color;tr.append(seg);});
 FLAT.forEach(f=>{if(f.sec.photo){const m=document.createElement('i');m.className='stopmark';m.style.left=((f.start+f.dur)/TOTAL*100)+'%';m.title=f.sec.photo.caption||'';tr.append(m);}});
 let drag=false;const tAt=e=>{const r=tr.getBoundingClientRect();return Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*TOTAL;};
 const tip=$('seekTip');const label=t=>{const f=FLAT[flatAt(t)];return 'Scene '+sceneNo(f)+' · '+sceneTitle(f)+' · '+mmss(t);};
 FLAT.forEach((f,i)=>{if(i){const m=document.createElement('i');m.className='tick';m.style.left=(f.start/TOTAL*100)+'%';tr.append(m);}const n=document.createElement('b');n.className='sno';n.textContent=sceneNo(f);n.style.left=((f.start+f.dur/2)/TOTAL*100)+'%';tr.append(n);});
 bar.addEventListener('pointerdown',e=>{if(phase==='loading')return;drag=true;bar.setPointerCapture(e.pointerId);bar.querySelector('.fill').style.width=(tAt(e)/TOTAL*100)+'%';e.preventDefault();});
 bar.addEventListener('pointerleave',()=>tip.classList.remove('on'));
 bar.addEventListener('pointermove',e=>{const t=tAt(e);tip.textContent=label(t);tip.style.left=(t/TOTAL*100)+'%';tip.classList.add('on');if(drag)bar.querySelector('.fill').style.width=(t/TOTAL*100)+'%';});
 bar.addEventListener('pointerup',e=>{if(!drag)return;drag=false;seekTo(tAt(e));});
 bar.addEventListener('pointercancel',()=>{drag=false;});
 setInterval(()=>{if(!drag&&phase!=='loading')bar.querySelector('.fill').style.width=((phase==='ready'?(pendingStart?pendingStart.t:0):position())/TOTAL*100)+'%';if(phase!=='loading'&&phase!=='ready')updateStatus();},250);}
function next(){if(phase==='loading')return;if(car){car.skip=true;if(paused)resume();return;}if(phase==='ready'){run();return;}if(waiter){const w=waiter;waiter=null;setPaused(false);if(w.token===runToken){setPhase('camera');w.resolve();}}}
// Scene numbers «board.scene» (2.3 = Lavagna 2, third scene), as on the seek bar; times mm:ss of the seek bar (voice time).
const boardNo=f=>ALL_BOARDS.indexOf(BOARDS[f.bi])+1;
const sceneNo=f=>boardNo(f)+'.'+(FLAT.filter(g=>g.bi===f.bi).indexOf(f)+1);
const sceneTitle=f=>{const lab=(DATA.labels||[]).find(l=>l.section===f.sec.id&&!l.small);return lab?lab.text.replace(/^\d+\s·\s/,''):(f.sec.title||f.sec.id);};
const mmss=t=>{t=Math.max(0,Math.floor(t+1e-6));return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');};
const flatAt=t=>{let k=FLAT.findIndex(f=>t<f.start+f.dur);return k<0?FLAT.length-1:k;};
function sceneNow(){const f=FLAT[curIdx];return f?'Scene '+sceneNo(f)+' · '+mmss(position()):'';}
// «Share this moment»: link to the current point, #s=2.3&t=04:12 (t wins; s alone = start of that scene).
const SITE='https://culetti.github.io/tuotempo-lavagna/';
function shareLink(){const t=phase==='ready'?(pendingStart?pendingStart.t:0):position();const f=FLAT[flatAt(Math.min(t,TOTAL-0.01))];
 const base=/^https?:$/.test(location.protocol)?location.origin+location.pathname:SITE;const qs=new URLSearchParams();if(ONLY)qs.set('lavagna',String(ALL_BOARDS.indexOf(ONLY)+1));if(continuous)qs.set('auto','1');if(lang==='it')qs.set('lang','it');const q=qs.toString();return base+(q?'?'+q:'')+'#s='+sceneNo(f)+'&t='+mmss(t);}
function share(){const url=shareLink();const box=$('shareBox');
 const fallback=()=>{box.querySelector('input').value=url;box.classList.add('on');const i=box.querySelector('input');i.focus();i.select();};
 if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(url).then(()=>{box.classList.remove('on');uiToast('Link copied · '+url.replace(/^https?:\/\//,''));},fallback);else fallback();}
function parseMoment(h=location.hash){const p=new URLSearchParams(String(h).replace(/^#/,''));let t=null;
 const tt=p.get('t');if(tt){const m=tt.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);if(m)t=(+m[1]||0)*60+(+m[2]);}
 const ss=p.get('s');if(t==null&&ss){const f=FLAT.find(f=>sceneNo(f)===ss);if(f)t=f.start;}
 return t==null?null:Math.max(0,Math.min(TOTAL-0.5,t));}
// A link with #t=… opens on that point: boards drawn up to that scene, camera on it, then waits for the click (audio needs a gesture).
let pendingStart=null;
function prepareMoment(t){pendingStart={t};const k=flatAt(t),f=FLAT[k];curIdx=k;for(const o of Object.values(objects)){o.mask.getContext('2d').clearRect(0,0,o.w,o.h);o.shown=false;o.dirty=true;o.progress=0;}
 for(let i=0;i<k;i++)instantDone(FLAT[i].sec);for(let bi=0;bi<f.bi;bi++)finals[BOARDS[bi].id]=1;
 const r=BOARDS[f.bi].region;cam={cx:r.x+r.w/2,cy:r.y+r.h/2,w:Math.max(r.w+220,(r.h+180)*16/9)};hand=null;render();  // whole board, drawn up to that scene
 $('start').style.display='none';const h=$('startHint');h.textContent='Starts at Scene '+sceneNo(f)+' · '+mmss(t)+' — click to play';h.classList.add('on');
 $('status').textContent='Ready · Scene '+sceneNo(f)+' · '+mmss(t);uiPoke(true);}
function startFromReady(){if(pendingStart){const t=pendingStart.t;seekTo(t);}else run();}
window.addEventListener('hashchange',()=>{const t=parseMoment();if(t==null||phase==='loading')return;if(phase==='ready')prepareMoment(t);else seekTo(t);});
// Pause (click on the board or Space): freezes voice, hand/strokes, every timer, the camera and the photo clip; the same key resumes.
// On a photo stop that is waiting, Space/click still continue (unless its clip is still running: then they pause/resume the clip).
// ←/→/R/seek resume playback from the new point; + − and I work while paused and keep the pause.
let paused=false,clipPending=false,noVoice=false;
const clipBusy=()=>clipPending||(photoVideo&&!photoVideo.ended);
function canPause(){if(['loading','ready','error','ended'].includes(phase))return false;if(continuous)return true;if(['boardEnd','name','pause'].includes(phase))return false;if(waiter)return !!clipBusy();return true;}
function setPaused(on){paused=on;document.body.dataset.paused=on?'1':'';$('frame').classList.toggle('paused',on);const b=$('playBtn');if(b){b.textContent=on?'▶ Resume':'❚❚ Pause';b.title=(on?'Resume':'Pause')+' · Space or click on the board';}
 if(on){if(audio)audio.pause();if(photoVideo)photoVideo.pause();if(musicEl&&!musicEl.paused){musicEl.pause();musicEl._held=true;}updateStatus();uiPoke(true);}else{updateStatus();uiPoke(true);}}
function pause(){if(paused||!canPause())return false;setPaused(true);return true;}
function resume(){if(!paused)return false;setPaused(false);if(musicEl&&musicEl._held){musicEl._held=false;musicEl.play().catch(()=>{});musicApply(200);}if(audio&&!audio.ended)audio.play().catch(()=>{});if(photoVideo&&!photoVideo.ended)photoVideo.play().catch(()=>{});return true;}
function togglePause(){if(paused)return resume();return pause();}
// Space / click on the board: start, resume, pause, or continue from a stop.
function press(){if(phase==='loading')return;if(paused){resume();return;}if(phase==='ready'){startFromReady();return;}if(continuous){pause();return;}if(waiter&&!clipBusy()){next();return;}if(!pause()&&waiter)next();}
function toggleLanguage(){lang=lang==='en'?'it':'en';subtitle();$('langBtn').textContent='Subtitles '+lang.toUpperCase();}
function showError(e){console.error(e);cancel();$('error').style.display='block';$('error').textContent='Cannot open the whiteboard: '+e.message;setPhase('error');}
async function init(){if(ONLY){const t='TuoTempo · '+boardLabel(ONLY);document.title=t;const y=document.querySelector('#start p');if(y)y.textContent=boardLabel(ONLY);}try{const entries=await Promise.all(Object.entries(DATA.art).map(async([key,a])=>{const image=await loadImage(a.src),mask=document.createElement('canvas'),comp=document.createElement('canvas');mask.width=comp.width=a.w;mask.height=comp.height=a.h;const o={...a,image,mask,comp,scale:a.width/a.w,dirty:true,shown:false,progress:0};prepareSegments(o);return [key,o];}));objects=Object.fromEntries(entries);handImage=await loadImage(DATA.hand.src);await document.fonts.ready;$('loading').style.display='none';setPhase('ready');render();setContinuous(continuous,true);const t0=parseMoment();if(t0!=null)prepareMoment(t0);}catch(e){showError(e);}}
$('frame').addEventListener('click',e=>{if(!e.target.closest('#toolbar'))press();});
$('nextBtn').onclick=next;$('playBtn').onclick=()=>{if(phase==='ready')startFromReady();else togglePause();};$('shareBtn').onclick=e=>{e.stopPropagation();share();};$('shareBox').addEventListener('click',e=>e.stopPropagation());$('shareBox').querySelector('button').onclick=e=>{e.stopPropagation();$('shareBox').classList.remove('on');};$('resetBtn').onclick=()=>{if(phase!=='loading')run();};$('langBtn').textContent='Subtitles '+lang.toUpperCase();$('langBtn').onclick=toggleLanguage;
function fullscreen(){if(document.fullscreenElement){if(document.exitFullscreen)document.exitFullscreen().catch(()=>{});}else if($('frame').requestFullscreen)$('frame').requestFullscreen().catch(()=>{});}
$('fullBtn').onclick=fullscreen;$('backBtn').onclick=skipBack;$('fwdBtn').onclick=skipForward;$('speedBtn').onclick=()=>setSpeed(SPEEDS[(SPEEDS.indexOf(speed)+1)%SPEEDS.length]||1);$('autoBtn').onclick=e=>{e.stopPropagation();setContinuous(!continuous);};buildSeek();setSpeed(speed);$('hideBtn').onclick=()=>uiSetMode(uiMode==='hidden'?'auto':'hidden');uiInit();
document.addEventListener('keydown',e=>{if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;const k=e.key.toLowerCase();if(e.code==='Space'){e.preventDefault();press();}else if(e.key==='ArrowRight'){e.preventDefault();skipForward();}else if(e.key==='ArrowLeft'){e.preventDefault();skipBack();}else if(e.key==='+'||e.key==='='){e.preventDefault();speedStep(1);}else if(e.key==='-'||e.key==='_'){e.preventDefault();speedStep(-1);}else if(k==='r'){e.preventDefault();if(phase!=='loading')run();}else if(k==='c'){e.preventDefault();setContinuous(!continuous);}else if(k==='i')toggleLanguage();else if(k==='f')fullscreen();else if(k==='h')uiCycle();});

function previewMano(opts){
 $('start').style.display='none';if(typeof uiSetMode==='function')uiSetMode('hidden');
 for(const o of Object.values(objects)){o.mask.getContext('2d').clearRect(0,0,o.w,o.h);o.shown=false;o.dirty=true;o.progress=0;o.si=0;}
 for(const l of DATA.labels||[])if(l.small){l.write=0;if(l._sign){l._sign.si=0;l._sign.mask.getContext('2d').clearRect(0,0,l._sign.boxW,l._sign.boxH);}}
 hand=null;
 if(opts.kind==='sign'){
  const l=(DATA.labels||[]).find(x=>x.small&&(!opts.section||x.section===opts.section));
  if(!l)return {error:'no sign'};
  const s=buildSign(l);s.si=0;s.mask.getContext('2d').clearRect(0,0,s.boxW,s.boxH);
  const t=Math.max(0,Math.min(1,opts.t||0));l.write=t<=0?0:Math.max(0.001,t);
  const h=t<=0?null:revealSign(l,t);if(h)hand={x:h.x,y:h.y};
  cam={cx:l.x+s.tw/2,cy:l.y-36,w:opts.w||920};render();
  return {ok:true,total:s.total,nseg:s.segs.length,nstrokes:s.segs.filter(x=>!x.lift).length,nlift:s.segs.filter(x=>x.lift).length,hand,tw:s.tw,text:l.text};
 }
 const o=objects[opts.id];if(!o)return {error:'no art '+opts.id};
 revealTo(o,Math.max(0,Math.min(1,opts.t||0)));
 cam={...cameraFor(o)};if(opts.w)cam.w=opts.w;if(opts.cx)cam.cx=opts.cx;if(opts.cy)cam.cy=opts.cy;
 render();
 return {ok:true,progress:o.progress,hand,breaks:(o.breaks||[]).length,total:o.total};
}
// Read-only diagnostics for local verification; no network, telemetry or external API.
window.Whiteboard={getState:()=>({status:$('status').textContent,hint:$('startHint').classList.contains('on')?$('startHint').textContent:null,pending:pendingStart&&pendingStart.t,waiting:!!waiter,phase,lang,section:currentSection?.id,cue:currentCue?.en,token:runToken,shown:Object.keys(objects).filter(k=>objects[k].shown),cam:{...cam},nameFilter:nameGag?{...nameGag.frame}:null,finalProgress,finals:{...finals},board:currentSection?boardOf(currentSection.id).id:null,speed,stage,curIdx,pos:position(),total:TOTAL,audioTime:audio?audio.currentTime:null,audioRate:audio?audio.playbackRate:null,paused,continuous,clipTime:photoVideo?photoVideo.currentTime:null,clipPaused:photoVideo?photoVideo.paused:null,carousel:car?{ms:Math.round(car.ms),total:car.total}:null,musicTime:musicEl&&!musicEl.paused?musicEl.currentTime:null,musicVol:musicEl?+musicEl.volume.toFixed(3):null,musicPaused:musicEl?musicEl.paused:null,progress:Object.fromEntries(Object.entries(objects).filter(([k,o])=>o.shown).map(([k,o])=>[k,o.progress]))}),next,press,pause,resume,shareLink,share,restart:run,toggleLanguage,seekTo,skipForward,skipBack ,setSpeed,setContinuous,previewMano};
init();
