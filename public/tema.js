// Preferência visual independente dos dados das tiers e dos quizzes.
(() => {
  const key = "allanwoodtv.quizzes.tema";
  const root = document.documentElement;
  const url = new URL(location.href);
  const direct = url.searchParams.get("tema");
  const meta = document.querySelector('meta[name="theme-color"]');
  const original = meta?.content;
  let current = "original";
  let control;
  const trophy = '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v5c0 9-12 9-12 0zm0 2H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-5 1h10"/><path d="m12 5 1 2 2 .5-1.6 1.4.3 2-1.7-1-1.7 1 .3-2L9 7.5l2-.5Z" fill="currentColor" stroke="none"/></svg>';

  function paint(value) {
    current = value === "premiacao" ? value : "original";
    const gold = current === "premiacao";
    root.dataset.awTheme = current;
    if (meta) meta.content = gold ? "#100e11" : original;
    if (!control) return;
    control.querySelector("span").textContent = gold ? "Original" : "Premiação";
    control.title = gold ? "Voltar ao tema original" : "Usar tema Melhores do Ano";
    control.setAttribute("aria-label", control.title);
    control.setAttribute("aria-pressed",String(gold));
  }
  function save(value) {
    paint(value);
    try { localStorage.setItem(key,current); } catch {}
  }
  if (["premiacao","original"].includes(direct)) save(direct);
  else {
    try { paint(localStorage.getItem(key)); } catch { paint("original"); }
  }
  window.addEventListener("storage",e => { if(e.key === key) paint(e.newValue); });
  window.addEventListener("pageshow",e => {
    if(e.persisted) try { paint(localStorage.getItem(key)); } catch {}
  });
  document.addEventListener("DOMContentLoaded",() => {
    const home = document.querySelector(".page > .top");
    const tier = document.querySelector(".portal-return");
    const quiz = document.querySelector(".site-bar");
    const host = home || tier || quiz;
    control = document.createElement("button");
    control.type = "button";
    control.className = "aw-theme";
    control.innerHTML = trophy + "<span></span>";
    control.addEventListener("click",() => {
      save(current === "premiacao" ? "original" : "premiacao");
      const link = new URL(location.href);
      if (link.searchParams.has("tema")) {
        link.searchParams.delete("tema");
        history.replaceState(history.state,"",link.href);
      }
    });
    if (host) host.append(control);
    else document.querySelector("main").prepend(control);
    paint(current);
  });
})();
