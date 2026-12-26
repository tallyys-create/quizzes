import { enterDesktopFullscreen } from "./quiz-fullscreen.js?v=1";
import { sfx, installSounds, stopSfx, animateScore, animateEntry } from "./quiz-sounds.js?v=2";
installSounds();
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
const preparedRounds = new Map();
// Reuse successfully fetched local covers throughout this page session.
const posterCache = new Map();
const POSTER_GRACE_MS = 4500;
const POSTER_REQUEST_MS = 15000;
let transitioning = false;
let currentVideoUrl = "";
const connection = navigator.connection;
const saveData = connection?.saveData === true || /2g/.test(connection?.effectiveType || "");
const durationLabel = (seconds) => number.format(Math.round(seconds * 10) / 10) + " s";

function mediaUrl(file) {
  return new URL(file, MEDIA).href;
}

function configuredOptions(question) {
  const options = SCORING.filter(({ seconds }) => seconds <= question.audioSeconds);
  if (!options.length) return [{ seconds: question.audioSeconds, points: SCORING[0].points, full: true }];
  if (question.fullClip && options.length < SCORING.length && question.audioSeconds > options.at(-1).seconds) {
    return [...options, { seconds: question.audioSeconds, points: SCORING[options.length].points, full: true }];
  }
  return options;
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
      read(new URL("perguntas.json?v=10", MEDIA), "json"),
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
    questions = shuffle(registeredQuestions);
    prepareRound(questions[0]);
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

function unlockAudio() {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!audioContext && Context) audioContext = new Context();
  audioContext?.resume().catch(() => {});
}

function startGame() {
  if (!registeredQuestions.length || transitioning) return;
  try { unlockAudio(); } catch {}
  sfx("start");
  enterDesktopFullscreen();
  clearScoreCard();
  if (screen !== "welcome") {
    for (const entry of preparedRounds.values()) entry.controller.abort();
    preparedRounds.clear();
    questions = shuffle(registeredQuestions);
  }
  roundIndex = 0;
  score = 0;
  correctCount = 0;
  startRound($(screen === "welcome" ? "start" : "restart"));
}

function stopClip() {
  soundRequest += 1;
  if (sound) {
    const previous = sound;
    sound = null;
    previous.stop();
  }
}

function clearOpening() {
  video.pause();
  video.removeAttribute("src");
  video.removeAttribute("poster");
  currentVideoUrl = "";
  video.load();
}

function primeAudio(entry) {
  if (!entry.bytes) {
    const url = new URL(entry.question.audio, MEDIA);
    // Existing media remain unchanged; corrected files have new, versioned names.
    url.searchParams.set("v", "4");
    entry.bytes = fetch(url.href, { cache: "force-cache", signal: entry.controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Trecho indisponível");
        return response.arrayBuffer();
      });
    const pending = entry.bytes;
    pending.catch(() => { if (entry.bytes === pending) entry.bytes = null; });
  }
  return entry.bytes;
}

function prepareRound(question) {
  if (!question) return null;
  if (preparedRounds.has(question)) return preparedRounds.get(question);
  const entry = { question, bytes: null, buffer: null, controller: new AbortController() };
  preparedRounds.set(question, entry);
  primeAudio(entry);
  const choices = shuffle([question.answerId, ...question.alternatives]);
  const cards = choices.map((id) => makeCard(lookup.get(id), entry.controller.signal));
  entry.cardStates = cards;
  entry.cards = cards.map(({ button }) => button);
  entry.ready = Promise.all(cards.map(({ ready }) => ready));
  return entry;
}

function getBuffer(question) {
  const entry = prepareRound(question);
  if (!entry.buffer) {
    entry.buffer = primeAudio(entry).then((data) => audioContext.decodeAudioData(data));
    entry.buffer.catch(() => { entry.buffer = null; entry.bytes = null; });
  }
  return entry.buffer;
}

function warmVideo(question) {
  const url = mediaUrl(question.video);
  if (currentVideoUrl === url) return;
  clearOpening();
  currentVideoUrl = url;
  video.preload = saveData ? "metadata" : "auto";
  video.src = url;
  video.load();
}

