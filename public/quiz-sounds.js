// Shared, locally hosted audio cues. Music previews remain independent.
let ctx, master, enabled = true, lastTick = 0, active = null;
try { enabled = localStorage.getItem("allanwood-quiz-sfx") !== "off"; } catch {}
const names = ["click","start","suspense","correct","wrong","results","transition","flip","curtain-open","curtain-close","hint","confirm","score","victory"];
const buffers = new Map(), media = new Map();
let preloaded = false;
function context(){
  if(ctx)return ctx;
  try{
    const C=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!C)return;
    ctx=new C();
    master=ctx.createGain();master.gain.value=.74;
    master.connect(ctx.destination);
    return ctx;
  }catch{}
}
function preloadSfx(){
  if(preloaded)return;preloaded=true;
  // Only 14 small, optimized files, fetched in the background; never gate gameplay.
  for(const name of names){
    const url=new URL("assets/sfx/"+name+".mp3",document.baseURI);
    const c=context();
    const a=new Audio(url);a.preload=c?"none":"auto";a.volume=.74;media.set(name,a);
    if(c)fetch(url,{priority:"low"}).then(r=>{if(!r.ok)throw Error("SFX");return r.arrayBuffer()}).then(b=>c.decodeAudioData(b)).then(b=>buffers.set(name,b)).catch(()=>{});
  }
}
export function unlockSfx(){
  if(!enabled)return;
  const c=context();if(c?.state==="suspended")c.resume().catch(()=>{});
}
export function stopSfx(){
  if(!active)return;
  const cue=active;active=null;
  try{
    if(cue.source){
      const t=ctx.currentTime;
      cue.gain.gain.cancelScheduledValues(t);
      cue.gain.gain.setValueAtTime(cue.gain.gain.value,t);
      cue.gain.gain.linearRampToValueAtTime(0,t+.025);
      cue.source.stop(t+.028);
    }else{cue.audio.pause();cue.audio.currentTime=0}
  }catch{}
}
export function sfx(type){
  if(!enabled||!names.includes(type)||document.hidden)return;
  if(type==="click"){
    if(performance.now()-lastTick<85)return;
    lastTick=performance.now();
  }
  unlockSfx();stopSfx();
  const b=buffers.get(type);
  if(b&&ctx?.state==="running"){
    try{
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      source.buffer=b;source.connect(gain);gain.connect(master);
      const cue={source,gain};active=cue;
      source.onended=()=>{if(active===cue)active=null;source.disconnect();gain.disconnect()};
      source.start();return;
    }catch{}
  }
  const audio=media.get(type);if(!audio)return;
  try{
    audio.currentTime=0;const cue={audio};active=cue;
    audio.onended=()=>{if(active===cue)active=null};
    audio.play().catch(()=>{if(active===cue)active=null});
  }catch{}
}
const resultRuns=new WeakMap();
export function animateScore(element,value,format,perfect){
  const panel=element.closest("#results"), token={};
  resultRuns.set(element,token);
  panel?.querySelector(".perfect-result")?.remove();
  panel?.querySelector(".score-confetti")?.remove();
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const numeral=document.createTextNode("");
  const unit=element.dataset.scoreUnit==="pts"?document.createElement("span"):null;
  if(unit){unit.textContent=" pts";element.replaceChildren(numeral,unit)}else element.replaceChildren(numeral);
  function paint(n){const label=format(n);numeral.data=unit?label.replace(/ pts$/,""):label}
  function finish(){
    if(resultRuns.get(element)!==token||panel?.hidden)return;
    paint(value);
    element.classList.remove("score-counting");element.classList.add("score-settled");
    if(perfect){
      const label=document.createElement("p");label.className="perfect-result";label.textContent="Pontuação perfeita!";
      element.after(label);
      if(!reduce&&!document.hidden&&panel){
        const burst=document.createElement("div");burst.className="score-confetti";burst.setAttribute("aria-hidden","true");
        for(let i=0;i<20;i++){const bit=document.createElement("i");bit.style.setProperty("--x",((i%10)*10+5)+"%");bit.style.setProperty("--delay",((i%5)*.05)+"s");bit.style.setProperty("--tilt",((i%4-1.5)*80)+"deg");burst.append(bit)}
        panel.append(burst);setTimeout(()=>burst.remove(),1900);
      }
    }
    sfx(perfect?"victory":"results");
  }
  element.classList.remove("score-settled","score-counting");
  if(reduce||document.hidden||value===0){finish();return}
  element.classList.add("score-counting");paint(0);sfx("score");
  const start=performance.now();
  function tick(now){
    if(resultRuns.get(element)!==token||panel?.hidden)return;
    if(document.hidden){finish();return}
    const p=Math.min(1,(now-start)/2550);
    paint(Math.min(value,Math.round(value*(1-Math.pow(1-p,2)))));
    if(p<1)requestAnimationFrame(tick);else finish();
  }
  requestAnimationFrame(tick);
}
function updateToggle(){const b=document.getElementById("sfx-toggle");if(!b)return;b.setAttribute("aria-pressed",String(enabled));b.setAttribute("aria-label",enabled?"Desativar efeitos sonoros":"Ativar efeitos sonoros");b.title=b.getAttribute("aria-label");b.innerHTML=enabled?'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></svg>':'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4zM16 9l6 6m0-6-6 6"/></svg>'}
export function installSounds() {
  const header=document.querySelector(".site-bar, .top"); if(!header || document.getElementById("sfx-toggle"))return;
  const b=document.createElement("button");b.id="sfx-toggle";b.type="button";b.className="quiet";
  b.style.cssText="display:inline-grid;place-items:center;min-width:40px;min-height:40px;padding:7px;flex-shrink:0;border-radius:10px;background:#f0ffe70c;border:1px solid #f0ffe72a;color:#fff8ed;cursor:pointer";
  const full=document.getElementById("fullscreen");
  if(full){const controls=document.createElement("div");controls.style.cssText="display:flex;justify-content:flex-end;gap:6px;align-items:center;flex-wrap:wrap";full.replaceWith(controls);controls.append(b,full)}
  else {header.append(b)}
  b.addEventListener("click",()=>{enabled=!enabled;try{localStorage.setItem("allanwood-quiz-sfx",enabled?"on":"off")}catch{};if(enabled){unlockSfx();sfx("click")}else stopSfx();updateToggle()});
  updateToggle();
  preloadSfx();
  document.addEventListener("pointerdown",unlockSfx,{passive:true});
  document.addEventListener("keydown",unlockSfx);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopSfx()});
}
if (document.head && !document.getElementById("quiz-sfx-style")) {
  const style=document.createElement("style");style.id="quiz-sfx-style";style.textContent="@media(max-width:460px){.site-bar .brand{font-size:.73rem;gap:4px}.site-bar .brand img{width:26px;height:26px}.site-bar #sfx-toggle{min-width:34px!important;min-height:34px!important;padding:4px!important}.site-bar .fullscreen{min-height:34px;padding:5px!important}.top #sfx-toggle{min-width:34px!important;min-height:34px!important}}";document.head.append(style);
}

