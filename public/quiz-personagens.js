import { enterDesktopFullscreen } from "./quiz-fullscreen.js?v=1";
import { sfx, installSounds, stopSfx, animateScore, animateEntry } from "./quiz-sounds.js?v=2";
installSounds();
import shows from "./personagens.js?v=6";

const $ = id => document.getElementById(id);
const screens = ["welcome","question","results"];
let screen, scoreFile, scoreImageUrl, playerName, correctCount, questions, current, selected, revealed;
let loadingRound = false;
const preparedRounds = new Map();

const folder = "assets/quizzes/personagens/";
function showScreen(id, heading) {
  screen = id;
  for (const name of screens) $(name).hidden = name !== id;
  window.scrollTo(0, 0);
  $(heading).focus({ preventScroll: true });
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

const catalog = shows.flatMap(show => show.names.map(entry => {
  const name = entry.split("|")[0];
  return {name, show, label:name+" ("+show.title+")"};
}));

// A primeira opção é a resposta. As outras sete são alternativas.
const rounds = [
  [
    1,
    "cabelo castanho ondulado",
    "Luna Valente",
    "Violetta Castillo",
    "Cléo Sertori",
    "Daisy O'Brian",
    "Bia Urquiza",
    "Rory Gilmore",
    "Tori Vega",
    "Elena Gilbert"
  ],
  [
    2,
    "mão com um anel",
    "Isabel Conklin",
    "Taylor Jewel",
    "Ruby Bell",
    "Sarah Cameron",
    "Elena Gilbert",
    "Lydia Beaufort",
    "Kiara Carrera",
    "Ámbar Smith"
  ],
  [
    3,
    "cabelo claro e cacheado",
    "Bruno",
    "Jeremiah Fisher",
    "Nick Nelson",
    "Léo McCartney",
    "JJ Maybank",
    "Will Benjamin",
    "Ricky Bowen",
    "Charlie Spring"
  ],
  [
    4,
    "tronco e ombros",
    "James Beaufort",
    "Garrett Graham",
    "Conrad Fisher",
    "Rafe Cameron",
    "Jeremiah Fisher",
    "Paxton Hall-Yoshida",
    "Will Benjamin",
    "Stefan Salvatore"
  ],
  [
    5,
    "sorriso",
    "Bia Urquiza",
    "Luna Valente",
    "Violetta Castillo",
    "Tori Vega",
    "Nina Simonetti",
    "Ámbar Smith",
    "Chiara Callegri",
    "Camila Torres"
  ],
  [
    6,
    "olhos",
    "Cassandra Schmitt",
    "Lorelai Gilmore",
    "Katherine Pierce",
    "Clara Oswald",
    "Regina Mills",
    "Mary Margaret",
    "Lydia Beaufort",
    "Elena Gilbert"
  ],
  [
    7,
    "boca com presas",
    "Daisy O'Brian",
    "Elena Gilbert",
    "Luna Valente",
    "Violetta Castillo",
    "Cléo Sertori",
    "Jade West",
    "Rory Gilmore",
    "Bia Urquiza"
  ],
  [
    8,
    "pescoço com colar",
    "Devi Vishwakumar",
    "Eleanor Wong",
    "Fabiola Torres",
    "Kitty Song Covey",
    "Kiara Carrera",
    "Clara Oswald",
    "Tori Vega",
    "Ruby Bell"
  ],
  [
    9,
    "testa",
    "Doutor",
    "Bob Armstrong",
    "Bob Barnard",
    "Luke Danes",
    "David Nolan",
    "Max de la Torre",
    "Stefan Salvatore",
    "Lian"
  ],
  [
    10,
    "olhos",
    "Kitty Song Covey",
    "Devi Vishwakumar",
    "Ruby Bell",
    "Kiara Carrera",
    "Isabel Conklin",
    "Rory Gilmore",
    "Bia Urquiza",
    "Luna Valente"
  ],
  [
    11,
    "cabelo",
    "Lian",
    "Kuea",
    "Yi",
    "Nuer",
    "Pharan",
    "Min Ho",
    "Sand",
    "Thame"
  ],
  [
    12,
    "olhos azuis",
    "Rory Gilmore",
    "Lorelai Gilmore",
    "Isabel Conklin",
    "Cléo Sertori",
    "Nanda Gilbert",
    "Sarah Cameron",
    "Lydia Beaufort",
    "Taylor Jewel"
  ],
  [
    13,
    "cabelo e faixa amarela",
    "Bob Armstrong",
    "Bob Barnard",
    "Luke Danes",
    "Doutor",
    "David Nolan",
    "Dean Forester",
    "Will Benjamin",
    "Jess Mariano"
  ],
  [
    14,
    "cauda de sereia",
    "Cléo Sertori",
    "Nanda Gilbert",
    "Drica Chadwick",
    "Bella Hartley",
    "Luna Valente",
    "Daisy O'Brian",
    "Kiara Carrera",
    "Violetta Castillo"
  ],
  [
    15,
    "boca",
    "Khemjira",
    "Peem",
    "Kuea",
    "Lian",
    "Sand",
    "Mew",
    "Po",
    "Min Ho"
  ],
  [
    16,
    "boca",
    "Kiara Carrera",
    "Sarah Cameron",
    "Devi Vishwakumar",
    "Kitty Song Covey",
    "Isabel Conklin",
    "Tori Vega",
    "Bia Urquiza",
    "Cléo Sertori"
  ],
  [
    17,
    "olhos",
    "Sand",
    "Ray",
    "Mew",
    "Top",
    "Boston",
    "Khemjira",
    "Lian",
    "Min Ho"
  ],
  [
    18,
    "cabelo cacheado",
    "César",
    "Henrique",
    "Fabrício",
    "Joel",
    "Bruno",
    "Charlie Spring",
    "Tao Xu",
    "Paxton Hall-Yoshida"
  ],
  [19,"cabelo castanho ondulado","Allie Hayes","Hannah Wells","Ruby Bell","Elena Gilbert","Isabel Conklin","Taylor Jewel","Rory Gilmore","Kiara Carrera"],
  [20,"olhos claros","Anne Shirley-Cuthbert","Diana Barry","Lydia Beaufort","Sarah Cameron","Cléo Sertori","Nanda Gilbert","Caroline Forbes","Quinn Fabray"],
  [21,"olhos","Damon Salvatore","Stefan Salvatore","Klaus Mikaelson","Garrett Graham","James Beaufort","Conrad Fisher","Rafe Cameron","Jess Mariano"],
  [22,"sorriso","Franky Andrade","Grachi","Eva García","Luna Valente","Bia Urquiza","Kally Ponce","Violetta Castillo","Julie Molina"],
  [23,"boca","Nanno","Kitty Song Covey","Clara Oswald","Tori Vega","Devi Vishwakumar","Grachi","Kally Ponce","Daisy O'Brian"],
  [24,"cabelo","Gastón Perida","Matteo Balsano","Simón Álvarez","León Vargas","Tomás Heredia","Manuel Gutiérrez","Christian Montero","Dante Barkin"],
  [25,"olhos","Garrett Graham","John Logan","Dean Di Laurentis","John Tucker","Damon Salvatore","James Beaufort","Conrad Fisher","Paxton Hall-Yoshida"],
  [26,"olhos","Elena Gilbert","Isabel Conklin","Bonnie Bennett","Caroline Forbes","Rory Gilmore","Kiara Carrera","Grachi","Ruby Bell"],
  [27,"mão","Quinn Fabray","Santana Lopez","Rachel Berry","Mercedes Jones","Ámbar Smith","Caroline Forbes","Lydia Beaufort","Taylor Jewel"],
  [28,"olhos","Grachi","Franky Andrade","Eva García","Julie Molina","Luna Valente","Bia Urquiza","Kally Ponce","Daisy O'Brian"],
  [29,"boca com batom vermelho","Eva García","Violetta Castillo","Ludmila Ferro","Grachi","Franky Andrade","Roberta Pardo","Camila Torres","Kally Ponce"],
  [30,"cabelo loiro","Rafa Smor","Bruno","Billy","Nick Nelson","Will Benjamin","JJ Maybank","Jeremiah Fisher","Léo McCartney"],
  [31,"olhos","Julie Molina","Flynn","Kally Ponce","Grachi","Violetta Castillo","Bia Urquiza","Kiara Carrera","Bonnie Bennett"],
  [32,"olhos","Kally Ponce","Tina Barkin","Gloria Sky","Julie Molina","Grachi","Franky Andrade","Luna Valente","Violetta Castillo"],
  [33,"olhos","Nick Nelson","Charlie Spring","Tao Xu","Isaac Henderson","Jeremiah Fisher","Rafa Smor","JJ Maybank","Bruno"],
  [34,"olhos","Roberta Pardo","Roberta Messi","Lupita Fernández","Alice Albuquerque","Ludmila Ferro","Violetta Castillo","Jade West","Ámbar Smith"],
  [35,"olhos","Po","Thame","Jun","Dylan","Nano","Kuea","Lian","Sand"],
  [36,"sorriso","Violetta Castillo","Luna Valente","Bia Urquiza","Camila Torres","Francesca","Ludmila Ferro","Kally Ponce","Julie Molina"],
  [37,"orelha","Kuea","Lian","Khondiao","Yi","Nuer","Syn","Po","Thame"],
  [38,"olhos","Kurt Hummel","Blaine Anderson","Finn Hudson","Nick Nelson","Charlie Spring","Damon Salvatore","Ricky Bowen","Jess Mariano"],
  [39,"nariz","Rachel Berry","Quinn Fabray","Santana Lopez","Mercedes Jones","Tori Vega","Rory Gilmore","Elena Gilbert","Violetta Castillo"],
  [40,"cabelo preso","Santana Lopez","Quinn Fabray","Rachel Berry","Mercedes Jones","Tori Vega","Jade West","Grachi","Kiara Carrera"]
].map(([id,detail,...names])=>({id,detail,options:names.map(name=>{
  const hits = catalog.filter(c=>c.name===name);
  if(hits.length!==1) throw Error("Confira o personagem "+name);
  return hits[0];
})}));

function choose(c) {
  selected=c;
  $("confirm").disabled=!c;
}

function options(items) {
  const box=$("choices");
  box.replaceChildren();
  for(const c of items) {
    const btn=document.createElement("button");
    btn.className="quiet";
    btn.setAttribute("aria-pressed","false");
    const sub=document.createElement("small");
    sub.textContent="("+c.show.title+")";
    const name=document.createElement("span");
    name.className="character-option-name";name.textContent=c.name;
    btn.append(name,sub);
    btn.onclick=()=>{
      for(const b of box.children) b.setAttribute("aria-pressed",String(b===btn));
      choose(c); sfx("click");
    };
    box.append(btn);
  }
  box.scrollTop=0;
}

const viewer = $("viewer");
const viewport = $("viewport");
const large = $("large-photo");
function setZoom(active) {
  $("zoom").setAttribute("aria-pressed",String(active));
  $("zoom").textContent = active ? "Ajustar à tela" : "Zoom 2×";
  viewport.classList.toggle("magnified",active);
  if (active) {
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth)/2;
    viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight)/2;
  }
}
$("expand").onclick = () => {
  const visible = $(revealed ? "full" : "hint");
  large.src = visible.src;
  large.alt = visible.alt;
  setZoom(false);
  viewer.showModal();
};
$("zoom").onclick = () => setZoom(!viewport.classList.contains("magnified"));
large.onclick = $("zoom").onclick;
$("close-viewer").onclick = () => viewer.close();
viewer.onclick = e => {
  if (e.target === viewer || e.target === viewport) viewer.close();
};
viewer.onclose = () => large.removeAttribute("src");

