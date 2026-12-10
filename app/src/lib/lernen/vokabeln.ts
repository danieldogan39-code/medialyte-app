// Vokabular: alle Fachbegriffe der Kurse mit Erklärung – als Liste zum Nachschlagen und als eigene Abfrage.
// Quelle ist das Vokabular des Kurses (kurs.vokabeln) oder, solange es fehlt, die Begriffslisten der Lektionen.
// Der Lernstand je Begriff liegt wie bei Fragen in org_lernstand (Schlüssel „vok:kurs/begriff“).
import type { Frage, Kurs, KursId, Stand } from "./typen";

export type Vokabel = { schluessel: string; kid: KursId; begriff: string; erkl: string; lektion: string; lektionTitel: string; kapitel: string };
export type Richtung = "begriff" | "erkl" | "mix";   // was gezeigt wird: der Begriff (Erklärung gesucht) oder die Erklärung (Begriff gesucht)

const slug = (t: string) => t.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "x";
const cache = new WeakMap<Kurs, Vokabel[]>();

export function vokabelnVon(k: Kurs): Vokabel[] {
  let v = cache.get(k); if (v) return v;
  const lek = new Map(k.kapitel.flatMap((c) => c.lektionen.map((l) => [l.id, { titel: l.titel, kapitel: c.titel }] as const)));
  // Kernideen (stehen vorn im Kurs) ergänzen nur Begriffe, die keine andere Lektion schon erklärt
  const alle = k.kapitel.flatMap((c) => c.lektionen), reihe = [...alle.filter((l) => l.art !== "kern"), ...alle.filter((l) => l.art === "kern")];
  const roh: { b: string; e: string; l: string }[] = k.vokabeln?.length ? k.vokabeln
    : reihe.flatMap((l) => l.inhalt.flatMap((b) => (b.t === "begriffe" ? b.liste.map(([t, e]) => ({ b: t, e, l: l.id })) : [])));
  const gesehen = new Set<string>(); v = [];
  for (const r of roh) {
    const s = slug(r.b); if (gesehen.has(s) || !r.b.trim() || !r.e.trim()) continue; gesehen.add(s);
    const x = lek.get(r.l);
    v.push({ schluessel: `vok:${k.id}/${s}`, kid: k.id, begriff: r.b.trim(), erkl: r.e.trim(), lektion: r.l, lektionTitel: x?.titel ?? "", kapitel: x?.kapitel ?? "" });
  }
  cache.set(k, v); return v;
}

export function vokabelStand(v: Vokabel[], stand: Record<string, Stand>, heute: string) {
  let sicher = 0, faellig = 0, neu = 0, wackelig = 0;
  for (const x of v) { const s = stand[x.schluessel]; if (!s) { neu++; continue; } if (s.box >= 4) sicher++; if (s.box <= 1 || s.falsch > s.richtig) wackelig++; if (s.faellig && s.faellig <= heute) faellig++; }
  return { alle: v.length, sicher, faellig, neu, wackelig };
}

function mische<T>(a: T[]) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
/** Reihenfolge einer Runde: Fälliges und Wackeliges zuerst, dann Neues, Sicheres zuletzt */
export function runde(v: Vokabel[], stand: Record<string, Stand>, heute: string, anzahl = 15): Vokabel[] {
  const rang = (x: Vokabel) => { const s = stand[x.schluessel]; return !s ? 2 : s.faellig && s.faellig <= heute ? (s.box <= 1 ? 0 : 1) : s.box <= 1 || s.falsch > s.richtig ? 1 : 3 + s.box; };
  return mische(v).sort((a, b) => rang(a) - rang(b)).slice(0, anzahl);
}

const kurz = (t: string, n = 190) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + " …" : t);
/** Den Begriff in seiner eigenen Erklärung unkenntlich machen (sonst verrät sie die Antwort) */
function verdeckt(erkl: string, begriff: string) {
  const kern = begriff.replace(/\s*\(.*?\)\s*/g, " ").trim();
  let t = erkl;
  for (const w of [begriff, kern, ...kern.split(/[\s/–-]+/).filter((x) => x.length >= 5)]) t = t.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "▁▁▁");
  return t;
}
/** Auswahlfrage zu einer Vokabel; die drei falschen Antworten kommen möglichst aus demselben Kapitel */
export function auswahlFrage(x: Vokabel, alle: Vokabel[], richtung: Exclude<Richtung, "mix">): Frage {
  const andere = alle.filter((y) => y.schluessel !== x.schluessel && y.begriff.toLowerCase() !== x.begriff.toLowerCase());
  const nah = mische(andere.filter((y) => y.kid === x.kid && y.kapitel === x.kapitel)), fern = mische(andere.filter((y) => y.kid === x.kid && y.kapitel !== x.kapitel)), rest = mische(andere.filter((y) => y.kid !== x.kid));
  const falsch = [...nah, ...fern, ...rest].slice(0, 3);
  const optionen = richtung === "begriff" ? [kurz(x.erkl), ...falsch.map((y) => kurz(y.erkl))] : [x.begriff, ...falsch.map((y) => y.begriff)];
  return { id: x.schluessel, typ: "mc", frage: richtung === "begriff" ? `Was bedeutet **${x.begriff}**?` : `Welcher Begriff ist gemeint?\n\n${verdeckt(x.erkl, x.begriff)}`, optionen, richtig: [0],
    erkl: `**${x.begriff}:** ${x.erkl}` } as Frage;
}
export function kartenFrage(x: Vokabel, richtung: Exclude<Richtung, "mix">): Frage {
  return { id: x.schluessel, typ: "karte", frage: richtung === "begriff" ? `**${x.begriff}**` : verdeckt(x.erkl, x.begriff), antwort: richtung === "begriff" ? x.erkl : `**${x.begriff}**\n\n${x.erkl}` } as Frage;
}
