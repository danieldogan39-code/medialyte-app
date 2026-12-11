// Notfallplan nach Klausurgewicht: Wenn nicht mehr alles bis zu den Klausuren passt – was bringt die meisten Punkte?
//  · Jede Lektion hat einen Ertrag (Klausurpunkte, die an ihr hängen und noch nicht abgesichert sind) und einen Preis (Minuten).
//  · Lektionen bauen aufeinander auf: Wer eine wählt, nimmt die ungelesenen Lektionen davor mit (laut Kursdaten, sonst die
//    Lektion davor im selben Kapitel). Bewertet wird deshalb immer das ganze Paket.
//  · Die freie Lernzeit bis zu jeder Klausur ist begrenzt; ein Teil davon bleibt fürs Wiederholen frei.
//  · Reihenfolge: (0) vorgezogene Kapitel (dazu immer die Kernideen, siehe zusatz.ts). (1) Über die Bestehensgrenze – unter allen Fächern, die noch darunter liegen, immer das
//    Paket mit den meisten Punkten je Stunde. Reicht die Zeit nicht für alle, kommen so möglichst viele Fächer über die Grenze,
//    statt alle knapp darunter zu bleiben. (2) Puffer: das schwächste Fach bekommt den nächsten Block, bis alle bei der Zielmarke
//    sind. (3) Die übrige Zeit geht dorthin, wo eine Stunde die meisten Punkte bringt.
//  · In Schritt 1 kommt immer das Fach dran, das am wenigsten Zeit bis zur Grenze braucht. Schafft ein Fach sie auch mit der ganzen
//    übrigen Zeit nicht, bekommen erst die anderen ihren Puffer und dieses Fach den Rest (NotKurs.hinten). Sonst fräße es den Puffer
//    der anderen auf, ohne selbst zu bestehen – und „genau 50 Punkte, wenn alles sitzt“ ist kein sicheres Bestehen.
//    Welches Fach zurücksteht, kann man auch selbst festlegen (NotEingabe.hinten) – oder keines zurückstellen.
// Alles andere steht unter „wenn Zeit bleibt“. Ohne Oberfläche, damit es sich testen lässt.
import { ertrag, klausurStand, restMinuten, sitzt, teileVon } from "./klausur";
import type { Kurs, KursId, KursKopf, Lektion, Stand } from "./typen";

/** stufe: 0 = vorgezogen, 1 = zuerst, 2 = wenn Zeit bleibt */
export type NotEintrag = { kid: KursId; l: Lektion; kapitel: string; kapitelId: string; nr: number; punkte: number; gesamt: number; min: number; dichte: number; stufe: 0 | 1 | 2; gelesen: boolean; teil: string; fragenOffen: number };
/** frei: Lernzeit bis zum Tag vor dieser Klausur (für alle Fächer bis dahin, Reserve schon abgezogen) · bekommt: Minuten, die der Plan diesem Fach gibt · bedarf: Minuten für alles, was noch Punkte bringt
 *  jetzt / mitPlan: abgesicherte Klausurpunkte heute und wenn „zuerst“ sitzt · ohne: offene Lektionen ohne eigene Klausurpunkte (Brückenkurs, Überblick), die keine gewählte Lektion braucht
 *  hinten: Das Fach schafft die Bestehensgrenze in der freien Zeit nicht – die anderen Fächer wurden zuerst mit Puffer abgesichert, es bekommt den Rest */
export type NotKurs = { kid: KursId; kopf: KursKopf; kurs: Kurs; klausur: number; frei: number; bekommt: number; bedarf: number; jetzt: number; mitPlan: number; max: number; belegt: boolean; hinten: boolean; zuerst: NotEintrag[]; spaeter: NotEintrag[]; ohne: NotEintrag[] };
export type Notfallplan = { kurse: NotKurs[]; frei: number; nutzbar: number; bedarf: number; reicht: boolean };

/** Bestehensgrenze als Anteil der Punkte – so weit kommt jedes Fach zuerst */
export const BESTEHEN = 0.5;
/** Beständigkeit: Ein Fach, das beim letzten Ordnen des Kalenders vorn stand, bleibt vorn, solange es wenigstens so nah an die
 *  Bestehensgrenze kommt (Anteil der Grenze) – sonst spränge der Plan an dieser Kante bei jeder kleinen Verschiebung hin und her. */
