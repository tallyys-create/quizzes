import { enterDesktopFullscreen } from "./quiz-fullscreen.js?v=1";
import {catalog,rounds,extraPosterIds} from "./quiz-filmes-data.js?v=3";
import {createSearch} from "./quiz-filmes-search.js?v=1";
import {installSounds,sfx,stopSfx,animateScore,animateEntry} from "./quiz-sounds.js?v=2";
const $=id=>document.getElementById(id);
installSounds();
const byId=new Map(catalog.map(f=>[f.id,f]));
const byRound=new Map(rounds.map(r=>[r.id,r]));
const search=createSearch(catalog);
const frameLevels=["dificil","medio","facil"];
const pointValues=[100,70,50];
const pointsFormat=new Intl.NumberFormat("pt-BR");
const base="assets/quiz-frames/";
const frameUrl=(round,level)=>base+round.slug+"-"+level+".webp";
const posterUrl=id=>byRound.has(id)?base+byRound.get(id).slug+"-poster.webp":"assets/quiz-movie-posters/"+id+".webp";
const posterPool=new Set([...rounds.map(r=>r.id),...extraPosterIds]);
const decoyUses=new Map();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const reduce=matchMedia("(prefers-reduced-motion: reduce)");
const screens=["welcome","question","results"];
let screen="welcome",stage=0,frameIndex=0,currentPhotos=null,playerName="",questions=[],index=0,score=0,correctCount=0,hits=[0,0,0],selected=null,revealed=false,busy=false,attemptAdvance=false,gameSerial=0,suggestions=[],activeSuggestion=-1;
let scoreFile=null,scoreImageUrl="";
const prepared=new Map();
function shuffle(list){let a=[...list];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function showScreen(name,heading){screen=name;screens.forEach(s=>$(s).hidden=s!==name);window.scrollTo(0,0);$(heading).focus({preventScroll:true})}
const stopWords=new Set(["a","o","as","os","de","da","do","das","dos","e","em","um","uma","para","the","of","filme","disney","movie","ao","com"]);
const titleTokens=f=>new Set(f.title.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().split(/[^a-z]+/).filter(t=>t.length>3&&!stopWords.has(t)));
const tags=f=>new Set((f.genre||"").split(" · ").filter(Boolean));
const genreWeights={"Animação":4,"Terror":4,"Musical":3.4,"Fantasia":2.7,"Comédia":2.7,"Romance":3,"Suspense":3,"Drama":2.1,"Adolescente":2.1,"Disney":1.5,"Infantil":2.4,"Brasil":2};
function decoys(round){
  const right=byId.get(round.id), target=tags(right), tokens=titleTokens(right);
  const pool=shuffle(catalog.filter(f=>f.id!==right.id&&posterPool.has(f.id))).map(f=>{
    const ft=tags(f);
    let n=[...ft].filter(t=>target.has(t)).reduce((n,t)=>n+(genreWeights[t]||1.7),0);
    // Related sequels, remakes and franchises get extra weight; avoid
    // mixing animated and live-action films when better options exist.
    const matches=[...titleTokens(f)].filter(t=>tokens.has(t)).length;
    n+=matches?Math.min(8,4+matches*1.9):0;
    if(ft.has("Animação")!==target.has("Animação"))n-=2.8;
    const y=Math.abs(parseInt(right.year)-parseInt(f.year));
    if(Number.isFinite(y))n+=Math.max(0,2-y/8);
    n-=Math.min(3,(decoyUses.get(f.id)||0)*.75);
    return {f,n:n+Math.random()*3.7};
  }).sort((a,b)=>b.n-a.n);
  // At least five of the nine alternatives come from the broader tierlist.
  // The remaining four can be any related movie, including other questions.
  const used=new Set([right.id]);
  const chosen=[];
  for(const {f} of pool.filter(x=>!byRound.has(x.f.id)).slice(0,5)){chosen.push(f.id);used.add(f.id)}
  for(const {f} of pool){if(chosen.length===9)break;if(!used.has(f.id)){chosen.push(f.id);used.add(f.id)}}
  for(const id of chosen)decoyUses.set(id,(decoyUses.get(id)||0)+1);
  return shuffle([right.id,...chosen]);
}
function loadImage(url,attempt=0){
  return new Promise((resolve,reject)=>{
    const image=new Image();image.decoding="async";let settled=false;
    const timeout=setTimeout(()=>fail(),9500);
    function fail(){if(settled)return;settled=true;clearTimeout(timeout);image.onload=image.onerror=null;image.removeAttribute("src");reject(Error("Imagem indisponível"))}
    image.onerror=fail;
    image.onload=async()=>{try{await image.decode?.()}catch{}if(settled)return;if(!image.naturalWidth){fail();return}settled=true;clearTimeout(timeout);image.onload=image.onerror=null;resolve(image)};
    image.src=url+(attempt?"?retry="+Date.now():"");
  }).catch(e=>attempt===0?loadImage(url,1):Promise.reject(e));
}
function prepare(question,step=0){
  // Separate caches keep the 100-point frame fast: more expensive choices
  // are loaded only once the player requests the second clue.
  const key=question.id+"-"+step;
  if(prepared.has(key))return prepared.get(key);
  let load;
  if(step===0)load=Promise.all([loadImage(frameUrl(question,frameLevels[0])),loadImage(posterUrl(question.id))]).then(([frame,cover])=>({frame,cover}));
  else if(step===1)load=loadImage(frameUrl(question,frameLevels[1])).then(frame=>({frame}));
  else load=Promise.all([loadImage(frameUrl(question,frameLevels[2])),...question.options.map(id=>loadImage(posterUrl(id)))]).then(([frame,...covers])=>({frame,covers:new Map(question.options.map((id,i)=>[id,covers[i]]))}));
  const p=load.catch(e=>{if(prepared.get(key)===p)prepared.delete(key);throw e});
  prepared.set(key,p);return p;
}
function warm(){
  const q=questions[index],next=questions[index+1],serial=gameSerial;
  if(q)prepare(q,1).catch(()=>{});
  if(next)prepare(next,0).catch(()=>{});
  if(stage>=1&&q&&serial===gameSerial)prepare(q,2).catch(()=>{});
}
function updateScore(){
  $("live-score").textContent=pointsFormat.format(score)+" pts · "+correctCount+(correctCount===1?" acerto":" acertos");
  $("level-label").textContent=revealed?"Rodada encerrada":"Vale "+pointValues[stage]+" pontos";
}
function clearSuggestions(){suggestions=[];activeSuggestion=-1;$("suggestions").replaceChildren();$("suggestions").hidden=true;$("guess").setAttribute("aria-expanded","false");$("guess").removeAttribute("aria-activedescendant")}
function chooseFilm(f){selected=f;$("guess").value=f.title;clearSuggestions();$("search-status").textContent="Filme selecionado."; $("confirm").disabled=false;sfx("click");$("guess").focus({preventScroll:true})}
function selectSuggestion(i){activeSuggestion=i;Array.from($("suggestions").children).forEach((el,j)=>el.setAttribute("aria-selected",String(i===j)));if(i>=0){$("guess").setAttribute("aria-activedescendant","suggestion-"+i);$("suggestions").children[i]?.scrollIntoView({block:"nearest"})}else $("guess").removeAttribute("aria-activedescendant")}
function renderSuggestions(){
  const q=$("guess").value.trim(); selected=null;$("confirm").disabled=!q;clearSuggestions();
  if(!q){$("search-status").textContent="";return}
  suggestions=search.suggest(q);const ul=$("suggestions");
  suggestions.forEach((f,i)=>{
    const li=document.createElement("li");li.id="suggestion-"+i;li.role="option";li.setAttribute("aria-selected","false");
    const title=document.createElement("span");title.textContent=f.title;const year=document.createElement("small");year.textContent=f.year;
    li.append(title,year);li.addEventListener("pointerdown",e=>e.preventDefault());li.addEventListener("click",()=>chooseFilm(f));ul.append(li)
  });
  ul.hidden=!suggestions.length;$("guess").setAttribute("aria-expanded",String(!!suggestions.length));
  $("search-status").textContent=suggestions.length?"Selecione uma sugestão ou confirme o que digitou.":"Nenhum filme encontrado. Você ainda pode confirmar o que digitou.";
}
$("guess").addEventListener("input",renderSuggestions);
$("guess").addEventListener("keydown",e=>{
  if(e.key==="ArrowDown"&&suggestions.length){e.preventDefault();selectSuggestion((activeSuggestion+1)%suggestions.length)}
  else if(e.key==="ArrowUp"&&suggestions.length){e.preventDefault();selectSuggestion(activeSuggestion<=0?suggestions.length-1:activeSuggestion-1)}
  else if(e.key==="Escape"){clearSuggestions()}
  else if(e.key==="Enter"&&activeSuggestion>=0&&suggestions[activeSuggestion]){e.preventDefault();chooseFilm(suggestions[activeSuggestion])}
});
$("guess-form").addEventListener("submit",e=>{e.preventDefault();if(!$("confirm").disabled)confirmGuess()});
function showFrame(i){
  if(i>stage||!currentPhotos?.frames[i])return;
  const photo=currentPhotos.frames[i];
  if($("frame")!==photo){$("frame").replaceWith(photo);photo.id="frame"}
  photo.alt=(i+1)+"º frame do filme a adivinhar";frameIndex=i;
  for(const b of $("frame-nav").children){
    const n=Number(b.dataset.frame);b.disabled=n>stage;b.setAttribute("aria-pressed",String(n===i));
  }
}
for(const b of $("frame-nav").children)b.onclick=()=>{if(!busy&&Number(b.dataset.frame)<=stage){showFrame(Number(b.dataset.frame));sfx("click")}};
function installChoices(question,covers){
  $("choices").replaceChildren();
  for(const id of question.options){
    const film=byId.get(id),b=document.createElement("button"),name=document.createElement("span"),cover=covers.get(id);
    b.type="button";b.className="film-choice";b.setAttribute("aria-pressed","false");cover.alt="";name.textContent=film.title;b.append(cover,name);
    b.onclick=()=>{if(busy||revealed)return;selected=film;for(const el of $("choices").children)el.setAttribute("aria-pressed",String(el===b));$("confirm").disabled=false;sfx("click")};
    $("choices").append(b);
  }
}
function renderStage(){
  const q=questions[index];
  $("hint-box").hidden=stage<1;$("hint-text").textContent=stage>=1?q.hint:"";
  $("choices").hidden=stage<2;$("guess-form").hidden=stage>=2;
  $("help-box").hidden=stage>=2;
  $("skip").hidden=stage<2;
  const button=$("unlock-help");
  if(stage<2){
    const label=document.createElement("span"),points=document.createElement("strong");
    label.textContent=stage===0?"Liberar 2º frame + dica":"Liberar 3º frame + 10 opções";
    points.textContent=pointValues[stage+1]+" pts";
    button.replaceChildren(label,points);
  }
  button.disabled=stage>=2;
  updateScore();
}
async function unlockHelp(){
  if(busy||revealed||screen!=="question"||stage>=2)return;
  const next=stage+1,button=$("unlock-help"),q=questions[index],status=$("help-status"),feedback=$("attempt-status"),afterWrong=attemptAdvance;
  busy=true;button.disabled=true;$("confirm").disabled=true;$("skip").disabled=true;$("guess").disabled=true;status.hidden=true;button.textContent="Carregando próximo frame…";
  if(!afterWrong)feedback.hidden=true;
  try{
    const [photos]=await Promise.all([prepare(q,next),afterWrong&&!document.hidden?wait(760):Promise.resolve()]);
    currentPhotos.frames[next]=photos.frame;stage=next;
    if(afterWrong){selected=null;$("guess").value="";$("search-status").textContent="";clearSuggestions()}
    if(stage===2){selected=null;clearSuggestions();installChoices(q,photos.covers)}
    attemptAdvance=false;
    renderStage();showFrame(stage);
    if(afterWrong){
      feedback.textContent="Resposta incorreta. Tente novamente valendo "+pointValues[stage]+" pontos!";
      feedback.hidden=false;
    }
    animateEntry($("frame-box"),"quiz-frame-arrive");
    sfx("hint");warm();
  }catch{
    status.hidden=false;status.textContent=afterWrong?"Não foi possível carregar o próximo frame. Tente carregar novamente para continuar.":"Não foi possível carregar a pista. Tente novamente. Sua pontuação ainda não mudou.";
    renderStage();
  }finally{
    busy=false;$("guess").disabled=attemptAdvance;$("skip").disabled=attemptAdvance;$("confirm").disabled=attemptAdvance||(stage===2?!selected:!$("guess").value.trim());button.disabled=stage>=2;
  }
  if(afterWrong&&!attemptAdvance){
    if(stage===2)$("choices").querySelector("button")?.focus({preventScroll:true});
    else $("guess").focus({preventScroll:true});
  }
}
$("unlock-help").onclick=unlockHelp;
async function displayRound(i,button){
  if(busy)return;
  busy=true;const old=button.textContent,status=i===0?$("start-load-status"):$("next-load-status");button.disabled=true;button.textContent="Carregando imagens…";status.hidden=true;
  try{
    const q=questions[i],photos=await prepare(q,0);
    index=i;stage=0;frameIndex=0;selected=null;revealed=false;attemptAdvance=false;currentPhotos={frames:[photos.frame]};
    const cover=photos.cover.cloneNode();cover.id="answer-cover";cover.alt="Capa do filme";$("answer-cover").replaceWith(cover);
    $("answer").hidden=true;$("play").hidden=false;$("frame-nav").hidden=false;
    $("round-label").textContent="Pergunta "+(index+1)+" de "+questions.length;$("round-progress").value=index+1;$("round-progress").max=questions.length;
    $("choices").replaceChildren();$("guess").value="";$("guess").disabled=false;$("attempt-status").hidden=true;$("search-status").textContent="";clearSuggestions();$("confirm").disabled=true;$("skip").disabled=false;$("help-status").hidden=true;
    renderStage();showFrame(0);showScreen("question","question-title");animateEntry($("question"));if(i>0)sfx("transition");
    const keep=new Set(questions.slice(index,index+2).flatMap(q=>[0,1,2].map(n=>q.id+"-"+n)));for(const key of prepared.keys())if(!keep.has(key))prepared.delete(key);
    warm();
  }catch{status.hidden=false;status.textContent="Não foi possível carregar as imagens. Tente novamente."}
  finally{busy=false;button.disabled=false;button.textContent=old}
}
$("start-form").addEventListener("submit",e=>{
  e.preventDefault();if(busy)return;playerName=$("player-name").value.replace(/[\p{Cc}\p{Bidi_Control}]/gu,"").replace(/\s+/g," ").trim();score=0;correctCount=0;hits=[0,0,0];index=0;stage=0;gameSerial++;prepared.clear();decoyUses.clear();
  questions=shuffle(rounds).map(r=>({...r,options:decoys(r)}));sfx("start");enterDesktopFullscreen();displayRound(0,$("start"));
});
function confirmGuess(){if(busy||revealed||attemptAdvance)return;if(stage===2){if(selected)reveal(selected,selected.title)}else {const raw=$("guess").value.trim();if(raw)reveal(selected||search.resolve(raw),raw)}}
$("confirm").onclick=confirmGuess;$("skip").onclick=()=>{if(stage===2)reveal(null,"")};
async function reveal(guess,raw){
  if(busy||revealed||attemptAdvance||screen!=="question")return;
  const right=byId.get(questions[index].id),success=guess?.id===right.id;
  // A failed guess consumes only the current clue, never the entire round.
  // Lock retrying that clue even if the next image fails to load.
  if(!success&&stage<2){
    attemptAdvance=true;selected=null;$("guess").value="";$("search-status").textContent="";clearSuggestions();
    $("attempt-status").textContent="Resposta incorreta. Liberando o próximo frame…";$("attempt-status").hidden=false;
    busy=true;$("guess").disabled=true;$("confirm").disabled=true;$("unlock-help").disabled=true;
    sfx("confirm");if(!document.hidden&&!reduce.matches)await wait(165);
    busy=false;sfx("wrong");await unlockHelp();return;
  }
  busy=true;revealed=true;$("confirm").disabled=true;$("skip").disabled=true;clearSuggestions();
  const earned=success?pointValues[stage]:0;score+=earned;if(success){correctCount++;hits[stage]++}updateScore();
  sfx("confirm");
  const animated=!reduce.matches&&!document.hidden,overlay=$("stinger-overlay"),center=overlay.querySelector(".stinger-center"),ring=overlay.querySelector(".countdown-ring");
  // Cinematic curtain: each panel closes, the spot reveals the verdict,
  // then the panels open over the already-prepared result screen.
  if(animated){
    $("question").inert=true;await wait(165);overlay.classList.remove("active","lit","resolved","opening");
    center.className="stinger-center";ring.textContent="?";$("stinger-text").textContent="Revelando…";$("stinger-points-awarded").hidden=true;
    overlay.hidden=false;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    overlay.classList.add("active");sfx("curtain-close");
    await wait(690);overlay.classList.add("lit");sfx("suspense");
    await wait(760);
    center.className="stinger-center "+(success?"success":"fail");ring.textContent=success?"✓":"×";
    $("stinger-text").textContent=success?"Você acertou!":raw?"Você errou!":"Você passou";
    $("stinger-points-awarded").textContent="+"+earned+" pts";
    $("stinger-points-awarded").hidden=false;overlay.classList.add("resolved");
    sfx(success?"correct":"wrong");await wait(850);
  }else sfx(success?"correct":"wrong");
  $("play").hidden=true;$("hint-box").hidden=true;$("frame-nav").hidden=true;$("answer").hidden=false;$("earned-points").textContent="+"+earned+" pts";$("answer").dataset.correct=String(success);$("verdict-symbol").textContent=success?"✓":"×";$("verdict").textContent=success?"Você acertou!":raw?"Você errou!":"Você passou";$("reveal-title").textContent=right.title;$("answer-year").textContent=right.year;$("answer-cover").alt="Capa de "+right.title;$("picked").textContent=raw?"Sua resposta: "+(guess?.title||raw):"Você deixou esta pergunta em branco.";$("next-round").textContent=index+1===questions.length?"Ver resultado →":"Próxima pergunta →";
  if(animated){overlay.classList.add("opening");overlay.classList.remove("active","lit");sfx("curtain-open");await wait(640);overlay.hidden=true;overlay.classList.remove("opening","resolved");$("question").inert=false}
  $("skip").disabled=false;busy=false;$("reveal-title").focus({preventScroll:true});
}
$("next-round").onclick=()=>{if(busy||!revealed)return;if(index+1===questions.length)showResults();else{displayRound(index+1,$("next-round"))}};
$("restart").onclick=()=>{stopSfx();clearScoreCard();gameSerial++;prepared.clear();sfx("click");showScreen("welcome","welcome-title")};
$("expand-frame").onclick=()=>{$("large-frame").src=$("frame").src;$("frame-dialog").showModal();sfx("click")};
$("close-frame").onclick=()=>$("frame-dialog").close();
$("fullscreen").hidden=!document.fullscreenEnabled;
$("fullscreen").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};
document.addEventListener("fullscreenchange",()=>{$("fullscreen").querySelector("span").textContent=document.fullscreenElement?"Sair":"Tela cheia"});
$("share").onclick=shareScore;

