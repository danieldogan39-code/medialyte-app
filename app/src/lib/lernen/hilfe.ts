// Gestufte Hilfe bei Rechen- und Buchungsaufgaben: erst ein Hinweis, dann der nächste Schritt – die Lösung erst ganz am Ende.
// Stehen in den Kursdaten eigene Stufen (frage.hilfe), gelten die. Sonst werden sie abgeleitet:
//  · Rechenaufgabe: Tipp → Ansatz (Merksatz oder Formel der Lektion) → Rechenschritte aus der Erklärung → letzter Schritt ohne Ergebnis
//  · Buchungssatz:  Tipp → welche Konten → welche Seite (ohne Beträge)
//  · Tabelle:       Tipp → Ansatz; einzelne Felder deckt die Tabelle selbst auf
// Ohne Oberfläche, damit es sich über alle Aufgaben prüfen lässt.
import katex from "katex";
import { toleranz } from "./pruefen";
import type { Frage, Lektion } from "./typen";

export type Stufe = { titel: string; md: string; art: "tipp" | "ansatz" | "schritt" };

/** Ansatz einer Lektion: der eigene Text aus den Kursdaten. Mit merke = true ersatzweise ihr Merksatz (die Zusammenfassung am Ende),
 *  sonst ihre erste Formel – das passt nur, wo eine Lektion genau ein Rechenthema hat (Mathe). */
export function ansatzVon(l: Lektion | null | undefined, merke = false): string | null {
  if (!l) return null;
  if (l.ansatz?.trim()) return l.ansatz.trim();
  if (!merke) return null;
  return merksatzVon(l);
}
export function merksatzVon(l: Lektion): string | null {
  const merke = l.inhalt.filter((b) => b.t === "merke" && !b.titel).pop();
  if (merke && merke.t === "merke") return merke.md.trim();
  const f = l.inhalt.find((b) => b.t === "formel");
  if (f && f.t === "formel") return `${f.name ? `**${f.name.replace(/\*\*/g, "")}**\n\n` : ""}$$${f.tex}$$`;
  return null;
}

