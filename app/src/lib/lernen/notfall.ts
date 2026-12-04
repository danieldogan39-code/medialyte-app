// Notfallplan nach Klausurgewicht: Wenn nicht mehr alles bis zu den Klausuren passt – was bringt die meisten Punkte?
//  · Jede Lektion hat einen Ertrag (Klausurpunkte, die an ihr hängen und noch nicht abgesichert sind) und einen Preis (Minuten).
//  · Lektionen bauen aufeinander auf: Wer eine wählt, nimmt die ungelesenen Lektionen davor mit (laut Kursdaten, sonst die
//    Lektion davor im selben Kapitel). Bewertet wird deshalb immer das ganze Paket.
//  · Die freie Lernzeit bis zu jeder Klausur ist begrenzt; ein Teil davon bleibt fürs Wiederholen frei.
//  · Reihenfolge: (0) vorgezogene Kapitel. (1) Über die Bestehensgrenze – unter allen Fächern, die noch darunter liegen, immer das
//    Paket mit den meisten Punkten je Stunde. Reicht die Zeit nicht für alle, kommen so möglichst viele Fächer über die Grenze,
//    statt alle knapp darunter zu bleiben. (2) Puffer: das schwächste Fach bekommt den nächsten Block, bis alle bei der Zielmarke
//    sind. (3) Die übrige Zeit geht dorthin, wo eine Stunde die meisten Punkte bringt.
// Alles andere steht unter „wenn Zeit bleibt“. Ohne Oberfläche, damit es sich testen lässt.
import { ertrag, klausurStand, restMinuten, teileVon } from "./klausur";
import type { Kurs, KursId, KursKopf, Lektion, Stand } from "./typen";

/** stufe: 0 = vorgezogen, 1 = zuerst, 2 = wenn Zeit bleibt */
export type NotEintrag = { kid: KursId; l: Lektion; kapitel: string; kapitelId: string; nr: number; punkte: number; gesamt: number; min: number; dichte: number; stufe: 0 | 1 | 2; gelesen: boolean; teil: string; fragenOffen: number };
/** frei: Lernzeit bis zum Tag vor dieser Klausur (für alle Fächer bis dahin, Reserve schon abgezogen) · bekommt: Minuten, die der Plan diesem Fach gibt · bedarf: Minuten für alles, was noch Punkte bringt
 *  jetzt / mitPlan: abgesicherte Klausurpunkte heute und wenn „zuerst“ sitzt · ohne: offene Lektionen ohne eigene Klausurpunkte (Brückenkurs, Überblick), die keine gewählte Lektion braucht */
export type NotKurs = { kid: KursId; kopf: KursKopf; kurs: Kurs; klausur: number; frei: number; bekommt: number; bedarf: number; jetzt: number; mitPlan: number; max: number; belegt: boolean; zuerst: NotEintrag[]; spaeter: NotEintrag[]; ohne: NotEintrag[] };
export type Notfallplan = { kurse: NotKurs[]; frei: number; nutzbar: number; bedarf: number; reicht: boolean };

/** Bestehensgrenze als Anteil der Punkte – so weit kommt jedes Fach zuerst */
export const BESTEHEN = 0.5;
/** Zielmarke je Fach (von 100 Punkten), bevor Zeit in bessere Noten fließt: Bestehen mit Puffer */
export const ZIEL = 60;
/** Anteil der freien Lernzeit, der für Wiederholungen, Fehler und die Simulation frei bleibt.
 *  Gerechnet wird je Lektion ein Durchgang (lesen und einmal abfragen); bis eine Frage sitzt, braucht es zwei bis drei kurze Runden mehr. */
export const RESERVE = 0.3;
/** Lektionen, die schon im Kalender vorn stehen, bleiben bei knappen Entscheidungen vorn (und umgekehrt) – sonst springt der Plan hin und her */
const TREUE = 1.15;
/** Bei fast gleichem Ertrag gewinnt die Lektion, die im Kurs früher steht (höchstens 8 % Vorsprung) – so bleibt der Plan dort in Kursreihenfolge, wo es keinen echten Unterschied gibt */
const ORDNUNG = 0.08;