function clearScoreCard() {
  if (scoreImageUrl) URL.revokeObjectURL(scoreImageUrl);
  scoreImageUrl = "";
  scoreFile = null;
  $("score-image").removeAttribute("src");
  $("score-preview").hidden = true;
  $("download-score").hidden = true;
  $("download-score").removeAttribute("href");
}

function renderScoreCard(result) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");

  const backdrop = ctx.createLinearGradient(0, 0, 1080, 1080);
  backdrop.addColorStop(0, "#172d20");
  backdrop.addColorStop(.6, "#101a13");
  backdrop.addColorStop(1, "#36281c");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, 1080, 1080);

  const glow = ctx.createRadialGradient(1000, 950, 0, 1000, 950, 740);
  glow.addColorStop(0, "#ff9c402b");
  glow.addColorStop(1, "#ff9c4000");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.strokeStyle = "#d8edc749";
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, 984, 984);

  function text(value, x, y, weight, size, color, maxWidth) {
    ctx.font = weight + " " + size + 'px "Outfit", Arial, sans-serif';
    while (ctx.measureText(value).width > maxWidth && size > 26) {
      size -= 2;
      ctx.font = weight + " " + size + 'px "Outfit", Arial, sans-serif';
    }
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, maxWidth);
  }

  ctx.textAlign = "left";
  text("ALLANWOODTV", 88, 136, 900, 40, "#fff8ed", 520);
  for (const [index, height] of [28, 56, 87, 50, 72, 36, 55, 25].entries()) {
    const x = 796 + index * 21;
    ctx.fillStyle = index % 3 === 2 ? "#ffb457" : "#a5ea9c";
    ctx.fillRect(x, 122 - height / 2, 10, height);
  }

  ctx.textAlign = "center";
  text("ACERTE O FILME", 540, 286, 900, 70, "#fff8ed", 890);
  text("PELO FRAME", 540, 342, 800, 31, "#a5ea9c", 850);
  ctx.fillStyle = "#f0ffe71b";
  ctx.fillRect(110, 381, 860, 2);
  if (result.name) text(result.name, 540, 470, 800, 62, "#fff8ed", 845);
  text(pointsFormat.format(result.points), 540, 685, 900, 205, "#ffb457", 790);
  text("DE " + pointsFormat.format(result.total*100) + " PONTOS", 540, 754, 800, 35, "#ffcf91", 790);
  const count = result.correct + "/" + result.total + " filmes acertados";
  text(count, 540, 875, 800, 51, "#a5ea9c", 850);
  text(new URL(".", result.link).href.replace(/^https?:\/\//, "").replace(/\/$/, ""),
    540, 970, 600, 29, "#b9c9ba", 845);
  return canvas;
}