if(document.head){
  const css=document.createElement("style");css.textContent=`
  .quiz-round-arrive{animation:quiz-round-in .33s cubic-bezier(.2,.8,.2,1) both}
  .quiz-frame-arrive{animation:quiz-frame-in .42s cubic-bezier(.2,.75,.25,1) both}
  @keyframes quiz-round-in{from{opacity:.4;transform:translateY(9px)}to{opacity:1;transform:none}}
  @keyframes quiz-frame-in{from{opacity:.5;transform:scale(.984)}to{opacity:1;transform:none}}
  #total{font-variant-numeric:tabular-nums}
  .score-counting{opacity:.9}.score-settled{animation:score-land .46s cubic-bezier(.2,.8,.2,1.2)}
  @keyframes score-land{0%{transform:scale(.97)}40%{transform:scale(1.045)}100%{transform:scale(1)}}
  .perfect-result{font-weight:800;font-size:clamp(1.1rem,3vw,1.5rem);color:#ffb457;margin:.3em 0 .5em;animation:quiz-round-in .35s both}
  #results{position:relative;isolation:isolate}
  .score-confetti{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2}
  .score-confetti i{position:absolute;left:var(--x);top:-15px;width:7px;height:12px;background:#b4ef52;border-radius:2px;animation:confetti-fall 1.6s var(--delay) ease-in both}
  .score-confetti i:nth-child(3n){background:#ffb457}.score-confetti i:nth-child(5n){background:#fff8ed}
  @keyframes confetti-fall{from{opacity:1;transform:translateY(0) rotate(0)}to{opacity:0;transform:translateY(min(65vh,550px)) rotate(var(--tilt))}}
  @media(prefers-reduced-motion:reduce){.quiz-round-arrive,.quiz-frame-arrive,.score-settled,.perfect-result,.score-confetti i{animation:none}}
  `;document.head.append(css);
}
export function animateEntry(element,className="quiz-round-arrive"){
  if(!element||document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  element.classList.remove(className);
  requestAnimationFrame(()=>element.classList.add(className));
}
