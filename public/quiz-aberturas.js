const SCORING = [
  { seconds: 5, points: 100 },
  { seconds: 10, points: 75 },
  { seconds: 20, points: 50 },
  { seconds: 30, points: 25 },
];
const MEDIA = new URL("assets/quizzes/aberturas-series/", document.baseURI);
const $ = (id) => document.getElementById(id);
const screens = ["welcome", "question", "reveal", "results"];
const lookup = new Map();
const number = new Intl.NumberFormat("pt-BR");
const video = $("opening");
const posters = $("posters");

let registeredQuestions = [];
let questions = [];
let roundIndex = 0;
let score = 0;
let correctCount = 0;
let playerName = "";
let scoreFile = null;
let scoreImageUrl = "";
let screen = "welcome";
let choice = null;
let longest = null;
let lastClip = null;
let audioContext = null;
let sound = null;
let soundRequest = 0;
let bufferPromise = null;

function configuredOptions(question) {
  const options = SCORING.filter(({ seconds }) => seconds <= question.audioSeconds);
  return options.length ? options : [{ seconds: question.audioSeconds, points: SCORING[0].points }];
}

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

async function read(url, format) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Falha ao carregar os dados do quiz.");
  return format === "json" ? response.json() : response.text();
}

async function loadQuiz() {
  $("retry").hidden = true;
  $("load-message").textContent = "Carregando as rodadas…";
  $("start").disabled = true;
  try {
    const [data, seriesCatalogue] = await Promise.all([
      read(new URL("perguntas.json?v=7", MEDIA), "json"),
      read("catalogo-series.json?v=1", "json"),
    ]);
    if (!Array.isArray(data) || !Array.isArray(seriesCatalogue)) throw new Error("Dados do catálogo indisponíveis.");
    lookup.clear();
    for (const {id,title,image} of seriesCatalogue) lookup.set(id,{id,title,poster:image});
    const validChoices = ({ answerId, alternatives }) => Array.isArray(alternatives)
      && alternatives.length === 7 && new Set([answerId, ...alternatives]).size === 8
      && [answerId, ...alternatives].every((id) => lookup.has(id));
    const validFile = (value, suffix) => typeof value === "string" && /^[a-z0-9-]+\.[a-z0-9]+$/i.test(value) && value.endsWith(suffix);
    if (!data.length || new Set(data.map((q) => q.answerId)).size !== data.length || data.some((q) =>
      !validChoices(q) || !validFile(q.audio, ".mp3") || !validFile(q.video, ".mp4")
      || !Number.isFinite(q.audioSeconds) || q.audioSeconds <= 0)) {
      throw new Error("Há rodadas com arquivos ou séries inválidos.");
    }
    registeredQuestions = data;
    $("round-count").textContent = `${data.length} rodadas · 8 alternativas`;
    $("load-message").textContent = "";
    $("start").disabled = false;
  } catch {
    $("load-message").textContent = "Não foi possível carregar o quiz.";
    $("retry").hidden = false;
  }
}

function renderRules() {
  for (const { seconds, points } of SCORING) {
    const item = document.createElement("div");
    const duration = document.createElement("dt");
    const value = document.createElement("dd");
    duration.textContent = `${seconds} s`;
    value.textContent = `${points} pts`;
    item.append(duration, value);
    $("score-key").append(item);
  }
}

function startGame() {
  if (!registeredQuestions.length) return;
  clearScoreCard();
  questions = shuffle(registeredQuestions);
  roundIndex = 0;
  score = 0;
  correctCount = 0;
  startRound();
}

function stopClip() {
  soundRequest += 1;
  if (sound) {
    const previous = sound;
    sound = null;
    previous.stop();
  }
}

