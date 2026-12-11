// Formelblatt: alle Formeln und Merksätze eines Kurses auf einer Seite – und die Abfrage „Welche Formel brauche ich hier?“.
// Gesammelt wird aus den Lektionen (Formel- und Merke-Bausteine). In Mathe steht in den Klausur-Hinweisen außerdem,
// was in der Formelsammlung steht und was man selbst können muss. Ohne Oberfläche, damit es sich testen lässt.
import { erzeuge } from "./generator";
import type { Frage, Kapitel, Kurs, KursId, Lektion, Stand } from "./typen";

/** Legende einer Formel als Paare [Zeichen, Bedeutung] – auch wenn sie in einer Datei als bloßer Text steht (dann eine Zeile ohne Zeichen) */
export function legendePaare(x: unknown): [string, string][] | undefined {
  if (typeof x === "string") return x.trim() ? [["", x]] : undefined;
  if (!Array.isArray(x)) return undefined;
  const p = x.filter((y): y is [unknown, unknown] => Array.isArray(y) && y.length >= 2).map(([a, b]) => [String(a ?? ""), String(b ?? "")] as [string, string]);
  return p.length ? p : undefined;
}
export type Formel = { name: string; tex: string; legende?: [string, string][]; fs: boolean | null };
export type BlattLektion = { kapitel: Kapitel; l: Lektion; formeln: Formel[]; merke: { titel?: string; md: string }[]; drin: string | null; nicht: string | null };
export type Werkzeug = { schluessel: string; kid: KursId; kapitel: Kapitel; l: Lektion; name: string; tex: string | null; blatt: BlattLektion };

const cache = new WeakMap<Kurs, BlattLektion[]>();
/** steht die Formel laut Namen in der Formelsammlung? (null = dazu sagt die Lektion nichts) */
const inFs = (name: string): boolean | null => (/nicht in der Formelsammlung/i.test(name) ? false : /Formelsammlung/i.test(name) ? true : null);
/** Formel ohne Abstände und Größenbefehle – zum Erkennen derselben Formel in einer Kernidee und ihrer Lektion */
const gleich = (tex: string) => tex.replace(/\\(?:left|right|[,;:!]|quad|qquad)|\s+/g, "");
/** Alle Lektionen eines Kurses, die Formeln oder Merksätze haben – in Kursreihenfolge.
 *  Kernideen bringen ihre Merksätze mit; ihre Formeln nur, wenn keine andere Lektion dieselbe schon hat (sonst stünde sie doppelt da). */
export function formelblatt(k: Kurs): BlattLektion[] {
  let b = cache.get(k); if (b) return b;
  b = [];
  const sonst = new Set(k.kapitel.flatMap((c) => c.lektionen).filter((l) => l.art !== "kern").flatMap((l) => l.inhalt.flatMap((x) => (x.t === "formel" ? [gleich(x.tex)] : []))));
  for (const kapitel of k.kapitel) for (const l of kapitel.lektionen) {
    const formeln: Formel[] = [], merke: { titel?: string; md: string }[] = []; let drin: string | null = null, nicht: string | null = null;
    for (const x of l.inhalt) {
      if (x.t === "formel") { if (l.art !== "kern" || !sonst.has(gleich(x.tex))) formeln.push({ name: x.name ?? "", tex: x.tex, legende: legendePaare(x.legende), fs: inFs(x.name ?? "") }); }
      else if (x.t === "merke") merke.push({ titel: x.titel, md: x.md });
      else if (x.t === "klausur" && /\*\*Formelsammlung:\*\*/.test(x.md)) {
        drin = /\*\*Formelsammlung:\*\*\s*([\s\S]*?)(?=\n\s*\n|\*\*Nicht in der Formelsammlung|$)/.exec(x.md)?.[1]?.trim() || null;
        nicht = /\*\*Nicht in der Formelsammlung\*\*\s*(?:\(selbst können\))?:?\s*([\s\S]*?)(?=\n\s*\n|$)/.exec(x.md)?.[1]?.trim() || null;
      }
    }
    if (formeln.length || merke.length) b.push({ kapitel, l, formeln, merke, drin, nicht });
  }
  cache.set(k, b); return b;
}
export const formelZahl = (k: Kurs) => formelblatt(k).reduce((n, x) => n + x.formeln.length, 0);
export const merkeZahl = (k: Kurs) => formelblatt(k).reduce((n, x) => n + x.merke.length, 0);

