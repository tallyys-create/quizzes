// Original, lightweight short cues. Shared by all AllanWoodTV quizzes.
// No media downloads; no audio until a trusted user interaction.
let ctx, master, enabled = true, lastTick = 0;
try { enabled = localStorage.getItem("allanwood-quiz-sfx") !== "off"; } catch {}
const active = new Set();
const patterns = {
  click: [[0,660,.055,.075,"sine"]],
  start: [[0,392,.12,.09,"sine"],[.08,523,.15,.10,"triangle"],[.17,659,.19,.09,"sine"]],
  suspense: [[0,196,.19,.07,"sine"],[.14,245,.18,.065,"sine"],[.29,330,.18,.07,"sine"]],
  correct: [[0,523.25,.16,.13,"triangle"],[.09,659.25,.18,.12,"sine"],[.18,783.99,.25,.10,"triangle"],[.22,1046.5,.28,.055,"sine"]],
  wrong: [[0,349.23,.21,.09,"triangle"],[.13,261.63,.27,.08,"sine"]],
  results: [[0,392,.16,.095,"triangle"],[.12,523.25,.17,.10,"sine"],[.24,659.25,.2,.10,"triangle"],[.36,783.99,.36,.10,"sine"],[.42,1046.5,.40,.07,"sine"],[.42,523.25,.45,.055,"triangle"]]
};
export function unlockSfx() {
  if (!enabled) return;
  try {
    const C = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!C) return;
    if (!ctx) {
      ctx = new C();
      master = ctx.createGain(); master.gain.value = .50;
      const compressor = ctx.createDynamicsCompressor(); compressor.threshold.value = -16;
      master.connect(compressor); compressor.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(()=>{});
  } catch {}
}
export function sfx(type) {
  if (!enabled || !patterns[type] || document.hidden) return;
  unlockSfx();
  if (!ctx || ctx.state === "closed") return;
  if (type === "click") {
    if (performance.now()-lastTick < 90) return;
    lastTick=performance.now();
  }
  try {
    for (const [delay,hz,len,vol,wave] of patterns[type]) {
      const o=ctx.createOscillator(), g=ctx.createGain(), t=ctx.currentTime+delay+.012;
      o.type=wave; o.frequency.setValueAtTime(hz,t); g.gain.setValueAtTime(.0001,t);
      g.gain.exponentialRampToValueAtTime(vol,t+.015);
      g.gain.exponentialRampToValueAtTime(.0001,t+len);
      o.connect(g);g.connect(master); active.add(o);
      o.onended=()=>{active.delete(o);o.disconnect();g.disconnect()};
      o.start(t);o.stop(t+len+.02);
    }
  } catch {}
}
function stopSfx(){for(const o of active)try{o.stop()}catch{}}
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
  document.addEventListener("pointerdown",unlockSfx,{passive:true});
  document.addEventListener("keydown",unlockSfx);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopSfx()});
}
if (document.head && !document.getElementById("quiz-sfx-style")) {
  const style=document.createElement("style");style.id="quiz-sfx-style";style.textContent="@media(max-width:460px){.site-bar .brand{font-size:.73rem;gap:4px}.site-bar .brand img{width:26px;height:26px}.site-bar #sfx-toggle{min-width:34px!important;min-height:34px!important;padding:4px!important}.site-bar .fullscreen{min-height:34px;padding:5px!important}.top #sfx-toggle{min-width:34px!important;min-height:34px!important}}";document.head.append(style);
}
