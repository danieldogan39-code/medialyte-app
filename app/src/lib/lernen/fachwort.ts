// Fachwörter in Aufgaben: gepunktet unterstrichen; mit der Maus darüberfahren oder antippen zeigt eine sehr einfache Erklärung,
// die Einordnung („wozu gehört das?“) und ein Beispiel. Die Erklärungen stehen im Kurs (kurs.glossar).
// use:fachwoerter={liste} auf einem Behälter: markiert in allen Markdown-Texten darin (.md) das erste Vorkommen jedes Begriffs.
// Schaltflächen, Eingaben und Formeln bleiben unberührt – Antwortmöglichkeiten werden also nicht markiert.
import { md, mdZeile } from "./md";
import type { Fachwort } from "./typen";

type Index = { re: RegExp; nach: Map<string, Fachwort> };
const indexe = new WeakMap<Fachwort[], Index>();
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const AUS = ".fw, .fw-pop, .katex, code, pre, a, button, select, textarea, input, label, [contenteditable]";

function index(liste: Fachwort[]): Index {
  let ix = indexe.get(liste);
  if (ix) return ix;
  const nach = new Map<string, Fachwort>();
  for (const f of liste) for (const w of [f.b, ...(f.a ?? [])]) {
    const form = w?.trim();
    if (!form || form.length < 2) continue;
    if (!nach.has(form)) nach.set(form, f);
    // am Satzanfang großgeschrieben („fortgeführte AK“ → „Fortgeführte AK“)
    const gross = form[0].toUpperCase() + form.slice(1);
    if (!nach.has(gross)) nach.set(gross, f);
  }
  const formen = [...nach.keys()].sort((x, y) => y.length - x.length).map((s) => reEsc(s).replace(/ /g, "[ \\u00a0]"));
  // davor kein Buchstabe, keine Ziffer, kein Bindestrich; dahinter darf eine Beugungsendung stehen („Abschreibungen“, „des Disagios“)
  const re = new RegExp(formen.length ? `(^|[^\\p{L}\\p{N}-])(${formen.join("|")})(?:en|es|e|n|s)?(?![\\p{L}\\p{N}])` : "(?!)", "gu");
  ix = { re, nach };
  indexe.set(liste, ix);
  return ix;
}

type FwSpan = HTMLSpanElement & { __fw?: Fachwort };

function markieren(wurzel: HTMLElement, liste: Fachwort[]) {
  const { re, nach } = index(liste);
  // data-fw="block" am Behälter: in jedem Textblock wieder markieren (lange Lektionen), sonst nur das erste Vorkommen insgesamt
  const jeBlock = wurzel.dataset.fw === "block";
  const block = (n: Node) => (jeBlock ? (n.parentElement?.closest(".md") ?? wurzel) : wurzel);
  const schonIn = new Map<Element, Set<Fachwort>>();
  const schon = (n: Node) => { const b = block(n); let x = schonIn.get(b); if (!x) schonIn.set(b, (x = new Set())); return x; };
  wurzel.querySelectorAll<FwSpan>(".fw").forEach((s) => { if (s.__fw) schon(s).add(s.__fw); });
  const lauf = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      return p && (n.nodeValue?.trim().length ?? 0) > 1 && p.closest(".md") && !p.closest(AUS) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const knoten: Text[] = [];
  while (lauf.nextNode()) knoten.push(lauf.currentNode as Text);
  for (const t of knoten) {
    const text = t.nodeValue ?? "";
    let teile: (string | FwSpan)[] | null = null, pos = 0, m: RegExpExecArray | null;
    re.lastIndex = 0;
    const gesehen = schon(t);
    while ((m = re.exec(text))) {
      const f = nach.get(m[2].replace(/ /g, " "));
      if (!f || gesehen.has(f)) continue;
      gesehen.add(f);
      const von = m.index + m[1].length, bis = m.index + m[0].length;
      const s = document.createElement("span") as FwSpan;
      s.className = "fw"; s.tabIndex = 0; s.__fw = f;
      s.setAttribute("role", "button"); s.setAttribute("aria-expanded", "false"); s.setAttribute("aria-haspopup", "dialog");
      s.textContent = text.slice(von, bis);
      (teile ??= []).push(text.slice(pos, von), s);
      pos = bis;
    }
    if (teile) { teile.push(text.slice(pos)); t.replaceWith(...teile); }
  }
}

// ── das eine Erklärfenster ─────────────────────────────────────────────────────────────────────────
let pop: HTMLDivElement | null = null, anker: FwSpan | null = null, fest = false, bereit = false;
let aufTimer: ReturnType<typeof setTimeout> | undefined, zuTimer: ReturnType<typeof setTimeout> | undefined;