export type NotEingabe = {
  kurse: { kopf: KursKopf; kurs: Kurs; klausur: number; frei: number }[];   // frei: Minuten Lernzeit von jetzt bis zum Tag vor der Klausur
  stand: Record<string, Stand>;
  jetzt: number;
  vor?: string[];                     // vorgezogene Kapitel („kurs/kapitel“)
  halten?: Map<string, 1 | 2>;        // Rang, den eine Lektion („kurs/lektion“) im Kalender gerade hat
};
type Posten = NotEintrag & { treue: number; davor: string[]; drin: boolean };

/** Lektionen, die vor dieser dran sein sollten: laut Kursdaten, sonst die Lektion davor im selben Kapitel (ein Lerncheck oder eine Übung gilt nie als Voraussetzung) */
export function voraussetzungen(k: Kurs): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of k.kapitel) {
    let letzte: string | null = null;
    for (const l of c.lektionen) {
      out.set(l.id, l.vor ?? (letzte ? [letzte] : []));
      if (!l.art) letzte = l.id;
    }
  }
  return out;
}

export function notfallplan(ein: NotEingabe): Notfallplan {
  const vor = new Set(ein.vor ?? []);
  const kurse = ein.kurse.filter((x) => x.klausur > ein.jetzt).sort((a, b) => a.klausur - b.klausur).map((x) => {
    const ks = klausurStand(x.kurs, ein.stand), ert = ertrag(x.kurs, ein.stand), davor = voraussetzungen(x.kurs), posten = new Map<string, Posten>();
    const anzahl = x.kurs.kapitel.reduce((n, c) => n + c.lektionen.length, 0);
    let nr = 0;
    for (const c of x.kurs.kapitel) for (const l of c.lektionen) {
      nr++;
      const e = ert.get(l.id)!, min = restMinuten(x.kurs, l, ein.stand), gelesen = !!ein.stand[`gelesen:${x.kopf.id}/${l.id}`];
      if (min <= 0) continue;
      const halt = ein.halten?.get(`${x.kopf.id}/${l.id}`);
      posten.set(l.id, { kid: x.kopf.id, l, kapitel: c.titel, kapitelId: c.id, nr, punkte: e.offen, gesamt: e.gesamt, min, dichte: (e.offen / min) * 60, stufe: 2, gelesen, teil: e.teile[0]?.titel ?? "", fragenOffen: e.fragenOffen,
        treue: (halt === 1 ? TREUE : halt === 2 ? 1 / TREUE : 1) * (1 + ORDNUNG * (1 - nr / anzahl)), davor: gelesen ? [] : davor.get(l.id) ?? [], drin: false });
    }
    const k: NotKurs = { kid: x.kopf.id, kopf: x.kopf, kurs: x.kurs, klausur: x.klausur, frei: Math.floor(x.frei * (1 - RESERVE)), bekommt: 0, bedarf: [...posten.values()].filter((p) => p.punkte >= 0.005).reduce((n, p) => n + p.min, 0),
      jetzt: ks.punkte, mitPlan: ks.punkte, max: ks.max, belegt: teileVon(x.kurs).sicher, zuerst: [], spaeter: [], ohne: [] };
    return { k, posten };
  });

  /** Das Paket zu einer Lektion: sie selbst und alles Ungelesene, das davor dran sein muss und noch nicht gewählt ist */
  const paket = (posten: Map<string, Posten>, p: Posten): Posten[] => {
    const out: Posten[] = [], gesehen = new Set<string>(), offen = [p];
    while (offen.length) { const x = offen.pop()!; if (gesehen.has(x.l.id)) continue; gesehen.add(x.l.id); out.push(x); for (const id of x.davor) { const v = posten.get(id); if (v && !v.drin && !v.gelesen) offen.push(v); } }
    return out;
  };
  const wert = (pk: Posten[], treue: number) => { const min = pk.reduce((n, x) => n + x.min, 0); return min ? (pk.reduce((n, x) => n + x.punkte, 0) / min) * treue : 0; };
  // Passt ein Paket noch hinein? Bis zu jeder Klausur darf die Summe der gewählten Lektionen aller bis dahin geprüften Fächer die freie Zeit nicht übersteigen.
  const passt = (k: NotKurs, min: number) => { let s = 0; for (const x of kurse) { s += x.k.bekommt + (x.k === k ? min : 0); if (x.k.klausur >= k.klausur && s > x.k.frei + 1e-6) return false; } return true; };
  const nimm = (k: NotKurs, pk: Posten[], stufe: 0 | 1) => { for (const p of pk) { p.drin = true; p.stufe = stufe; k.bekommt += p.min; k.mitPlan += p.punkte; } };
  /** das ergiebigste Paket eines Fachs, das noch passt */
  const bestes = (x: (typeof kurse)[number]) => {
    let best: { pk: Posten[]; w: number } | null = null;
    for (const p of x.posten.values()) {
      if (p.drin || p.punkte < 0.005) continue;
      const pk = paket(x.posten, p), w = wert(pk, p.treue);
      if (w > (best?.w ?? 0) && passt(x.k, pk.reduce((n, y) => n + y.min, 0))) best = { pk, w };
    }
    return best;
  };

  // 0. vorgezogene Kapitel, in Kursreihenfolge
  for (const x of kurse) for (const p of [...x.posten.values()].sort((a, b) => a.nr - b.nr)) {
    if (p.drin || !vor.has(`${x.k.kid}/${p.kapitelId}`)) continue;
    const pk = paket(x.posten, p); if (passt(x.k, pk.reduce((n, y) => n + y.min, 0))) nimm(x.k, pk, 0);
  }
  // 1. über die Bestehensgrenze: unter allen Fächern, die noch darunter liegen, immer das ergiebigste Paket
  for (;;) {
    const b = kurse.filter((x) => x.k.mitPlan < BESTEHEN * x.k.max).map((x) => ({ x, b: bestes(x) })).filter((y) => y.b).sort((a, c) => c.b!.w - a.b!.w)[0];
    if (!b) break;
    nimm(b.x.k, b.b!.pk, 1);
  }
  // 2. Puffer bis zur Zielmarke: immer das Fach, das am weitesten zurückliegt, bekommt sein ergiebigstes Paket
  const ziel = (k: NotKurs) => (ZIEL / 100) * k.max, dabei = new Set(kurse.filter((x) => x.k.mitPlan < ziel(x.k)));
  while (dabei.size) {
    const x = [...dabei].sort((a, b) => a.k.mitPlan / a.k.max - b.k.mitPlan / b.k.max)[0], b = bestes(x);
    if (!b) { dabei.delete(x); continue; }
    nimm(x.k, b.pk, 1);
    if (x.k.mitPlan >= ziel(x.k)) dabei.delete(x);
  }
  // 3. die übrige Zeit dorthin, wo eine Stunde die meisten Punkte bringt
  for (;;) {
    const b = kurse.map((x) => ({ x, b: bestes(x) })).filter((y) => y.b).sort((a, c) => c.b!.w - a.b!.w)[0];
    if (!b) break;
    nimm(b.x.k, b.b!.pk, 1);
  }

  for (const { k, posten } of kurse) {
    const alle = [...posten.values()].map(({ treue: _t, davor: _d, drin, ...e }) => ({ e: e as NotEintrag, drin }));
    k.zuerst = alle.filter((y) => y.drin).map((y) => y.e).sort((a, b) => a.stufe - b.stufe || a.nr - b.nr);
    k.spaeter = alle.filter((y) => !y.drin && y.e.punkte >= 0.005).map((y) => y.e).sort((a, b) => a.nr - b.nr);
    k.ohne = alle.filter((y) => !y.drin && y.e.punkte < 0.005 && !y.e.gelesen).map((y) => y.e).sort((a, b) => a.nr - b.nr);
  }
  const letzte = ein.kurse.filter((x) => x.klausur > ein.jetzt).reduce((n, x) => Math.max(n, x.frei), 0), bedarf = kurse.reduce((n, x) => n + x.k.bedarf, 0);
  return { kurse: kurse.map((x) => x.k), frei: letzte, nutzbar: Math.floor(letzte * (1 - RESERVE)), bedarf, reicht: kurse.every((x) => !x.k.spaeter.length) };
}