function updateScore(){
  $("live-score").textContent=correctCount+(correctCount===1?" acerto":" acertos");
}
// Keep the active pair and the next two rounds loaded and decoded. Each
// image node is prepared outside the visible scene; no existing src is swapped.
const imagePath=(round, side)=>folder+side+"-"+round.id+(round.id<=4?".png":".webp");
const coverPath=round=>"assets/series/"+round.options[0].show.id+"/poster.webp";

function loadPhoto(url){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.decoding="async";
    let settled=false;
    const finish=(error)=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      img.onload=img.onerror=null;
      if(error) reject(error); else resolve(img);
    };
    const timer=setTimeout(()=>finish(new Error("Tempo de carregamento excedido")),20000);
    img.onload=async()=>{
      try{if(img.decode)await img.decode()}catch(error){
        if(!img.naturalWidth){finish(error);return;}
      }
      finish(img.naturalWidth?null:new Error("Imagem inválida"));
    };
    img.onerror=()=>finish(new Error("Não foi possível carregar "+url));
    img.src=url;
  });
}

function preloadRound(round){
  if(!preparedRounds.has(round.id)){
    const task=Promise.all([
      loadPhoto(imagePath(round,0)),
      loadPhoto(imagePath(round,1)),
      loadPhoto(coverPath(round)).catch(()=>null)
    ]).then(([hint,full,cover])=>({hint,full,cover}));
    preparedRounds.set(round.id,task);
    // A failure can be retried by clicking the same button again.
    task.catch(()=>{if(preparedRounds.get(round.id)===task)preparedRounds.delete(round.id)});
  }
  return preparedRounds.get(round.id);
}
function warmUpcoming(index){
  for(const round of questions.slice(index+1,index+3))preloadRound(round).catch(()=>{});
}
function prepareGame(){
  preparedRounds.clear();
  questions=shuffle(rounds);
  const order=questions;
  preloadRound(order[0]).then(()=>{if(questions===order)warmUpcoming(0)}).catch(()=>{});
}

