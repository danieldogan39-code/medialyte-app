// Suche über alle Lektionen: Titel, Kapitel, Fachbegriffe und der ganze Lektionstext (mit kurzem Auszug um die Fundstelle)
import type { Kurs, KursId, Lektion } from "./typen";

export type Treffer = { kid: KursId; lektion: Lektion; kapitel: string; rang: number; auszug: string };

const klar = (s: string) => s.replace(/\$\$?|\\[a-zA-Z]+|[{}\\*_`#>]|\[\[|\]\]/g, " ").replace(/\s+/g, " ").trim();
const texte = new WeakMap<Lektion, { roh: string; klein: string; begriffe: string }>();
function sammeln(x: unknown, out: string[]) {
  if (typeof x === "string") { if (x.length > 2) out.push(x); }
  else if (Array.isArray(x)) for (const y of x) sammeln(y, out);
  else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (k !== "t" && k !== "id" && k !== "f" && k !== "g" && k !== "regler" && k !== "hilfs" && k !== "farbe") sammeln(v, out);
}
function text(l: Lektion) {
  let t = texte.get(l);
  if (!t) {
    const teile: string[] = [l.ziel ?? ""]; sammeln(l.inhalt, teile);
    const begriffe = l.inhalt.flatMap((b) => (b.t === "begriffe" ? b.liste.map((x) => x[0]) : [])).join(" · ");
    const roh = klar(teile.join(" · "));
    t = { roh, klein: roh.toLowerCase(), begriffe: begriffe.toLowerCase() }; texte.set(l, t);
  }
  return t;
}

/** Lektionen, in denen alle Wörter der Anfrage vorkommen – Titel vor Fachbegriff vor Text */
export function suchen(kurse: Kurs[], anfrage: string, max = 12): Treffer[] {
  const woerter = anfrage.toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
  if (!woerter.length) return [];
  const out: Treffer[] = [];
  for (const k of kurse) for (const c of k.kapitel) for (const l of c.lektionen) {
    const titel = (l.titel + " " + c.titel).toLowerCase(), t = text(l);
    if (!woerter.every((w) => titel.includes(w) || t.klein.includes(w))) continue;
    const rang = woerter.every((w) => l.titel.toLowerCase().includes(w)) ? 0 : woerter.every((w) => titel.includes(w)) ? 1 : woerter.every((w) => t.begriffe.includes(w)) ? 2 : 3;
    const i = t.klein.indexOf(woerter.find((w) => t.klein.includes(w)) ?? "~");
    const von = Math.max(0, i - 50), auszug = i < 0 ? "" : (von ? "… " : "") + t.roh.slice(von, i + 90).trim() + " …";
    out.push({ kid: k.id, lektion: l, kapitel: c.titel, rang, auszug });
  }
  return out.sort((a, b) => a.rang - b.rang).slice(0, max);
}
