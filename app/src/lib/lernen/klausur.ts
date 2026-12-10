// Klausurgewicht: Welcher Teil der Klausur bringt wie viele Punkte – und wie viel davon ist schon abgesichert?
// Grundlage ist der Aufbau der Klausur aus den Kursdaten (kurs.teile, z. B. aus einer Übungs- oder Probeklausur).
// Fehlt er, wird nach Stoffumfang je Kapitel geschätzt – das steht dann auch so in der Anzeige.
// Jede Frage zählt mit einem Gewicht zu ihrem Klausurteil. „Abgesichert“ ist sie wie überall in der App nach ihrem
// Kasten (Kasten 4 = voll). Ohne Oberfläche, damit es sich testen lässt.
import type { Frage, Klausurteil, Kurs, Lektion, Stand } from "./typen";

export type TeilInfo = { teile: Klausurteil[]; sicher: boolean; quelle: string; summe: number };
/** Eine Frage in einem Klausurteil: punkte = ihr Anteil an den Punkten dieses Teils */
export type Gewicht = { l: Lektion; f: Frage; schluessel: string; teil: string; w: number; punkte: number };
export type LektionErtrag = { l: Lektion; gesamt: number; offen: number; fragen: number; fragenOffen: number; teile: { id: string; titel: string; offen: number; gesamt: number }[] };
export type TeilStand = { teil: Klausurteil; wert: number; abgesichert: number; fragen: number; sicher: number; neu: number; min: number; lektionen: { l: Lektion; offen: number; gesamt: number }[] };
export type KlausurStand = { info: TeilInfo; teile: TeilStand[]; punkte: number; max: number };

/** Zeit für eine Lektion im Plan: Lesen + Abfrage (etwa 35 Sekunden je Frage), auf 5 Minuten gerundet.
 *  Tabellen zum Selbstausfüllen zählen nicht mit: Sie sind zusätzliches Praxis-Training. */
export const lektionsDauer = (l: Lektion) => Math.max(15, Math.ceil((l.dauer_min + l.fragen.filter((f) => f.typ !== "tabelle").length * 0.6) / 5) * 5);
/** wie sicher eine Frage sitzt (0–1) */
export const sitzt = (s: Stand | undefined) => Math.min(1, (s?.box ?? 0) / 4);

const kapTitel = (t: string) => t.replace(/^\d+\s*[·.:–-]?\s+/, "").replace(/\s*\((Einheit|Einheiten|Modul|Module)[^)]*\)/, "").replace(/\s+[–-]\s+mit .*$/, "");
const infoCache = new WeakMap<Kurs, TeilInfo>(), gewichtCache = new WeakMap<Kurs, Gewicht[]>();

/** Aufbau der Klausur: aus den Kursdaten oder – solange er dort fehlt – geschätzt nach dem Stoffumfang der Kapitel */
export function teileVon(k: Kurs): TeilInfo {
  let i = infoCache.get(k); if (i) return i;
  if (k.teile?.length) {
    i = { teile: k.teile, sicher: k.teileSicher !== false, quelle: k.teileQuelle ?? "", summe: k.teile.reduce((n, t) => n + t.punkte, 0) };
  } else {
    // Schätzung: jedes Kapitel so schwer, wie es Fragen hat (freiwillige Übungen und Kernideen zählen nicht doppelt – ihr Stoff steckt in den anderen Kapiteln)
    const kap = k.kapitel.map((c) => ({ c, n: c.lektionen.filter((l) => l.art !== "uebung" && l.art !== "kern").reduce((n, l) => n + l.fragen.length, 0) })).filter((x) => x.n > 0);
    const alle = kap.reduce((n, x) => n + x.n, 0) || 1;
    i = { teile: kap.map((x) => ({ id: x.c.id, titel: kapTitel(x.c.titel), punkte: Math.round((x.n / alle) * 1000) / 10 })), sicher: false, summe: 100,
      quelle: "Geschätzt nach dem Stoffumfang der Kapitel – der Punkteaufbau der Klausur ist für dieses Fach noch nicht hinterlegt." };
  }
  infoCache.set(k, i); return i;
}

/** Alle Fragen mit Klausurteil und Punkteanteil.
 *  Mit hinterlegtem Aufbau sagt lektion.teil, wie schwer die ganze Lektion in einem Klausurteil wiegt; dieses Gewicht verteilt sich
 *  gleichmäßig auf ihre Fragen (eine Lektion mit vielen Fragen wiegt dadurch nicht mehr als eine mit wenigen). Eine Frage mit eigenem
 *  frage.teil zählt nur dort, alle anderen zählen in jedem Teil ihrer Lektion. */