function stopOpening() {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

function startRound() {
  stopClip();
  stopOpening();
  choice = longest = lastClip = bufferPromise = null;
  const question = questions[roundIndex];
  $("round-label").textContent = `Pergunta ${roundIndex + 1} de ${questions.length}`;
  $("live-score").textContent = `${number.format(score)} pts`;
  $("round-progress").max = questions.length;
  $("round-progress").value = roundIndex + 1;
  $("audio-progress").value = 0;
  $("audio-progress").max = 1;
  $("audio-status").textContent = "Escolha um tempo para ouvir.";
  $("repeat").disabled = true;
  $("point-status").textContent = "Ouça um trecho para liberar a resposta.";
  $("durations").replaceChildren(...configuredOptions(question).map(durationButton));
  const choices = shuffle([question.answerId, ...question.alternatives]);
  posters.replaceChildren(...choices.map((id) => makeCard(lookup.get(id))));
  updateChoice();
  showScreen("question", "question-title");
}

function durationButton(option) {
  const button = document.createElement("button");
  const length = document.createElement("strong");
  const prize = document.createElement("small");
  button.type = "button";
  button.className = "quiet duration";
  button.dataset.seconds = option.seconds;
  button.setAttribute("aria-pressed", "false");
  length.textContent = option.seconds < 5 ? "Trecho todo" : `▶ ${option.seconds} s`;
  prize.textContent = `${option.points} pts`;
  button.append(length, prize);
  button.addEventListener("click", () => playClip(option));
  return button;
}

function getBuffer(question) {
  if (!bufferPromise) {
    const audioUrl = new URL(question.audio, MEDIA);
    audioUrl.searchParams.set("v", "4");
    bufferPromise = fetch(audioUrl).then((response) => {
      if (!response.ok) throw new Error("Trecho indisponível");
      return response.arrayBuffer();
    }).then((data) => audioContext.decodeAudioData(data));
  }
  return bufferPromise;
}

async function playClip(option) {
  stopClip();
  const serial = soundRequest;
  const question = questions[roundIndex];
  $("audio-status").textContent = "Preparando o trecho…";
  $("audio-progress").value = 0;
  try {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!audioContext) audioContext = new Context();
    await audioContext.resume();
    if (serial !== soundRequest || screen !== "question") return;
    const buffer = await getBuffer(question);
    if (serial !== soundRequest || screen !== "question") return;

    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);
    const start = audioContext.currentTime;
    const length = Math.min(buffer.duration, option.seconds);
    source.start(start, 0, length);
    sound = source;
    lastClip = option;
    if (!longest || option.seconds > longest.seconds) longest = option;
    $("repeat").disabled = false;
    $("point-status").textContent = `Esta resposta vale ${longest.points} pontos.`;
    $("audio-status").textContent = option.seconds >= 5 ? `Tocando ${option.seconds} s…` : "Tocando o trecho completo…";
    for (const button of $("durations").children) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.seconds) === option.seconds));
    }
    updateChoice();

    const tick = () => {
      if (sound !== source) return;
      $("audio-progress").value = Math.min(1, (audioContext.currentTime - start) / length);
      requestAnimationFrame(tick);
    };
    source.onended = () => {
      source.disconnect();
      if (sound !== source) return;
      sound = null;
      $("audio-progress").value = 1;
      $("audio-status").textContent = "Trecho concluído.";
    };
    tick();
  } catch {
    if (serial !== soundRequest || screen !== "question") return;
    bufferPromise = null;
    $("audio-status").textContent = "Não deu para tocar o áudio. Escolha o trecho novamente.";
  }
}

function makeCard(show) {
  const button = document.createElement("button");
  const poster = document.createElement("span");
  const image = document.createElement("img");
  const fallback = document.createElement("span");
  const label = document.createElement("span");
  button.type = "button";
  button.className = "card";
  button.dataset.id = show.id;
  button.setAttribute("aria-pressed", String(choice?.id === show.id));
  poster.className = "poster";
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => {
    if (show.poster && !image.dataset.external) {
      image.dataset.external = "true";
      image.src = show.poster;
    } else {
      image.hidden = true;
    }
  });
  image.src = `assets/series/${encodeURIComponent(show.id)}/poster.webp`;
  fallback.textContent = label.textContent = show.title;
  fallback.setAttribute("aria-hidden", "true");
  label.className = "card-name";
  poster.append(image, fallback);
  button.append(poster, label);
  button.addEventListener("click", () => {
    choice = show;
    updateChoice();
  });
  return button;
}

function updateChoice() {
  for (const button of posters.children) button.setAttribute("aria-pressed", String(button.dataset.id === choice?.id));
  $("selection").textContent = choice ? `Sua escolha: ${choice.title}` : "Nenhuma série selecionada.";
  $("confirm").disabled = !choice || !longest;
}

// Alterna a apresentação sem reiniciar a abertura nem recalcular o placar.
function setDisplayMode(background) {
  $("reveal").classList.toggle("cinema", background);
  $("display-mode").textContent = background ? "Vídeo em janela" : "Vídeo ao fundo";
}