function schliessen() {
  clearTimeout(aufTimer); clearTimeout(zuTimer);
  anker?.setAttribute("aria-expanded", "false");
  anker = null; fest = false;
  pop?.remove();
}

function platzieren() {
  if (!pop || !anker) return;
  if (!anker.isConnected) { schliessen(); return; }
  const r = anker.getBoundingClientRect(), b = pop.offsetWidth, h = pop.offsetHeight, rand = 12;
  const links = Math.max(rand, Math.min(r.left + r.width / 2 - b / 2, innerWidth - b - rand));
  let oben = r.bottom + 8;
  if (oben + h > innerHeight - rand) oben = r.top - 8 - h > rand ? r.top - 8 - h : Math.max(rand, innerHeight - h - rand);
  pop.style.left = `${Math.round(links)}px`; pop.style.top = `${Math.round(oben)}px`;
}

function zeigen(s: FwSpan, festhalten: boolean) {
  const f = s.__fw;
  if (!f) return;
  clearTimeout(aufTimer); clearTimeout(zuTimer);
  if (anker && anker !== s) anker.setAttribute("aria-expanded", "false");
  anker = s; fest = festhalten;
  s.setAttribute("aria-expanded", "true");
  pop ??= Object.assign(document.createElement("div"), { className: "fw-pop" });
  pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", `Erklärung: ${f.b}`);
  pop.innerHTML =
    `<div class="fw-kopf"><b>${mdZeile(f.b)}</b><button type="button" class="fw-zu" aria-label="Erklärung schließen">×</button></div>` +
    `<div class="fw-e md">${md(f.e)}</div>` +
    (f.k ? `<div class="fw-teil"><small>Wozu das gehört</small><div class="md">${md(f.k)}</div></div>` : "") +
    (f.bsp ? `<div class="fw-teil fw-bsp"><small>Beispiel</small><div class="md">${md(f.bsp)}</div></div>` : "");
  // in einem offenen Dialog liegt nur dessen Inhalt obenauf
  const ziel = s.closest("dialog") ?? document.body;
  if (pop.parentElement !== ziel) ziel.append(pop);
  pop.scrollTop = 0;
  platzieren();
}

function einrichten() {
  if (bereit || typeof document === "undefined") return;
  bereit = true;
  const fw = (e: Event) => (e.target instanceof Element ? (e.target.closest(".fw") as FwSpan | null) : null);
  const imPop = (e: Event) => e.target instanceof Element && !!e.target.closest(".fw-pop");
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const s = fw(e);
    if (s) { clearTimeout(zuTimer); if (s !== anker) { clearTimeout(aufTimer); aufTimer = setTimeout(() => zeigen(s, false), 130); } }
    else if (imPop(e)) clearTimeout(zuTimer);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType !== "mouse" || !(fw(e) || imPop(e))) return;
    clearTimeout(aufTimer);
    if (!fest) { clearTimeout(zuTimer); zuTimer = setTimeout(schliessen, 240); }
  });
  document.addEventListener("click", (e) => {
    const s = fw(e);
    if (s) { e.preventDefault(); e.stopPropagation(); if (anker === s && fest) schliessen(); else zeigen(s, true); return; }
    if (e.target instanceof Element && e.target.closest(".fw-zu")) { schliessen(); return; }
    if (anker && !imPop(e)) schliessen();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && anker) { const a = anker; schliessen(); a.focus(); e.stopPropagation(); return; }
    const s = fw(e);
    if (s && e.target === s && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); if (anker === s) schliessen(); else zeigen(s, true); }
  }, true);
  addEventListener("scroll", () => { if (anker) platzieren(); }, { capture: true, passive: true });
  addEventListener("resize", () => { if (anker) platzieren(); });
  addEventListener("hashchange", schliessen);
}

/** Svelte-Aktion: Fachwörter in den Markdown-Texten des Behälters markieren (auch in später eingeblendeten, z. B. der Erklärung nach der Antwort) */
export function fachwoerter(node: HTMLElement, liste: Fachwort[] | undefined | null | false) {
  einrichten();
  let aktuell = liste || null, geplant = false;
  const lauf = () => { geplant = false; if (aktuell?.length && node.isConnected) markieren(node, aktuell); };
  const planen = () => { if (!geplant) { geplant = true; queueMicrotask(lauf); } };
  const beobachter = new MutationObserver(planen);
  beobachter.observe(node, { childList: true, subtree: true });
  planen();
  return {
    update(neu: Fachwort[] | undefined | null | false) { aktuell = neu || null; planen(); },
    destroy() { beobachter.disconnect(); if (anker && node.contains(anker)) schliessen(); },
  };
}