export function gewichte(k: Kurs): Gewicht[] {
  let g = gewichtCache.get(k); if (g) return g;
  const info = teileVon(k), ids = new Set(info.teile.map((t) => t.id)), eigen = !!k.teile?.length;
  const roh: Omit<Gewicht, "punkte">[] = [];
  for (const c of k.kapitel) for (const l of c.lektionen) {
    // Kernideen verdichten Stoff, der in den anderen Lektionen schon zählt – sie zählen nie noch einmal (sonst doppelt)
    if (l.art === "kern") continue;
    if (!eigen) {
      // ohne hinterlegten Aufbau gehört die Lektion zu ihrem Kapitel, jede Frage zählt gleich; freiwillige Übungen zählen nicht doppelt
      if (ids.has(c.id) && l.art !== "uebung") for (const f of l.fragen) roh.push({ l, f, schluessel: `${k.id}/${l.id}/${f.id}`, teil: c.id, w: 1 });
      continue;
    }
    // Lektionen ohne Zuordnung zählen nicht zur Klausur (z. B. „So ist die Klausur aufgebaut“)
    for (const [teil, gesamt] of Object.entries(l.teil ?? {})) {
      if (!ids.has(teil) || !(gesamt > 0)) continue;
      // Das Gewicht der Lektion verteilt sich auf ihre Fragen – gleichmäßig, außer eine Frage wiegt ausdrücklich mehr (z. B. Altklausur)
      const dazu = l.fragen.filter((f) => (f.teil ? f.teil === teil : true)), summe = dazu.reduce((n, f) => n + (f.gewicht && f.gewicht > 0 ? f.gewicht : 1), 0);
      for (const f of dazu) roh.push({ l, f, schluessel: `${k.id}/${l.id}/${f.id}`, teil, w: (gesamt * (f.gewicht && f.gewicht > 0 ? f.gewicht : 1)) / summe });
    }
  }
  const summe = new Map<string, number>(); for (const x of roh) summe.set(x.teil, (summe.get(x.teil) ?? 0) + x.w);
  const p = new Map(info.teile.map((t) => [t.id, t.punkte]));
  g = roh.map((x) => ({ ...x, punkte: (p.get(x.teil)! * x.w) / summe.get(x.teil)! }));
  gewichtCache.set(k, g); return g;
}

/** Was eine Lektion noch kostet: ungelesen die ganze Lernzeit, gelesen nur noch die Abfrage der offenen Fragen */
export function restMinuten(k: Kurs, l: Lektion, stand: Record<string, Stand>): number {
  if (!stand[`gelesen:${k.id}/${l.id}`]) return lektionsDauer(l);
  const offen = l.fragen.filter((f) => (stand[`${k.id}/${l.id}/${f.id}`]?.box ?? 0) < 4).length;
  return offen ? Math.max(5, Math.ceil((offen * 0.7) / 5) * 5) : 0;
}

/** Je Lektion: wie viele Klausurpunkte an ihr hängen und wie viele davon noch offen sind */
export function ertrag(k: Kurs, stand: Record<string, Stand>): Map<string, LektionErtrag> {
  const titel = new Map(teileVon(k).teile.map((t) => [t.id, t.titel])), out = new Map<string, LektionErtrag>();
  for (const c of k.kapitel) for (const l of c.lektionen) out.set(l.id, { l, gesamt: 0, offen: 0, fragen: l.fragen.length, fragenOffen: l.fragen.filter((f) => (stand[`${k.id}/${l.id}/${f.id}`]?.box ?? 0) < 4).length, teile: [] });
  for (const g of gewichte(k)) {
    const e = out.get(g.l.id)!, offen = g.punkte * (1 - sitzt(stand[g.schluessel]));
    e.gesamt += g.punkte; e.offen += offen;
    let t = e.teile.find((x) => x.id === g.teil); if (!t) e.teile.push((t = { id: g.teil, titel: titel.get(g.teil) ?? g.teil, offen: 0, gesamt: 0 }));
    t.offen += offen; t.gesamt += g.punkte;
  }
  for (const e of out.values()) e.teile.sort((a, b) => b.gesamt - a.gesamt);
  return out;
}

/** Stand je Klausurteil: Anteil sicher, abgesicherte Punkte, was noch zu holen ist und wie lange das dauert */
export function klausurStand(k: Kurs, stand: Record<string, Stand>): KlausurStand {
  const info = teileVon(k), je = new Map<string, Gewicht[]>(info.teile.map((t) => [t.id, []]));
  for (const g of gewichte(k)) je.get(g.teil)?.push(g);
  const ert = ertrag(k, stand);
  const teile = info.teile.map((teil): TeilStand => {
    const g = je.get(teil.id)!, w = g.reduce((n, x) => n + x.w, 0);
    const wert = w ? g.reduce((n, x) => n + x.w * sitzt(stand[x.schluessel]), 0) / w : 0;
    const lek = new Map<string, { l: Lektion; offen: number; gesamt: number }>();
    for (const x of g) { const e = lek.get(x.l.id) ?? { l: x.l, offen: 0, gesamt: 0 }; e.gesamt += x.punkte; e.offen += x.punkte * (1 - sitzt(stand[x.schluessel])); lek.set(x.l.id, e); }
    // Zeit: die Restzeit jeder Lektion anteilig – so viel, wie von ihren offenen Punkten auf diesen Teil entfällt
    let min = 0;
    for (const e of lek.values()) { const ganz = ert.get(e.l.id)!; if (ganz.offen > 1e-9) min += restMinuten(k, e.l, stand) * (e.offen / ganz.offen); }
    return { teil, wert, abgesichert: teil.punkte * wert, fragen: g.length, sicher: g.filter((x) => (stand[x.schluessel]?.box ?? 0) >= 4).length, neu: g.filter((x) => !stand[x.schluessel]).length, min,
      lektionen: [...lek.values()].sort((a, b) => b.offen - a.offen) };
  });
  return { info, teile, punkte: teile.reduce((n, t) => n + t.abgesichert, 0), max: info.summe };
}

/** „12,5“ – Punkte mit höchstens einer Nachkommastelle */
export const pkt = (n: number) => (Math.round(n * 10) / 10).toLocaleString("de-DE", { maximumFractionDigits: 1 });