/** erste Teilformel eines Formelbausteins („A = … \qquad B = …“ → „A = …“), nur wenn sie kurz genug für eine Antwortzeile ist */
function kurzTex(tex: string): string | null {
  if (/\\begin\{/.test(tex)) return null;
  const t = tex.split(/\\qquad|\\quad\\text\{|\\quad\s*\\Longleftrightarrow/)[0].replace(/\\quad\s*$/, "").trim();
  return t.length >= 5 && t.length <= 64 ? t : null;
}

/** Aufgaben, die auch ohne ihre Nachbarn verständlich sind (kein „im Kredit von eben“, kein Verweis auf eine Folie oder Übung) */
const eigenstaendig = (f: Frage) => f.frage.length >= 45 && !/(von eben|im Beispiel|Beispiel von|wie oben|wie vorhin|\bGleiche[rsn]?\b|\bDieselbe[nr]?\b|\bderselbe\b|Fortsetzung|Übung \d|Aufgabe \d|Onlineaufgabe|S\. \d|Folie \d|\bVariante\b|Übungsklausur|\bvorher\b|\boben\b)/i.test(f.frage);

/** Lektionen, zu denen es Rechenaufgaben gibt – jede steht für eine Formel oder ein Verfahren
 *  (Kernideen nicht: Sie verdichten Lektionen, die schon dabei sind – zwei richtige Antworten unter verschiedenen Namen wären verwirrend) */
export function werkzeuge(k: Kurs): Werkzeug[] {
  return formelblatt(k).filter((b) => b.l.art !== "lerncheck" && b.l.art !== "kern" && ((b.l.generatoren?.length ?? 0) > 0 || b.l.fragen.some((f) => f.typ === "zahl" && eigenstaendig(f))))
    .map((b) => ({ schluessel: `formel:${k.id}/${b.l.id}`, kid: k.id, kapitel: b.kapitel, l: b.l, name: b.l.titel, tex: b.formeln[0] ? kurzTex(b.formeln[0].tex) : null, blatt: b }));
}

function mische<T>(a: T[]) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
const option = (w: Werkzeug) => `**${w.name}**${w.tex ? `   $${w.tex}$` : ""}`;

/** Eine Runde „Welche Formel brauche ich hier?“: Unsicheres und Neues zuerst; die falschen Antworten kommen möglichst aus demselben Kapitel */
export function formelRunde(kurse: Kurs[], stand: Record<string, Stand>, heute: string, anzahl = 10, nurGelesen = false): { w: Werkzeug; frage: Frage }[] {
  const alle = kurse.flatMap(werkzeuge), pool = nurGelesen ? alle.filter((w) => !!stand[`gelesen:${w.kid}/${w.l.id}`]) : alle;
  const rang = (w: Werkzeug) => { const s = stand[w.schluessel]; return !s ? 2 : s.faellig && s.faellig <= heute ? (s.box <= 1 ? 0 : 1) : s.box <= 1 || s.falsch > s.richtig ? 1 : 3 + s.box; };
  return mische(pool).sort((a, b) => rang(a) - rang(b)).slice(0, anzahl).map((w) => ({ w, frage: formelFrage(w, alle) })).filter((x): x is { w: Werkzeug; frage: Frage } => !!x.frage);
}

/** Aufgabe zu einem Werkzeug: Text einer (frisch erzeugten) Rechenaufgabe, gefragt ist nur, womit man sie löst */
export function formelFrage(w: Werkzeug, alle: Werkzeug[]): Frage | null {
  const gen = w.l.generatoren ?? [], fest = w.l.fragen.filter((f) => f.typ === "zahl" && eigenstaendig(f));
  let text: string | null = null;
  if (gen.length && (!fest.length || Math.random() < 0.65)) { try { text = erzeuge(gen[Math.floor(Math.random() * gen.length)], Math.floor(Math.random() * 2 ** 31)).frage; } catch { text = null; } }
  if (!text && fest.length) text = fest[Math.floor(Math.random() * fest.length)].frage;
  if (!text) return null;
  const andere = alle.filter((x) => x.schluessel !== w.schluessel && x.name !== w.name);
  const nah = mische(andere.filter((x) => x.kid === w.kid && x.kapitel.id === w.kapitel.id)), fern = mische(andere.filter((x) => x.kid === w.kid && x.kapitel.id !== w.kapitel.id)), rest = mische(andere.filter((x) => x.kid !== w.kid));
  const falsch = [...nah, ...fern, ...rest].slice(0, 3);
  if (falsch.length < 2) return null;
  const b = w.blatt, erkl = [
    ...b.formeln.map((f) => `${f.name ? `**${f.name.replace(/\*\*/g, "")}**\n\n` : ""}$$${f.tex}$$`),
    ...b.merke.filter((m) => !m.titel).slice(-1).map((m) => m.md),
    b.drin ? `**In der Formelsammlung:** ${b.drin}` : "", b.nicht ? `**Nicht in der Formelsammlung – selbst können:** ${b.nicht}` : "",
  ].filter(Boolean).join("\n\n");
  return { id: w.schluessel, typ: "mc", frage: "Welche Formel oder welches Verfahren brauchst du hier? Du musst nicht rechnen.", material: [{ t: "text", md: text }],
    optionen: [option(w), ...falsch.map(option)], richtig: [0], erkl } as Frage;
}
