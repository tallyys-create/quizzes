import {catalog,rounds,extraPosterIds} from "./quiz-filmes-data.js?v=2";
import {createSearch} from "./quiz-filmes-search.js?v=1";
import {installSounds,sfx} from "./quiz-sounds.js?v=1";
const $=id=>document.getElementById(id);
installSounds();
const byId=new Map(catalog.map(f=>[f.id,f]));
const byRound=new Map(rounds.map(r=>[r.id,r]));
const search=createSearch(catalog);
const levelNames={facil:"Fácil",medio:"Médio",dificil:"Difícil"};
const base="assets/quiz-frames/";
const frameUrl=(round,level)=>base+round.slug+"-"+level+".webp";
const posterUrl=id=>byRound.has(id)?base+byRound.get(id).slug+"-poster.webp":"assets/quiz-movie-posters/"+id+".webp";
const posterPool=new Set([...rounds.map(r=>r.id),...extraPosterIds]);
const decoyUses=new Map();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const reduce=matchMedia("(prefers-reduced-motion: reduce)");
const screens=["welcome","question","results"];
let screen="welcome",level="facil",playerName="",questions=[],index=0,score=0,selected=null,revealed=false,busy=false,gameSerial=0,suggestions=[],activeSuggestion=-1;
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
  // At least four of the seven alternatives come from the broader tierlist.
  // The remaining three can be any related movie, including other questions.
  const used=new Set([right.id]);
  const chosen=[];
  for(const {f} of pool.filter(x=>!byRound.has(x.f.id)).slice(0,4)){chosen.push(f.id);used.add(f.id)}
  for(const {f} of pool){if(chosen.length===7)break;if(!used.has(f.id)){chosen.push(f.id);used.add(f.id)}}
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
function prepare(question){
  if(prepared.has(question.id))return prepared.get(question.id);
  const p=Promise.all([loadImage(frameUrl(question,level)),...question.options.map(id=>loadImage(posterUrl(id)))]).then(([frame,...covers])=>({frame,covers:new Map(question.options.map((id,i)=>[id,covers[i]]))})).catch(e=>{if(prepared.get(question.id)===p)prepared.delete(question.id);throw e});
  prepared.set(question.id,p);return p;
}
function warm(){
  const serial=gameSerial, next=questions[index+1],after=questions[index+2];
  if(next)prepare(next).catch(()=>{}).then(()=>{if(serial===gameSerial&&after&&questions[index+2]===after)prepare(after).catch(()=>{})});
}
function updateScore(){ $("live-score").textContent=score+(score===1?" acerto":" acertos") }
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
function installRound(question,photos){
  $("frame").replaceWith(photos.frame);photos.frame.id="frame";photos.frame.alt="Cena do filme a adivinhar";
  const rightPoster=photos.covers.get(question.id);const revealPoster=rightPoster.cloneNode();revealPoster.id="answer-cover";revealPoster.alt="Capa do filme";$("answer-cover").replaceWith(revealPoster);
  $("choices").replaceChildren();
  if(level==="facil"){
    for(const id of question.options){const film=byId.get(id),b=document.createElement("button"),name=document.createElement("span"),cover=photos.covers.get(id);
      b.type="button";b.className="film-choice";b.setAttribute("aria-pressed","false");cover.alt="";name.textContent=film.title;b.append(cover,name);b.onclick=()=>{if(busy||revealed)return;selected=film;for(const el of $("choices").children)el.setAttribute("aria-pressed",String(el===b));$("confirm").disabled=false;sfx("click")};$("choices").append(b)}
  }
}
async function displayRound(i,button){
  if(busy)return;
  busy=true;const old=button.textContent, status=i===0?$("start-load-status"):$("next-load-status");button.disabled=true;button.textContent="Carregando imagens…";status.hidden=true;
  try{
    const q=questions[i],photos=await prepare(q);index=i;selected=null;revealed=false;
    $("answer").hidden=true;$("play").hidden=false;$("round-label").textContent="Pergunta "+(index+1)+" de "+questions.length;$("round-progress").value=index+1;$("round-progress").max=questions.length;$("level-label").textContent=levelNames[level];updateScore();
    $("choices").hidden=level!=="facil";$("guess-form").hidden=level==="facil";$("hint-box").hidden=level!=="medio";$("hint-text").textContent=level==="medio"?q.hint:"";
    $("guess").value="";$("search-status").textContent="";clearSuggestions();$("confirm").disabled=true;installRound(q,photos);showScreen("question","question-title");
    const keep=new Set(questions.slice(index,index+3).map(q=>q.id));for(const key of prepared.keys())if(!keep.has(key))prepared.delete(key);warm();
  }catch{status.hidden=false;status.textContent="Não foi possível carregar as imagens. Tente novamente."}
  finally{busy=false;button.disabled=false;button.textContent=old}
}
$("start-form").addEventListener("submit",e=>{
  e.preventDefault();if(busy)return;level=new FormData(e.currentTarget).get("level");playerName=$("player-name").value.replace(/[\p{Cc}\p{Bidi_Control}]/gu,"").replace(/\s+/g," ").trim();score=0;index=0;gameSerial++;prepared.clear();decoyUses.clear();
  questions=shuffle(rounds).map(r=>({...r,options:level==="facil"?decoys(r):[r.id]}));sfx("start");displayRound(0,$("start"));
});
function confirmGuess(){if(busy||revealed)return;if(level==="facil"){if(selected)reveal(selected,selected.title)}else {const raw=$("guess").value.trim();if(raw)reveal(selected||search.resolve(raw),raw)}}
$("confirm").onclick=confirmGuess;$("skip").onclick=()=>reveal(null,"");
async function reveal(guess,raw){
  if(busy||revealed||screen!=="question")return;busy=true;revealed=true;$("confirm").disabled=true;$("skip").disabled=true;clearSuggestions();
  const right=byId.get(questions[index].id),success=guess?.id===right.id;score+=Number(success);updateScore();
  const animated=!reduce.matches&&!document.hidden,overlay=$("stinger-overlay"),center=overlay.querySelector(".stinger-center"),ring=overlay.querySelector(".countdown-ring");
  if(animated){$("question").inert=true;center.className="stinger-center";ring.textContent="?";$("stinger-text").textContent="Revelando…";overlay.hidden=false;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));overlay.classList.add("active");sfx("suspense");await wait(620);center.className="stinger-center "+(success?"success":"fail");ring.textContent=success?"✓":"×";$("stinger-text").textContent=success?"Você acertou!":raw?"Você errou!":"Você passou";sfx(success?"correct":"wrong");await wait(580)}else sfx(success?"correct":"wrong");
  $("play").hidden=true;$("answer").hidden=false;$("answer").dataset.correct=String(success);$("verdict-symbol").textContent=success?"✓":"×";$("verdict").textContent=success?"Você acertou!":raw?"Você errou!":"Você passou";$("reveal-title").textContent=right.title;$("answer-year").textContent=right.year;$("answer-cover").alt="Capa de "+right.title;$("picked").textContent=raw?"Sua resposta: "+(guess?.title||raw):"Você deixou esta pergunta em branco.";$("next-round").textContent=index+1===questions.length?"Ver resultado →":"Próxima pergunta →";
  if(animated){overlay.classList.remove("active");await wait(380);overlay.hidden=true;$("question").inert=false}
  $("skip").disabled=false;busy=false;$("reveal-title").focus({preventScroll:true});
}
$("next-round").onclick=()=>{if(busy||!revealed)return;if(index+1===questions.length)showResults();else{sfx("click");displayRound(index+1,$("next-round"))}};
$("restart").onclick=()=>{clearScoreCard();gameSerial++;prepared.clear();sfx("click");showScreen("welcome","welcome-title")};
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
  text("PELO FRAME · " + levelNames[level].toUpperCase(), 540, 342, 800, 31, "#a5ea9c", 850);
  ctx.fillStyle = "#f0ffe71b";
  ctx.fillRect(110, 381, 860, 2);
  if (result.name) text(result.name, 540, 470, 800, 62, "#fff8ed", 845);
  text(result.correct + "/" + result.total, 540, 707, 900, 238, "#ffb457", 790);
  text("ACERTOS", 540, 766, 800, 35, "#ffcf91", 790);
  const count = Math.round(100 * result.correct / result.total) + "% de acertos";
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
  sfx("results");
  prepared.clear();
  clearScoreCard();
  $("total").textContent = score + "/" + questions.length;
  $("result-player").textContent = playerName;
  $("result-player").hidden = !playerName;
  $("accuracy").textContent = "Acertos · Nível " + levelNames[level] + " · " + Math.round(100*score/questions.length) + "%";
  $("share-status").textContent = "";
  $("share-copy").hidden = true;
  showScreen("results", "results-title");
  prepareScoreCard({ name: playerName, correct: score, total: questions.length, link: quizLink() });
}

async function shareScore() {
  const link = quizLink();
  const title = "Acerte o Filme pelo Frame · AllanWoodTV";
  const label = score + " de " + questions.length;
  const lead = playerName ? playerName + " fez " : "Fiz ";
  const message = lead + label + " no quiz Acerte o Filme pelo Frame do AllanWoodTV, nível " + levelNames[level] + "!";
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

