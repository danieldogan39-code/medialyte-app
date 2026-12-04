// Mündliche Abfrage: Die Musterlösung wird in einzelne Punkte zerlegt, die man nach dem Erklären abhakt
// („habe ich gesagt“). So ist die Selbstbewertung kein Bauchgefühl, sondern eine Zählung – wie in der Klausur:
// ein Punkt je richtiger Aussage. Ohne Oberfläche, damit es sich über alle Musterlösungen prüfen lässt.
import type { Frage } from "./typen";

/** kopf: Zwischenüberschrift oder Anmerkung – steht dabei, wird aber nicht abgehakt */
export type Punkt = { md: string; kopf?: boolean };

const ABK = /(^|[\s(„"])(z|B|d|h|u|a|p|i|H|v|S|o|ä|J|Nr|Abs|ca|bzw|ggf|inkl|exkl|max|min|vgl|Std|Min|Mio|Mrd|Tsd|Art|Var|Aufl|Kap|Abb|Tab|usw|etc|evtl|zzgl|abzgl|Fol|lt|sog|gem|Bsp)$/;
/** Text in Sätze teilen – nicht in Formeln, Klammern oder hinter Abkürzungen und Ordnungszahlen */
function saetze(text: string): string[] {
  const out: string[] = []; let start = 0, mathe = false, tiefe = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "$") { mathe = !mathe; continue; }
    if (mathe) continue;
    if (c === "(") tiefe++; else if (c === ")") tiefe = Math.max(0, tiefe - 1);
    if (tiefe) continue;
    if ((c === "." || c === "!" || c === "?") && text[i + 1] === " " && /[A-ZÄÖÜ„*(]/.test(text[i + 2] ?? "") && !ABK.test(text.slice(Math.max(0, i - 8), i)) && !/(^|[\s(])\d{1,2}$/.test(text.slice(Math.max(0, i - 4), i))) {
      out.push(text.slice(start, i + 1).trim()); start = i + 2;
    }
  }
  const rest = text.slice(start).trim(); if (rest) out.push(rest);
  return out;
}
const fett = (t: string) => /^\*\*[^*]+\*\*:?$/.test(t.trim()) || /^\*\*[^*]+:\*\*$/.test(t.trim());
const anmerkung = (t: string) => /^(\*(Zusatz|Hinweis|Tipp|Merke|Achtung)[:*]|\((Weitere|Hinweis|Zum Vergleich|Ergänzung)|→)/i.test(t.trim());

/** Musterlösung → Punkte zum Abhaken. Leer, wenn sich weniger als zwei Punkte trennen lassen (dann bewertet man sich wie bisher mit drei Knöpfen). */
export function punkteAus(antwort: string): Punkt[] {
  const zeilen = antwort.replace(/\r/g, "").split("\n").map((z) => z.trimEnd()).filter((z) => !/^\s*→\s*(Lektion(en)?|Fragen?)\b/.test(z));
  const hatListe = zeilen.some((z) => /^\s*([-•]|\d+[.)])\s+/.test(z));
  const out: Punkt[] = [];
  const text = (t: string) => {
    t = t.trim(); if (!t) return;
    if (fett(t) || (hatListe && /:$/.test(t) && t.length < 140)) { out.push({ md: t, kopf: true }); return; }
    if (anmerkung(t)) { out.push({ md: t, kopf: true }); return; }
    // „1. … 2. …“ in einer Zeile
    const nummern = t.split(/(?:^|\s)(?=\d[.)]\s+\S)/).map((x) => x.trim()).filter(Boolean);
    if (nummern.length >= 2 && nummern.every((x) => /^\d[.)]\s/.test(x))) { for (const x of nummern) out.push({ md: x.replace(/^\d[.)]\s+/, "") }); return; }
    // „**Begriff:** Erklärung **Begriff:** Erklärung“ – jeder Begriff ein Punkt
    const marken = [...t.matchAll(/\*\*[^*]{2,60}:\*\*|\*\*[^*]{2,60}\*\*:/g)];
    if (marken.length >= 2) {
      const vor = t.slice(0, marken[0].index).trim(); if (vor) out.push({ md: vor, kopf: true });
      marken.forEach((m, i) => out.push({ md: t.slice(m.index, marken[i + 1]?.index ?? t.length).trim() }));
      return;
    }
    if (hatListe) { out.push({ md: t, kopf: t.length < 160 && !/[.!?]$/.test(t) }); return; }
    for (const s of saetze(t)) out.push({ md: s });
  };
  let absatz: string[] = [];
  const zu = () => { if (absatz.length) { text(absatz.join(" ")); absatz = []; } };
  for (const z of zeilen) {
    const li = /^\s*([-•]|\d+[.)])\s+(.*)$/.exec(z);
    if (li) { zu(); const t = li[2].trim(); if (t) out.push(fett(t) || (/:$/.test(t) && t.length < 110) ? { md: t, kopf: true } : { md: t }); }
    else if (!z.trim()) zu();
    else absatz.push(z.trim());
  }
  zu();
  // Überschriften ohne Punkte darunter und doppelte Leerzeilen aufräumen
  const sauber = out.filter((p, i) => !p.kopf || out.slice(i + 1).some((q) => !q.kopf) || anmerkung(p.md));
  return sauber.filter((p) => !p.kopf).length >= 2 ? sauber : [];
}

/** Aus „x von n Punkten genannt“ wird die Selbstbewertung: 0 = nicht gewusst, 1 = teilweise, 2 = gewusst */
export const noteAus = (genannt: number, alle: number): 0 | 1 | 2 => (alle <= 0 ? 0 : genannt / alle >= 0.8 ? 2 : genannt / alle >= 0.4 ? 1 : 0);
/** Richtzeit in der Klausur: 120 Minuten für 100 Punkte, also 1,2 Minuten je Punkt */
export const richtzeit = (f: Frage): number | null => (f.punkte ? Math.round(f.punkte * 1.2) : f.typ === "frei" ? 7 : null);
/** Fragen, die man mündlich beantworten kann: freie Textaufgaben und Karteikarten */
export const istMuendlich = (f: Frage) => f.typ === "frei" || f.typ === "karte";