export const NAH = 0.9;
/** Zielmarke je Fach (von 100 Punkten), bevor Zeit in bessere Noten fließt: Bestehen mit Puffer */
export const ZIEL = 60;
/** Anteil der freien Lernzeit, der für Wiederholungen, Fehler und die Simulation frei bleibt.
 *  Gerechnet wird je Lektion ein Durchgang (lesen und einmal abfragen); bis eine Frage sitzt, braucht es zwei bis drei kurze Runden mehr. */
export const RESERVE = 0.3;
/** Kernideen zählen vorsichtig: Eine Kernidee, die sitzt, sichert diesen Anteil der Klausurpunkte, die sie laut Klausurkarte aufschließt
 *  (kern.punkte). Den Rest holen die Lektionen dahinter – deshalb zählen auch ihre Punkte weiter, gedeckelt bei der Höchstpunktzahl. */
export const KERN = 0.6;
/** Lektionen, die schon im Kalender vorn stehen, bleiben bei knappen Entscheidungen vorn (und umgekehrt) – sonst springt der Plan hin und her */
const TREUE = 1.15;
/** Bei fast gleichem Ertrag gewinnt die Lektion, die im Kurs früher steht (höchstens 8 % Vorsprung) – so bleibt der Plan dort in Kursreihenfolge, wo es keinen echten Unterschied gibt */
const ORDNUNG = 0.08;