async function startRound(trigger) {
  if (transitioning) return;
  transitioning = true;
  const origin = screen;
  const label = trigger.textContent;
  trigger.disabled = true;
  trigger.textContent = "Preparando rodada…";
  if (origin === "reveal") clearOpening();
  stopClip();

  const question = questions[roundIndex];
  const entry = prepareRound(question);
  try {
    await entry.ready;
    // Give covers a short head start without cancelling slow requests.
    choice = longest = lastClip = null;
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
    posters.replaceChildren(...entry.cards);
    updateChoice();
    showScreen("question", "question-title");
    animateEntry($("question"));
    if(origin==="reveal")sfx("transition");
    updatePosterStatus();
    // Never load the whole catalogue. Keep only the current and following round.
    for (const [old, item] of preparedRounds) {
      if (old !== question && old !== questions[roundIndex + 1]) {
        item.controller.abort();
        preparedRounds.delete(old);
      }
    }
    // Small cover/audio downloads get priority over the larger video request.
    if (audioContext) getBuffer(question).catch(() => {});
    if (!saveData) prepareRound(questions[roundIndex + 1]);
    warmVideo(question);
  } finally {
    transitioning = false;
    trigger.disabled = false;
    trigger.textContent = label;
  }
}

function durationButton(option) {
  const button = document.createElement("button");
  const length = document.createElement("strong");
  const prize = document.createElement("small");
  button.type = "button";
  button.className = "quiet duration";
  button.dataset.seconds = option.seconds;
  button.setAttribute("aria-pressed", "false");
  length.textContent = option.full ? `▶ ${durationLabel(option.seconds)}` : `▶ ${option.seconds} s`;
  if (option.full) button.title = "Ouvir a abertura inteira";
  prize.textContent = `${option.points} pts`;
  button.append(length, prize);
  button.addEventListener("click", () => playClip(option));
  return button;
}

async function playClip(option) {
  if (transitioning || screen !== "question") return;
  stopSfx();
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
    $("audio-status").textContent = option.full ? "Tocando o trecho completo…" : `Tocando ${durationLabel(option.seconds)}…`;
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
    const entry = preparedRounds.get(question);
    if (entry) { entry.buffer = null; entry.bytes = null; }
    $("audio-status").textContent = "Não deu para tocar o áudio. Escolha o trecho novamente.";
  }
}

function localPoster(show, refresh = false) {
  const cached = posterCache.get(show.id);
  if (cached) return cached.promise;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), POSTER_REQUEST_MS);
  const entry = { url: "", promise: null };
  const path = `assets/series/${encodeURIComponent(show.id)}/poster.webp`;
  entry.promise = fetch(path, {
    cache: refresh ? "reload" : "default",
    priority: "high",
    signal: controller.signal,
  }).then(async (response) => {
    if (!response.ok) throw new Error("Capa indisponível");
    const blob = await response.blob();
    if (!blob.size || !blob.type.startsWith("image/")) throw new Error("Capa inválida");
    entry.url = URL.createObjectURL(blob);
    return entry.url;
  }).finally(() => clearTimeout(timeout));
  posterCache.set(show.id, entry);
  entry.promise.catch(() => {
    if (posterCache.get(show.id) === entry) posterCache.delete(show.id);
  });
  return entry.promise;
}

function discardPoster(show, url) {
  const cached = posterCache.get(show.id);
  if (cached?.url === url) {
    posterCache.delete(show.id);
    URL.revokeObjectURL(url);
  }
}

async function decodePoster(image, url) {
  let timeout;
  image.src = url;
  try {
    await Promise.race([
      image.decode(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Capa demorou para carregar")), POSTER_REQUEST_MS);
      }),
    ]);
    if (!image.naturalWidth) throw new Error("Capa sem imagem");
  } catch (error) {
    if (!image.naturalWidth) throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function makeCard(show, signal) {
  const button = document.createElement("button");
  const poster = document.createElement("span");
  const image = document.createElement("img");
  const fallback = document.createElement("span");
  const label = document.createElement("span");
  button.type = "button";
  button.className = "card";
  button.dataset.id = show.id;
  button.dataset.posterState = "loading";
  button.setAttribute("aria-pressed", String(choice?.id === show.id));
  poster.className = "poster";
  image.alt = "";
  image.loading = "eager";
  image.decoding = "async";
  image.hidden = true;

  // The grace timer releases only the round transition, not the image request.
  // A slow image still appears in place as soon as its download/decode completes.
  let releaseReady;
  const ready = new Promise((resolve) => { releaseReady = resolve; });
  const gate = setTimeout(releaseReady, POSTER_GRACE_MS);
  const release = () => { clearTimeout(gate); releaseReady(); };
  let loading = false;
  function setState(state) {
    button.dataset.posterState = state;
    image.hidden = state !== "ready";
    if (state !== "loading") release();
    if (posters.contains(button)) updatePosterStatus();
  }

  async function load(refresh = false) {
    if (loading || signal.aborted || button.dataset.posterState === "ready") return;
    loading = true;
    setState("loading");
    try {
      // Try the local asset twice before resorting to the catalogue's remote URL.
      for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
        let url = "";
        try {
          url = await localPoster(show, refresh || attempt > 0);
          if (signal.aborted) return;
          await decodePoster(image, url);
          if (!signal.aborted) setState("ready");
          return;
        } catch {
          if (url) discardPoster(show, url);
          if (attempt === 0 && !signal.aborted) {
            await new Promise((resolve) => setTimeout(resolve, 700));
          }
        }
      }
      if (show.poster && !signal.aborted) {
        try {
          await decodePoster(image, show.poster);
          if (!signal.aborted) setState("ready");
          return;
        } catch {}
      }
      if (!signal.aborted) {
        image.removeAttribute("src");
        setState("failed");
      }
    } finally {
      loading = false;
    }
  }

  fallback.textContent = label.textContent = show.title;
  fallback.setAttribute("aria-hidden", "true");
  label.className = "card-name";
  poster.append(image, fallback);
  button.append(poster, label);
  button.addEventListener("click", () => {
    choice = show;
    if (!sound) sfx("click");
    updateChoice();
  });
  load();
  signal.addEventListener("abort", release, { once: true });
  return { button, ready, retry: () => load(true) };
}