function alignExpand(){
  const flip=$("flip"),image=$(revealed?"full":"hint"),control=$("expand");
  if(!flip.clientWidth||!flip.clientHeight||!image.offsetWidth)return;
  control.style.setProperty("--card-edge-x",Math.max(0,(flip.clientWidth-image.offsetWidth)/2)+"px");
  control.style.setProperty("--card-edge-y",Math.max(0,(flip.clientHeight-image.offsetHeight)/2)+"px");
}
if(typeof ResizeObserver==="function"){
  const observer=new ResizeObserver(alignExpand);
  observer.observe($("flip"));
}else window.addEventListener("resize",alignExpand);

function installRound(round, photos){
  const {hint,full,cover}=photos;
  hint.id="hint";
  hint.alt="Pista: "+round.detail;
  full.id="full";
  full.alt="";
  full.setAttribute("aria-hidden","true");
  const poster=cover||document.createElement("img");
  poster.id="cover";
  poster.alt=cover?"Pôster de "+round.options[0].show.title:"";
  poster.hidden=!cover;
  // Reset the turn without animation, then replace both decoded faces together.
  const flip=$("flip");
  flip.classList.remove("turned");
  flip.replaceChildren(hint,full);
  $("cover").replaceWith(poster);
}

async function startRound(index, button){
  if(loadingRound)return;
  const round=questions[index];
  loadingRound=true;
  const previousText=button.textContent;
  const status=button.id==="start"?$("start-load-status"):$("next-load-status");
  button.disabled=true;
  button.setAttribute("aria-busy","true");
  button.textContent=index===0?"Carregando imagens…":"Preparando próxima pergunta…";
  status.hidden=true;
  try{
    const photos=await preloadRound(round);
    current=index;
    revealed=false;
    choose(null);
    $("answer").hidden=true;
    $("play").hidden=false;
    $("round-label").textContent="Pergunta "+(current+1)+" de "+questions.length;
    $("round-progress").max=questions.length;
    $("round-progress").value=current+1;
    updateScore();
    installRound(round,photos);
    options(shuffle(round.options));
    showScreen("question","question-title");
    animateEntry($("question"));
    if(index>0)sfx("transition");
    alignExpand();
    // Drop previous rounds and keep a small, rolling prefetch window.
    const keep=new Set(questions.slice(current,current+3).map(item=>item.id));
    for(const key of preparedRounds.keys())if(!keep.has(key))preparedRounds.delete(key);
    warmUpcoming(current);
  }catch{
    status.textContent="Não foi possível carregar as imagens. Tente novamente.";
    status.hidden=false;
  }finally{
    button.disabled=false;
    button.removeAttribute("aria-busy");
    button.textContent=previousText;
    loadingRound=false;
  }
}