function prepareScoreCard(result) {
  const share = $("share");
  share.disabled = true;
  const enableShare = () => { share.disabled = false; };
  try {
    // Prepara o PNG antes do clique para a abertura do compartilhamento nativo.
    renderScoreCard(result).toBlob((blob) => {
      if (screen !== "results") return;
      if (blob) {
        scoreFile = new File([blob], "placar-allanwoodtv-filmes.png", { type: "image/png" });
        scoreImageUrl = URL.createObjectURL(blob);
        $("score-image").src = scoreImageUrl;
        $("score-preview").hidden = false;
        $("download-score").href = scoreImageUrl;
        $("download-score").hidden = false;
      }
      enableShare();
    }, "image/png");
  } catch {
    enableShare();
  }
}

function quizLink() {
  return new URL(location.pathname, location.origin).href;
}

function showResults() {
  prepared.clear();
  clearScoreCard();
  $("total").textContent = pointsFormat.format(score) + " pts";
  $("result-player").textContent = playerName;
  $("result-player").hidden = !playerName;
  $("accuracy").textContent = correctCount + " de " + questions.length + " filmes acertados · Máximo: " + pointsFormat.format(questions.length*100) + " pts";
  pointValues.forEach((p,i)=>$("hits-"+p).textContent=hits[i]);
  $("share-status").textContent = "";
  $("share-copy").hidden = true;
  showScreen("results", "results-title");
  animateEntry($("results"));
  animateScore($("total"),score,n=>pointsFormat.format(n)+" pts",score===questions.length*100);
  prepareScoreCard({ name: playerName, correct: correctCount, points: score, total: questions.length, link: quizLink() });
}

async function shareScore() {
  const link = quizLink();
  const title = "Acerte o Filme pelo Frame · AllanWoodTV";
  const label = pointsFormat.format(score) + " pontos e " + correctCount + " de " + questions.length + " filmes";
  const lead = playerName ? playerName + " fez " : "Fiz ";
  const message = lead + label + " no quiz Acerte o Filme pelo Frame do AllanWoodTV!";
  const payload = { title, text: message, url: link };
  const withImage = scoreFile && navigator.canShare?.({ files: [scoreFile] });

  if (navigator.share) {
    try {
      await navigator.share(withImage ? { ...payload, files: [scoreFile] } : payload);
      if (!withImage && scoreFile) $("share-status").textContent = "Use Baixar imagem para anexar o cartão também.";
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }

  const text = message + "\n" + link;
  try {
    await navigator.clipboard.writeText(text);
    $("share-status").textContent = scoreFile
      ? "Texto e link copiados. Use Baixar imagem para anexar o cartão."
      : "Pontuação copiada para compartilhar.";
  } catch {
    $("share-copy").value = text;
    $("share-copy").hidden = false;
    $("share-copy").select();
    $("share-status").textContent = "Copie o texto para compartilhar sua pontuação.";
  }
}