function updatePosterStatus() {
  if (screen !== "question") return;
  const cards = Array.from(posters.children);
  const pending = cards.filter((card) => card.dataset.posterState === "loading").length;
  const failed = cards.filter((card) => card.dataset.posterState === "failed").length;
  $("poster-status").hidden = pending + failed === 0;
  $("poster-status-message").textContent = pending
    ? `Carregando ${pending} de ${cards.length} capas…`
    : `${failed} ${failed === 1 ? "capa não carregou" : "capas não carregaram"}.`;
  $("poster-retry").hidden = failed === 0;
}

function retryMissingPosters() {
  if (screen !== "question") return;
  const entry = preparedRounds.get(questions[roundIndex]);
  for (const card of entry?.cardStates || []) {
    if (card.button.dataset.posterState === "failed") card.retry();
  }
}

function updateChoice() {
  for (const button of posters.children) button.setAttribute("aria-pressed", String(button.dataset.id === choice?.id));
  $("selection").textContent = choice ? `Sua escolha: ${choice.title}` : "Nenhuma série selecionada.";
  $("confirm").disabled = transitioning || !choice || !longest;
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

const stinger = $("opening-stinger");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function stingerFace(id, show) {
  const card = Array.from(posters.children).find((item) => item.dataset.id === show.id);
  const cover = card?.querySelector("img");
  const image = $(`stinger-${id}-img`);
  const fallback = $(`stinger-${id}-fallback`);
  // Reference the decoded image already in this round; never fetch another cover.
  if (cover && !cover.hidden && cover.complete && cover.naturalWidth > 0) {
    image.src = cover.currentSrc || cover.src;
    image.hidden = false;
    fallback.hidden = true;
  } else {
    image.removeAttribute("src");
    image.hidden = true;
    fallback.textContent = show.title;
    fallback.hidden = false;
  }
  return card?.querySelector(".poster");
}

function resetStinger() {
  stinger.hidden = true;
  stinger.classList.remove("active", "flipped", "resolved", "leaving");
  $("stinger-chosen-img").removeAttribute("src");
  $("stinger-answer-img").removeAttribute("src");
}

async function animateAnswer(chosen, answer, isCorrect, points) {
  resetStinger();
  const source = stingerFace("chosen", chosen);
  stingerFace("answer", answer);
  stinger.dataset.correct = String(isCorrect);
  $("stinger-status").textContent = "Resposta confirmada";
  $("stinger-title").textContent = chosen.title;
  $("stinger-points").hidden = true;
  $("stinger-mark").hidden = true;
  const sourceBox = source?.getBoundingClientRect();
  stinger.hidden = false;
  const target = $("stinger-card");
  const targetBox = target.getBoundingClientRect();
  // A FLIP-style transform moves the chosen cover from its actual grid position.
  const canMorph = sourceBox && sourceBox.width > 0 && sourceBox.height > 0 &&
    sourceBox.bottom > 0 && sourceBox.top < window.innerHeight && targetBox.width > 0;
  target.style.setProperty("--from-x", canMorph
    ? `${sourceBox.left + sourceBox.width/2 - targetBox.left - targetBox.width/2}px` : "0px");
  target.style.setProperty("--from-y", canMorph
    ? `${sourceBox.top + sourceBox.height/2 - targetBox.top - targetBox.height/2}px` : "16px");
  target.style.setProperty("--from-scale", canMorph
    ? String(Math.min(sourceBox.width/targetBox.width, sourceBox.height/targetBox.height)) : ".85");
  stinger.classList.add("active");
  sfx("transition");
  await wait(410);
  stinger.classList.add("flipped");
  sfx("flip");
  await wait(195);
  $("stinger-status").textContent = isCorrect ? "Você acertou!" : "Você errou!";
  $("stinger-title").textContent = answer.title;
  $("stinger-points").textContent = `+${points} pts`;
  $("stinger-points").hidden = false;
  $("stinger-mark").textContent = isCorrect ? "✓" : "×";
  $("stinger-mark").hidden = false;
  stinger.classList.add("resolved");
  sfx(isCorrect?"correct":"wrong");
  await wait(860);
}

async function reveal() {
  if (transitioning || screen !== "question" || !choice || !longest) return;
  transitioning = true; // Locks the selected answer and prevents a double score.
  $("confirm").disabled = true;
  stopClip();
  const current = questions[roundIndex];
  const chosen = choice;
  const heard = longest;
  const answer = lookup.get(current.answerId);
  const isCorrect = chosen.id === answer.id;
  const points = isCorrect ? heard.points : 0;
  sfx("confirm");
  let animated = !reducedMotion.matches && !document.hidden;

  try {
    if (animated) {
      // Non-interactive while the short overlay is running; keyboard focus is
      // restored on the real reveal screen.
      $("question").inert = true;
      try {
        await wait(160);
        await animateAnswer(chosen, answer, isCorrect, points);
      } catch {
        animated = false;
        resetStinger();
      }
    }
    if(!animated){sfx(isCorrect?"correct":"wrong");if(!document.hidden)await wait(850)}
    score += points;
    correctCount += Number(isCorrect);
    $("verdict").textContent = isCorrect ? "Você acertou!" : "Você errou!";
    $("verdict").dataset.correct = String(isCorrect);
    $("reveal-title").textContent = answer.title;
    $("answer-detail").textContent = isCorrect
      ? `Maior trecho ouvido: ${heard.full ? "trecho completo (" + durationLabel(heard.seconds) + ")" : durationLabel(heard.seconds)}.`
      : `Sua escolha: ${chosen.title}.`;
    $("earned").textContent = `+${points} pts`;
    $("next-round").textContent = roundIndex === questions.length - 1 ? "Ver pontuação →" : "Próxima pergunta →";
    warmVideo(current);
    if (video.error) video.load();
    $("video-status").hidden = video.readyState >= 3;
    $("video-status").textContent = "Carregando a abertura…";
    $("reveal").classList.toggle("reveal-arriving", animated);
    showScreen("reveal", "reveal-title");

    // Start from the opening's actual first frame, not during the suspense.
    // On devices that reject delayed autoplay the existing tap-to-play fallback
    // leaves the video at its beginning with all controls available.
    if (animated) stinger.classList.add("leaving");
    if (animated) await wait(300);
    stopSfx();
    video.play().catch(() => {
      if (screen === "reveal" && questions[roundIndex] === current) {
        $("video-status").textContent = "Toque no vídeo para assistir à abertura.";
        $("video-status").hidden = false;
      }
    });
  } finally {
    resetStinger();
    $("question").inert = false;
    transitioning = false;
    // The next reveal re-adds this class, so animation always restarts.
    setTimeout(() => $("reveal").classList.remove("reveal-arriving"), 260);
  }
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
  animateEntry($("results"));
  $("total").dataset.scoreUnit="pts";
  animateScore($("total"),score,n=>number.format(n)+" pts",score===questions.length*SCORING[0].points);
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
$("poster-retry").addEventListener("click", retryMissingPosters);
window.addEventListener("online", retryMissingPosters);
$("confirm").addEventListener("click", reveal);
video.addEventListener("playing", () => { $("video-status").hidden = true; });
video.addEventListener("waiting", () => {
  if (screen !== "reveal" || video.paused) return;
  $("video-status").textContent = "Carregando a abertura…";
  $("video-status").hidden = false;
});
video.addEventListener("error", () => {
  if (screen !== "reveal" || !video.getAttribute("src")) return;
  $("video-status").textContent = "O vídeo não carregou. Você ainda pode seguir no quiz.";
  $("video-status").hidden = false;
});
$("next-round").addEventListener("click", () => {
  if (transitioning || screen !== "reveal") return;
  roundIndex += 1;
  if (roundIndex < questions.length) startRound($("next-round"));
  else {
    clearOpening();
    for (const entry of preparedRounds.values()) entry.controller.abort();
    preparedRounds.clear();
    showResults();
  }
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