async function reveal(guess){
  if(revealed || loadingRound || screen!=="question") return;
  revealed=true;
  const right=questions[current].options[0];
  const success=guess===right;
  if(success) correctCount++;
  const animated=!document.hidden&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("confirm").disabled=true;$("skip").disabled=true;
  $("question").inert=true;
  try{
    sfx("confirm");
    if(animated)await new Promise(r=>setTimeout(r,165));
    $("flip").classList.add("turned");
    if(animated){
      await new Promise(r=>setTimeout(r,175));
      sfx("flip");
      await new Promise(r=>setTimeout(r,200));
    }
    $("hint").setAttribute("aria-hidden","true");
    $("full").removeAttribute("aria-hidden");
    $("full").alt=right.label;
    updateScore();
    $("play").hidden=true;
    $("verdict").dataset.correct=success;
    $("verdict").textContent=success?"✓ Você acertou!":guess?"Você errou!":"Você passou";
    $("reveal-title").textContent=right.name;
    $("series").textContent=right.show.title;
    $("picked").textContent=guess?"Sua escolha: "+guess.label:"Você deixou esta pergunta em branco.";
    $("next-round").textContent=current+1===questions.length?"Ver resultado →":"Próxima pergunta →";
    $("answer").hidden=false;
    sfx(success?"correct":"wrong");
    alignExpand();
    if(animated)await new Promise(r=>setTimeout(r,330));
  }finally{
    $("question").inert=false;$("skip").disabled=false;
    window.scrollTo(0,0);
    $("reveal-title").focus({preventScroll:true});
  }
}
$("confirm").onclick=()=>{if(selected) reveal(selected)};
$("skip").onclick=()=>reveal(null);
$("next-round").onclick=()=>{
  if(loadingRound||!revealed)return;
  if(current+1<questions.length){startRound(current+1,$("next-round"));}
  else showResults();
};
$("start-form").onsubmit=e=>{
  e.preventDefault();
  playerName=$("player-name").value.replace(/[\p{Cc}\p{Bidi_Control}]/gu,"").replace(/\s+/g," ").trim();
  if(loadingRound)return;
  correctCount=0;
  sfx("start");
  enterDesktopFullscreen();
  startRound(0,$("start"));
};
$("round-count").textContent=rounds.length+" perguntas · 8 alternativas";
$("restart").onclick=()=>{stopSfx();clearScoreCard();prepareGame();showScreen("welcome","welcome-title")};
prepareGame();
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
  text("ACERTE O PERSONAGEM", 540, 286, 900, 70, "#fff8ed", 890);
  text("PELA PARTE DO CORPO", 540, 342, 800, 31, "#a5ea9c", 850);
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
        scoreFile = new File([blob], "placar-allanwoodtv.png", { type: "image/png" });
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
  clearScoreCard();
  $("total").textContent = correctCount + "/" + questions.length;
  $("result-player").textContent = playerName;
  $("result-player").hidden = !playerName;
  $("accuracy").textContent = "Acertos";
  $("share-status").textContent = "";
  $("share-copy").hidden = true;
  showScreen("results", "results-title");
  animateEntry($("results"));
  animateScore($("total"),correctCount,n=>n+"/"+questions.length,correctCount===questions.length);
  prepareScoreCard({ name: playerName, correct: correctCount, total: questions.length, link: quizLink() });
}

async function shareScore() {
  const link = quizLink();
  const title = "Acerte o Personagem pela Parte do Corpo · AllanWoodTV";
  const label = correctCount + " de " + questions.length;
  const lead = playerName ? playerName + " fez " : "Fiz ";
  const message = lead + label + " no quiz Acerte o Personagem pela Parte do Corpo do AllanWoodTV!";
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

$("fullscreen").hidden = !document.fullscreenEnabled;
$("fullscreen").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    $("fullscreen").hidden = true;
  }
});
document.addEventListener("fullscreenchange", () => {
  const label = document.fullscreenElement ? "Sair da tela cheia" : "Tela cheia";
  $("fullscreen").querySelector("span").textContent = label;
  $("fullscreen").setAttribute("aria-label", label);
});