export type NotEingabe = {
  kurse: { kopf: KursKopf; kurs: Kurs; klausur: number; frei: number }[];   // frei: Minuten Lernzeit von jetzt bis zum Tag vor der Klausur
  stand: Record<string, Stand>;
  jetzt: number;
  vor?: string[];                     // vorgezogene Kapitel („kurs/kapitel“)
  /** Gilt das Vorziehen nur bis zu einem Tag (Zwischenziel): bis = dieser Zeitpunkt, frei = Minuten Lernzeit bis dahin. Mehr wird nicht
   *  vorgezogen, und diese Lernzeit fehlt dann allen Fächern, deren Klausur danach liegt. */
  vorBis?: Map<string, { bis: number; frei: number }>;
  halten?: Map<string, 1 | 2>;        // Rang, den eine Lektion („kurs/lektion“) im Kalender gerade hat
  /** Reicht die Zeit nicht für alle Fächer: welches zurücksteht. Ohne Angabe das, das am längsten bis zur Bestehensgrenze braucht;
   *  "keins" = alle gleich behandeln (jedes so weit wie möglich an die Grenze, Puffer erst danach). */
  hinten?: KursId | "keins";
  /** Der Kalender ist schon nach dem Notfallplan geordnet: welche Fächer dabei zurückstanden. Daran hält die Rechnung fest (siehe NAH) –
   *  ohne Angabe wird frisch gerechnet. */
  zuletztHinten?: KursId[];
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

/** Punkte einer Kernidee im Notfallplan: gesamt = KERN · kern.punkte, offen = was davon nach dem Lernstand ihrer Fragen noch nicht sitzt */
export function kernPunkte(k: Kurs, l: Lektion, stand: Record<string, Stand>) {
  const gesamt = KERN * (l.kern?.punkte ?? 0), wert = l.fragen.length ? l.fragen.reduce((n, f) => n + sitzt(stand[`${k.id}/${l.id}/${f.id}`]), 0) / l.fragen.length : 0;
  return { gesamt, offen: gesamt * (1 - wert) };
}

export function notfallplan(ein: NotEingabe): Notfallplan {
  const vor = new Set(ein.vor ?? []);
  const kurse = ein.kurse.filter((x) => x.klausur > ein.jetzt).sort((a, b) => a.klausur - b.klausur).map((x) => {
    const ks = klausurStand(x.kurs, ein.stand), ert = ertrag(x.kurs, ein.stand), davor = voraussetzungen(x.kurs), posten = new Map<string, Posten>();
    const anzahl = x.kurs.kapitel.reduce((n, c) => n + c.lektionen.length, 0);
    let nr = 0, kernJetzt = 0;
    for (const c of x.kurs.kapitel) for (const l of c.lektionen) {
      nr++;
      const e0 = ert.get(l.id)!, min = restMinuten(x.kurs, l, ein.stand), gelesen = !!ein.stand[`gelesen:${x.kopf.id}/${l.id}`];
      // Kernidee: ihre Punkte laut Klausurkarte, vorsichtig gewichtet, offen nach dem Lernstand ihrer Fragen
      const kp = l.art === "kern" ? kernPunkte(x.kurs, l, ein.stand) : null, e = kp ? { ...e0, gesamt: kp.gesamt, offen: kp.offen } : e0;
      if (kp) kernJetzt += kp.gesamt - kp.offen;
      if (min <= 0) continue;
      const halt = ein.halten?.get(`${x.kopf.id}/${l.id}`);
      posten.set(l.id, { kid: x.kopf.id, l, kapitel: c.titel, kapitelId: c.id, nr, punkte: e.offen, gesamt: e.gesamt, min, dichte: (e.offen / min) * 60, stufe: 2, gelesen, teil: e.teile[0]?.titel ?? "", fragenOffen: e.fragenOffen,
        treue: (halt === 1 ? TREUE : halt === 2 ? 1 / TREUE : 1) * (1 + ORDNUNG * (1 - nr / anzahl)), davor: gelesen ? [] : davor.get(l.id) ?? [], drin: false });
    }
    const k: NotKurs = { kid: x.kopf.id, kopf: x.kopf, kurs: x.kurs, klausur: x.klausur, frei: Math.floor(x.frei * (1 - RESERVE)), bekommt: 0, bedarf: [...posten.values()].filter((p) => p.punkte >= 0.005 || p.l.art === "kern").reduce((n, p) => n + p.min, 0),
      jetzt: Math.min(ks.max, ks.punkte + kernJetzt), mitPlan: Math.min(ks.max, ks.punkte + kernJetzt), max: ks.max, belegt: teileVon(x.kurs).sicher, hinten: false, zuerst: [], spaeter: [], ohne: [] };
    return { k, posten, frueh: [] as { bis: number; min: number }[] };   // frueh: Minuten, die vor einem Zwischenziel liegen müssen
  });

  /** Das Paket zu einer Lektion: sie selbst und alles Ungelesene, das davor dran sein muss und noch nicht gewählt ist */
  const paket = (posten: Map<string, Posten>, p: Posten): Posten[] => {
    const out: Posten[] = [], gesehen = new Set<string>(), offen = [p];
    while (offen.length) { const x = offen.pop()!; if (gesehen.has(x.l.id)) continue; gesehen.add(x.l.id); out.push(x); for (const id of x.davor) { const v = posten.get(id); if (v && !v.drin && !v.gelesen) offen.push(v); } }
    return out;
  };
  const wert = (pk: Posten[], treue: number) => { const min = pk.reduce((n, x) => n + x.min, 0); return min ? (pk.reduce((n, x) => n + x.punkte, 0) / min) * treue : 0; };
  // Passt ein Paket noch hinein? Bis zu jeder Klausur darf die Summe der gewählten Lektionen aller bis dahin geprüften Fächer die freie Zeit
  // nicht übersteigen. Dazu zählt, was ein späteres Fach für ein Zwischenziel schon vorher braucht (bis = Tag des Zwischenziels bei so einem Paket).
  const passt = (k: NotKurs, min: number, bis?: number) => {
    let s = 0;
    for (const x of kurse) {
      s += x.k.bekommt + (x.k === k ? min : 0);
      let davor = 0;
      for (const y of kurse) if (y.k.klausur > x.k.klausur) { for (const f of y.frueh) if (f.bis <= x.k.klausur) davor += f.min; if (y.k === k && bis != null && bis <= x.k.klausur) davor += min; }
      if ((x.k.klausur >= k.klausur || (bis != null && bis <= x.k.klausur)) && s + davor > x.k.frei + 1e-6) return false;
    }
    return true;
  };
  const nimm = (k: NotKurs, pk: Posten[], stufe: 0 | 1) => { for (const p of pk) { p.drin = true; p.stufe = stufe; k.bekommt += p.min; k.mitPlan = Math.min(k.max, k.mitPlan + p.punkte); } };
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

  // 0. vorgezogene Kapitel, in Kursreihenfolge. Gilt das Vorziehen nur bis zu einem Tag (Zwischenziel, z. B. ein Bonustest), dann nur
  //    so viel, wie bis dahin zu schaffen ist – der Rest des Kapitels bleibt in der normalen Reihenfolge. (Hier zählt die ganze freie
  //    Zeit, ohne Reserve: Für einen Test in zwei Tagen wiederholt man nicht erst nächste Woche.)
  let vorMin = 0; const voll = new Set<string>();
  for (const x of kurse) for (const p of [...x.posten.values()].sort((a, b) => a.nr - b.nr)) {
    const kap = `${x.k.kid}/${p.kapitelId}`;
    if (p.drin || !vor.has(kap) || voll.has(kap)) continue;
    const pk = paket(x.posten, p), min = pk.reduce((n, y) => n + y.min, 0), ende = ein.vorBis?.get(kap);
    if (ende && vorMin >= ende.frei) { voll.add(kap); continue; }   // so viel, wie bis dahin Lernzeit frei ist (das letzte Paket darf überstehen)
    if (passt(x.k, min, ende?.bis)) { nimm(x.k, pk, 0); vorMin += min; if (ende) x.frueh.push({ bis: ende.bis, min }); }
  }
  type Fach = (typeof kurse)[number];
  const unter = (x: Fach) => x.k.mitPlan < BESTEHEN * x.k.max, ziel = (k: NotKurs) => (ZIEL / 100) * k.max;
  /** über die Bestehensgrenze: unter den Fächern der Menge, die noch darunter liegen, immer das ergiebigste Paket */
  const bestehen = (menge: Fach[]) => {
    for (;;) {
      const b = menge.filter(unter).map((x) => ({ x, b: bestes(x) })).filter((y) => y.b).sort((a, c) => c.b!.w - a.b!.w)[0];
      if (!b) break;
      nimm(b.x.k, b.b!.pk, 1);
    }
  };
  /** Puffer bis zur Zielmarke: immer das Fach der Menge, das am weitesten zurückliegt, bekommt sein ergiebigstes Paket */
  const puffer = (menge: Fach[]) => {
    const dabei = new Set(menge.filter((x) => x.k.mitPlan < ziel(x.k)));
    while (dabei.size) {
      const x = [...dabei].sort((a, b) => a.k.mitPlan / a.k.max - b.k.mitPlan / b.k.max)[0], b = bestes(x);
      if (!b) { dabei.delete(x); continue; }
      nimm(x.k, b.pk, 1);
      if (x.k.mitPlan >= ziel(x.k)) dabei.delete(x);
    }
  };
  // Probieren und zurücknehmen: Für Schritt 1 wird je Fach erst gerechnet, was es bis zur Grenze kostet
  type Merk = { bekommt: number; mitPlan: number; drin: [Posten, 0 | 1 | 2][] }[];
  const sichern = (): Merk => kurse.map((x) => ({ bekommt: x.k.bekommt, mitPlan: x.k.mitPlan, drin: [...x.posten.values()].filter((p) => p.drin).map((p) => [p, p.stufe] as [Posten, 0 | 1 | 2]) }));
  const laden = (m: Merk) => kurse.forEach((x, i) => { x.k.bekommt = m[i].bekommt; x.k.mitPlan = m[i].mitPlan; for (const p of x.posten.values()) { p.drin = false; p.stufe = 2; } for (const [p, st] of m[i].drin) { p.drin = true; p.stufe = st; } });
  /** ein Fach über die Bestehensgrenze bringen (immer sein ergiebigstes Paket); false, wenn die Zeit dafür nicht reicht */
  const bisGrenze = (x: Fach) => { while (unter(x)) { const b = bestes(x); if (!b) return false; nimm(x.k, b.pk, 1); } return true; };

  // 1. über die Bestehensgrenze: immer das Fach, das am wenigsten Zeit dafür braucht – so bestehen mit der vorhandenen Zeit möglichst
  //    viele Fächer. Was die Grenze auch mit der ganzen übrigen Zeit nicht schafft, kommt nach hinten.
  //    Von Hand zurückgestellt (ein.hinten): Dieses Fach nimmt an der Auswahl nicht teil.
  const fest = ein.hinten && ein.hinten !== "keins" ? kurse.find((x) => x.k.kid === ein.hinten && unter(x)) : undefined;
  //    Beständigkeit, wenn der Kalender schon nach dem Notfallplan geordnet ist: Was dabei vorn stand, bleibt vorn, solange es die Grenze
  //    wenigstens fast schafft; was zurückstand, kommt nur wieder nach vorn, wenn es die Grenze ganz schafft.
  const war = ein.zuletztHinten ? new Set<string>(ein.zuletztHinten) : null;
  const vorn = kurse.filter((x) => !unter(x)); let offen = kurse.filter((x) => unter(x) && x !== fest);
  //    Je Aufruf: erst alle, die die Grenze ganz schaffen (das billigste zuerst); dann – wenn knapp erlaubt ist – die, die knapp davor landen (das nächste zuerst).
  const waehlen = (kandidaten: Fach[], knapp: boolean) => {
    let rest = kandidaten;
    while (rest.length) {
      const merk = sichern(); let best: { x: Fach; min: number; ganz: boolean; stand: number } | null = null;
      for (const x of rest) {
        const vorher = x.k.bekommt, ganz = bisGrenze(x), min = x.k.bekommt - vorher, stand = x.k.mitPlan / x.k.max; laden(merk);
        if (!ganz && !(knapp && stand >= NAH * BESTEHEN)) continue;
        if (!best || (ganz && !best.ganz) || (ganz === best.ganz && (ganz ? min < best.min : stand > best.stand))) best = { x, min, ganz, stand };
      }
      if (!best) break;
      const gewaehlt = best.x; bisGrenze(gewaehlt); vorn.push(gewaehlt); rest = rest.filter((x) => x !== gewaehlt); offen = offen.filter((x) => x !== gewaehlt);
    }
  };
  if (war) waehlen(offen.filter((x) => !war.has(x.k.kid)), true);
  waehlen(offen, false);
  const hinten = fest ? [fest, ...offen] : offen;
  // 2. Puffer bis zur Zielmarke – erst für die Fächer, die bestehen können; die anderen bekommen danach, was übrig ist
  //    (unter ihnen immer das ergiebigste Paket). „keins“: Niemand steht zurück – erst jedes Fach so weit wie möglich an die Grenze.
  if (ein.hinten === "keins") bestehen(hinten);
  else { puffer(vorn); bestehen(hinten); for (const x of hinten) x.k.hinten = vorn.length > 0 && unter(x); }
  puffer(kurse);
  // 3. die übrige Zeit dorthin, wo eine Stunde die meisten Punkte bringt
  for (;;) {
    const b = kurse.map((x) => ({ x, b: bestes(x) })).filter((y) => y.b).sort((a, c) => c.b!.w - a.b!.w)[0];
    if (!b) break;
    nimm(b.x.k, b.b!.pk, 1);
  }

  for (const { k, posten } of kurse) {
    const alle = [...posten.values()].map(({ treue: _t, davor: _d, drin, ...e }) => ({ e: e as NotEintrag, drin }));
    k.zuerst = alle.filter((y) => y.drin).map((y) => y.e).sort((a, b) => a.stufe - b.stufe || a.nr - b.nr);
    // Kernideen tragen selbst keine Klausurpunkte (die hängen an den Lektionen, die sie verdichten) – passen sie nicht mehr, gehören sie trotzdem zu „wenn Zeit bleibt“
    const kern = (e: NotEintrag) => e.l.art === "kern";
    k.spaeter = alle.filter((y) => !y.drin && (y.e.punkte >= 0.005 || kern(y.e))).map((y) => y.e).sort((a, b) => a.nr - b.nr);
    k.ohne = alle.filter((y) => !y.drin && y.e.punkte < 0.005 && !kern(y.e) && !y.e.gelesen).map((y) => y.e).sort((a, b) => a.nr - b.nr);
  }
  const letzte = ein.kurse.filter((x) => x.klausur > ein.jetzt).reduce((n, x) => Math.max(n, x.frei), 0), bedarf = kurse.reduce((n, x) => n + x.k.bedarf, 0);
  return { kurse: kurse.map((x) => x.k), frei: letzte, nutzbar: Math.floor(letzte * (1 - RESERVE)), bedarf, reicht: kurse.every((x) => !x.k.spaeter.length) };
}