const ABK = /(^|[\s(„"])(z|B|d|h|u|a|p|i|H|v|S|o|ä|J|Nr|Abs|ca|bzw|ggf|inkl|exkl|max|min|vgl|Std|Min|Mio|Mrd|Tsd|Art|Var|Aufl|Kap|Abb|Tab|usw|etc|evtl|zzgl|abzgl|Fol|lt|sog|gem)$/;
/** Erklärung in Schritte zerlegen: an Semikolon, Satzende und Folgepfeil – nie mitten in einer Formel oder Klammer */
export function zerlegen(text: string): string[] {
  const out: string[] = []; let start = 0, mathe = false, tiefe = 0;
  const schnitt = (bis: number, weiter: number) => { const t = text.slice(start, bis).trim(); if (t) out.push(t); start = weiter; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "$" && text[i - 1] !== "\\") { mathe = !mathe; continue; }
    if (mathe) continue;
    if (c === "(") tiefe++; else if (c === ")") tiefe = Math.max(0, tiefe - 1);
    if (tiefe) continue;
    if (c === "\n" && (text[i + 1] === "\n" || /^\s*([-•]|\d+[.)])\s/.test(text.slice(i + 1, i + 6)))) { schnitt(i, i + 1); continue; }
    if (c === ";" && text[i + 1] === " ") { schnitt(i, i + 2); continue; }
    if (c === "→" && text[i - 1] === " " && text[i + 1] === " ") { schnitt(i, i + 2); continue; }
    if (c === "." && text[i + 1] === " " && /[A-ZÄÖÜ$*\d„(]/.test(text[i + 2] ?? "") && !ABK.test(text.slice(Math.max(0, i - 8), i)) && !/(^|[\s(])\d{1,2}$/.test(text.slice(Math.max(0, i - 4), i))) { schnitt(i + 1, i + 2); continue; }
  }
  schnitt(text.length, text.length);
  // Listenzeichen weg, sehr kurze Stücke an das davor hängen
  const sauber = out.map((s) => s.replace(/^([-•]|\d+[.)])\s+/, ""));
  const fertig: string[] = [];
  for (const s of sauber) { if (fertig.length && s.length < 12 && !s.includes("$")) fertig[fertig.length - 1] += " " + s; else fertig.push(s); }
  return fertig;
}

/** Zahlen in deutscher Schreibweise, auch im Formelsatz: 1.500 · 1{.}500 · 4.347{,}83 · 0,05 */
export const ZAHL = /(?<![\w.,}^_\\])-?\d{1,3}(?:(?:\.|\{\.\})\d{3})+(?:\{,\}\d+|,\d+)?|(?<![\w.,}^_\\])-?\d+(?:\{,\}\d+|,\d+)?/g;
export const wertVon = (t: string) => Number(t.replace(/\{\.\}/g, "").replace(/\.(?=\d{3})/g, "").replace("{,}", ".").replace(",", "."));
/** Steht die Zahl an einer Ergebnisstelle – also direkt hinter „=“ oder „≈“? */
export const ergebnisStelle = (davor: string) => /(=|\\approx|≈)\s*((\\[,;! ]|\s|\{|\\text\{|\\mathbf\{|\\boxed\{|\*\*)\s*)*$/.test(davor);

/** Schritte aus der Erklärung: bis zum Ergebnis, das letzte Stück mit „?“ statt der Lösung. Leer, wenn sich nichts sicher trennen lässt. */
export function schritteAus(erkl: string, antwort: number, tol: number): string[] {
  const teile = zerlegen(erkl.replace(/−/g, "-")), nah = (w: number) => Math.abs(w - antwort) <= Math.max(tol, Math.abs(antwort) * 0.0005 + 0.005);
  /** Stück bis zur Zahl an Stelle `ab`, die Zahl durch „?“ ersetzt; null, wenn davor gar keine Rechnung steht (dann verrät das Stück nur noch die Lösung),
   *  wenn das Ergebnis davor schon einmal dasteht oder wenn sich die gekürzte Formel nicht mehr setzen lässt */
  const verdeckt = (s: string, ab: number): string | null => {
    const davor = s.slice(0, ab), letzte = davor.lastIndexOf("$"), inMathe = (davor.match(/(?<!\\)\$/g) ?? []).length % 2 === 1;
    const rechnung = /\d|\\frac|\\sqrt|\\cdot|[+·:/]/.test(davor.replace(/§\s*\d+[a-z]?|Abs\.\s*\d+|Nr\.\s*\d+|Folie[n]?\s*\d+|S\.\s*\d+/g, ""));
    if (!rechnung) return null;
    if ((Math.abs(antwort) >= 10 || !Number.isInteger(antwort)) && [...davor.matchAll(ZAHL)].some((m) => nah(wertVon(m[0])))) return null;
    if (!inMathe) return davor.replace(/\*\*\s*$/, "") + "**?**";
    // offene Klammern und Umgebungen der Formel schließen, damit sie sich noch setzen lässt
    const formel = davor.slice(letzte + 1), zu: string[] = [];
    const offen = Math.max(0, (formel.match(/(?<!\\)\{/g) ?? []).length - (formel.match(/(?<!\\)\}/g) ?? []).length);
    const umg: string[] = []; for (const m of formel.matchAll(/\\(begin|end)\{([a-z*]+)\}/g)) { if (m[1] === "begin") umg.push(m[2]); else umg.pop(); }
    const links = Math.max(0, (formel.match(/\\left\b/g) ?? []).length - (formel.match(/\\right\b/g) ?? []).length);
    zu.push("}".repeat(offen), ...umg.reverse().map((u) => `\\end{${u}}`), "\\right.".repeat(links));
    const neu = formel + "\\;?" + zu.join("");
    try { katex.renderToString(neu, { throwOnError: true, strict: "ignore" }); } catch { return null; }
    return davor.slice(0, letzte + 1) + neu + "$";
  };
  for (let i = 0; i < teile.length; i++) {
    const s = teile[i], zahlen = [...s.matchAll(ZAHL)].filter((m) => nah(wertVon(m[0])));
    if (!zahlen.length) continue;
    // das Ergebnis steht hinter „=“ oder ist die letzte Zahl des Stücks („zusammen 11.631,90 €“)
    const alle = [...s.matchAll(ZAHL)], treffer = zahlen.find((m) => ergebnisStelle(s.slice(0, m.index))) ?? (zahlen[zahlen.length - 1].index === alle[alle.length - 1].index ? zahlen[zahlen.length - 1] : null);
    if (!treffer) continue;
    const rest = verdeckt(s, treffer.index!);
    return rest ? [...teile.slice(0, i), rest] : teile.slice(0, i);
  }
  // Ergebnis nicht sicher gefunden: alles bis auf das letzte Stück (dort steht in aller Regel die Lösung) –
  // und nichts mehr ab einer Matrix oder Tabelle, in der das Ergebnis als Eintrag steht
  const matrix = teile.findIndex((s) => /\\begin\{/.test(s) && [...s.matchAll(ZAHL)].some((m) => nah(wertVon(m[0]))));
  return teile.slice(0, Math.max(0, Math.min(teile.length - 1, matrix < 0 ? teile.length : matrix)));
}

const liste = (l: string[]) => (l.length <= 1 ? l.join("") : l.slice(0, -1).join(", ") + " und " + l[l.length - 1]);
const ZAHLWORT = ["", "ein Konto", "zwei Konten", "drei Konten", "vier Konten", "fünf Konten", "sechs Konten"];

/** Hilfestufen einer Aufgabe in der Reihenfolge, in der sie aufgedeckt werden (ohne die Lösung selbst) */
export function hilfeStufen(f: Frage, l?: Lektion | null, merke = false): Stufe[] {
  if (f.hilfe?.length) return f.hilfe.map((md, i) => ({ titel: i === 0 ? "Hinweis" : "Nächster Schritt", md, art: i === 0 ? "tipp" : "schritt" }));
  const out: Stufe[] = [];
  if (f.tipp?.trim()) out.push({ titel: "Tipp", md: f.tipp.trim(), art: "tipp" });
  if (f.typ === "buchung") {
    const konten = [...new Set([...f.soll, ...f.haben].map(([k]) => k))].sort((a, b) => a.localeCompare(b, "de"));
    // erst ein Denkanstoß, der nichts verrät – die Konten und ihre Seite soll man selbst finden
    out.push({ titel: "So gehst du vor", art: "ansatz", md: "Erst die Konten, dann die Seite: Welche Konten verändern sich – und nimmt jedes **zu oder ab**? Aktiv- und Aufwandskonten nehmen im **Soll** zu, Passiv- und Ertragskonten im **Haben**." });
    out.push({ titel: "Welche Konten?", art: "schritt", md: `An dieser Buchung ${konten.length === 1 ? "ist" : "sind"} **${ZAHLWORT[konten.length] ?? konten.length + " Konten"}** beteiligt: ${liste(konten)}.` });
    out.push({ titel: "Soll oder Haben?", art: "schritt", md: `Im **Soll**: ${liste(f.soll.map(([k]) => k))}. Im **Haben**: ${liste(f.haben.map(([k]) => k))}. Die Beträge fehlen noch.` });
  } else if (f.typ === "zahl" || f.typ === "tabelle") {
    const a = ansatzVon(l, merke);
    if (a && a !== f.tipp?.trim()) out.push({ titel: "Das brauchst du", md: a, art: "ansatz" });
    if (f.typ === "zahl" && f.erkl) {
      // ohne Ansatz aus der Lektion: wenigstens das Stichwort, mit dem die Lösung beginnt
      const wort = a ? null : stichwort(f.erkl);
      if (wort) out.push({ titel: "Stichwort", md: `**${wort}**`, art: "ansatz" });
      const s = schritteAus(f.erkl, f.antwort, toleranz(f));
      s.forEach((md, i) => out.push({ titel: i === s.length - 1 && /\?\*\*$|\\;\?[^$]*\$$/.test(md) ? "Rechenweg – das Ergebnis fehlt noch" : i === 0 ? "Erster Schritt" : "Nächster Schritt", md, art: "schritt" }));
    }
  }
  return out;
}
/** Womit die Erklärung beginnt, ohne Zahlen: „Bemessungsgrundlage“, „Strenges Niederstwertprinzip im UV“, „Schlupf = Liefertermin − verbleibende Bearbeitungszeit“ */
export function stichwort(erkl: string): string | null {
  const s = (zerlegen(erkl)[0] ?? "").replace(/\s*\([^)]*\)/g, "");
  const m = /^([^$\d:]*?)\s*(:|\$|=\s*\$)/.exec(s);
  const w = (m?.[1] ?? "").replace(/\*\*/g, "").replace(/[=–\-\s]+$/, "").trim();
  return w.replace(/[^A-Za-zÄÖÜäöüß]/g, "").length >= 5 && w.length <= 90 ? w : null;
}
/** Gibt es zu dieser Aufgabenart überhaupt gestufte Hilfe (über einen einfachen Tipp hinaus)? */
export const hatStufen = (f: Frage) => f.typ === "zahl" || f.typ === "buchung" || f.typ === "tabelle";