// A escolha inicial vale para toda a partida, mesmo ao girar o aparelho.
const displayMode = new URL(location.href).searchParams.get("exibicao");
const phone = navigator.userAgentData?.mobile === true ||
  /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent) ||
  matchMedia("(max-width: 760px), (pointer: coarse) and (max-height: 540px)").matches;
setDisplayMode(displayMode === "fundo" || (displayMode !== "janela" && !phone));
$("display-mode").addEventListener("click", () => {
  const background = !$("reveal").classList.contains("cinema");
  setDisplayMode(background);
  const url = new URL(location.href);
  url.searchParams.set("exibicao", background ? "fundo" : "janela");
  history.replaceState(history.state, "", url.href);
});

function reveal() {
  if (screen !== "question" || !choice || !longest) return;
  stopClip();
  const current = questions[roundIndex];
  const answer = lookup.get(current.answerId);
  const isCorrect = choice.id === answer.id;
  const points = isCorrect ? longest.points : 0;
  score += points;
  correctCount += Number(isCorrect);
  $("verdict").textContent = isCorrect ? "Você acertou!" : "Você errou!";
  $("verdict").dataset.correct = String(isCorrect);
  $("reveal-title").textContent = answer.title;
  $("answer-detail").textContent = isCorrect
    ? `Maior trecho ouvido: ${longest.seconds < 5 ? "trecho completo" : longest.seconds + " s"}.`
    : `Sua escolha: ${choice.title}.`;
  $("earned").textContent = `+${points} pts`;
  $("next-round").textContent = roundIndex === questions.length - 1 ? "Ver pontuação →" : "Próxima pergunta →";
  $("video-status").hidden = true;
  video.src = new URL(current.video, MEDIA).href;
  showScreen("reveal", "reveal-title");
  video.play().catch(() => {
    if (screen === "reveal" && questions[roundIndex] === current) {
      $("video-status").textContent = "Toque no vídeo para assistir à abertura.";
      $("video-status").hidden = false;
    }
  });
}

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
  text("ABERTURAS DE SÉRIES", 540, 286, 900, 70, "#fff8ed", 890);
  text("VISTAS NA LIVE", 540, 342, 800, 31, "#a5ea9c", 850);
  ctx.fillStyle = "#f0ffe71b";
  ctx.fillRect(110, 381, 860, 2);
  if (result.name) text(result.name, 540, 470, 800, 62, "#fff8ed", 845);
  text(number.format(result.score), 540, 707, 900, 238, "#ffb457", 790);
  text("PONTOS", 540, 766, 800, 35, "#ffcf91", 790);
  const count = result.correct + " de " + result.total + " acertos";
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
  const points = document.createElement("span");
  points.textContent = " pts";
  $("total").replaceChildren(number.format(score), points);
  $("result-player").textContent = playerName;
  $("result-player").hidden = !playerName;
  $("accuracy").textContent = correctCount + " de " + questions.length + " aberturas acertadas";
  $("share-status").textContent = "";
  $("share-copy").hidden = true;
  showScreen("results", "results-title");
  prepareScoreCard({ name: playerName, score, correct: correctCount, total: questions.length, link: quizLink() });
}

async function shareScore() {
  const link = quizLink();
  const title = "Aberturas de Séries · AllanWoodTV";
  const label = number.format(score) + " pontos e " + correctCount + " de " + questions.length + " acertos";
  const lead = playerName ? playerName + " fez " : "Fiz ";
  const message = lead + label + " no quiz Aberturas de Séries do AllanWoodTV!";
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

$("retry").addEventListener("click", loadQuiz);
$("start-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("start").disabled) return;
  playerName = $("player-name").value.replace(/[\p{Cc}\p{Bidi_Control}]/gu, "").replace(/\s+/g, " ").trim();
  startGame();
});
$("repeat").addEventListener("click", () => { if (lastClip) playClip(lastClip); });
$("confirm").addEventListener("click", reveal);
video.addEventListener("playing", () => { $("video-status").hidden = true; });
video.addEventListener("error", () => {
  if (screen !== "reveal" || !video.getAttribute("src")) return;
  $("video-status").textContent = "O vídeo não carregou. Você ainda pode seguir no quiz.";
  $("video-status").hidden = false;
});
$("next-round").addEventListener("click", () => {
  stopOpening();
  roundIndex += 1;
  if (roundIndex < questions.length) startRound();
  else showResults();
});
$("restart").addEventListener("click", startGame);
$("share").addEventListener("click", shareScore);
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

renderRules();
loadQuiz();

