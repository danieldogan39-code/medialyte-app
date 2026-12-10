// Zusatz zu den Kursen aus einer eigenen Datei (organizer/<user>/lernen/kernideen.json): Kernideen (80/20) und weitere Kapitel.
// Die Kursdateien bleiben, wie sie sind; beim Laden wird der Zusatz eingemischt: die Kernideen als erstes Kapitel, weitere Kapitel
// (z. B. eine Übungsklausur) hinten, Fachwörter und Marken-Legenden dazu – bei Gleichem gewinnt der Kurs.
// Dazu die Helfer der Sparte „Kernideen“: Stand je Kernidee, Klausurkarte, Lektionen zum Vertiefen. Ohne Oberfläche, damit es sich testen lässt.
import { beherrschung } from "./pruefen";
import { KURSE, type Fachwort, type Kapitel, type KernKarte, type Kurs, type KursId, type Lektion, type Stand, type Zusatz, type ZusatzKurs } from "./typen";

/** Kapitel-ID der Kernideen (ist sie im Kurs schon vergeben, bekommt das Kapitel eine freie Variante) */
export const KERN_KAPITEL = "kern";
/** ab diesem Anteil sicherer Fragen gilt eine Kernidee als „sitzt“ (wie ein fertiger Knoten im Lernpfad) */
export const SITZT = 0.75;

/** Kurs mit eingemischtem Zusatz (neues Objekt; Lektionen und Fragen bleiben dieselben Objekte) */
export function mitZusatz(k: Kurs, z?: ZusatzKurs | null, stand?: string): Kurs {
  if (!z) return k;
  const ids = new Set(k.kapitel.flatMap((c) => c.lektionen.map((l) => l.id))), kapIds = new Set(k.kapitel.map((c) => c.id));
  const frei = (id: string) => { let x = id, i = 2; while (kapIds.has(x)) x = `${id}-${i++}`; kapIds.add(x); return x; };
  // Lektionen, deren ID es im Kurs schon gibt, bleiben draußen – der Lernstand hängt an der ID
  const neu = (ls: Lektion[] | undefined) => (ls ?? []).filter((l) => { if (!l?.id || ids.has(l.id)) return false; ids.add(l.id); return true; });
  const vorn: Kapitel[] = [], hinten: Kapitel[] = [];
  let kern: Kurs["kern"];
  if (z.kern) {
    const lektionen = neu(z.kern.lektionen).map((l) => (l.art ? l : { ...l, art: "kern" as const }));
    if (lektionen.length) {
      const titel = z.kern.titel?.trim() || "Kernideen (80/20)", id = frei(KERN_KAPITEL), da = new Set(lektionen.map((l) => l.id));
      vorn.push({ id, titel, lektionen });
      kern = { titel, text: z.kern.text ?? "", kapitel: id, weitere: [], karte: (z.kern.karte ?? []).map((e) => ({ ...e, ideen: (e.ideen ?? []).filter((i) => da.has(i)) })) };
    }
  }
  for (const c of z.kapitel ?? []) { const lektionen = neu(c.lektionen); if (lektionen.length) hinten.push({ ...c, id: frei(c.id), lektionen }); }
  if (kern) kern.weitere = hinten.map((c) => c.id);
  if (!vorn.length && !hinten.length && !z.glossar?.length && !z.marken) return k;
  const begriffe = new Set((k.glossar ?? []).map((g) => g.b.trim().toLowerCase()));
  const glossar: Fachwort[] = [...(k.glossar ?? []), ...(z.glossar ?? []).filter((g) => g?.b && !begriffe.has(g.b.trim().toLowerCase()))];
  const marken = { ...(z.marken ?? {}), ...(k.marken ?? {}) };
  return { ...k, kapitel: [...vorn, ...k.kapitel, ...hinten], glossar: glossar.length ? glossar : k.glossar, marken: Object.keys(marken).length ? marken : k.marken,
    ...(kern ? { kern } : {}), stand: stand ? `${k.stand}+${stand}` : k.stand };
}

/** Platzhalterkurs für ein Fach ohne eigene Kursdatei (nur für das Prüfskript: Zusatz ohne Kurs prüfen) */
export function leererKurs(id: KursId): Kurs {
  const kopf = KURSE.find((k) => k.id === id)!;
  return { ...kopf, format: "", quelle: "", stand: "", kapitel: [] };
}

// ---------- Datei prüfen (beim Einspielen in der App und im Prüfskript)
const ID = /^[a-z0-9-]{1,40}$/;
const TYPEN = new Set(["mc", "wahr", "zahl", "buchung", "zuordnen", "reihe", "tabelle", "karte", "frei"]);
const istObj = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
function lektionPruefen(o: string, l: unknown) {
  if (!istObj(l)) throw new Error(`${o}: keine Lektion`);
  if (typeof l.id !== "string" || !ID.test(l.id)) throw new Error(`${o}: Lektions-ID „${String(l.id)}“ ungültig (a–z, 0–9, -; höchstens 40 Zeichen)`);
  if (typeof l.titel !== "string" || !l.titel.trim()) throw new Error(`${o}/${l.id}: Titel fehlt`);
  if (!Array.isArray(l.inhalt) || !Array.isArray(l.fragen)) throw new Error(`${o}/${l.id}: Inhalt oder Fragen fehlen`);
  if (typeof l.dauer_min !== "number" || !(l.dauer_min > 0)) throw new Error(`${o}/${l.id}: Lernzeit (dauer_min) fehlt`);
  const fids = new Set<string>();
  for (const f of l.fragen) {
    if (!istObj(f) || typeof f.id !== "string" || !ID.test(f.id)) throw new Error(`${o}/${l.id}: Frage ohne gültige ID`);
    if (fids.has(f.id)) throw new Error(`${o}/${l.id}/${f.id}: Fragen-ID doppelt`); fids.add(f.id);
    if (!TYPEN.has(f.typ)) throw new Error(`${o}/${l.id}/${f.id}: unbekannter Fragetyp „${String(f.typ)}“`);
  }
}
/** Zusatzdatei lesen und prüfen – wirft einen verständlichen Fehler, wenn sie nicht passt */
export function zusatzLesen(json: unknown): Zusatz {
  if (!istObj(json)) throw new Error("Die Datei enthält kein Kernideen-Paket.");
  if (typeof json.stand !== "string" || !json.stand.trim()) throw new Error("Der Datei fehlt die Fassung (stand).");
  if (!istObj(json.kurse) || !Object.keys(json.kurse).length) throw new Error("Die Datei enthält keine Fächer (kurse).");
  for (const [kid, z] of Object.entries(json.kurse)) {
    if (!KURSE.some((k) => k.id === kid)) throw new Error(`Unbekanntes Fach „${kid}“ (erlaubt: ${KURSE.map((k) => k.id).join(", ")}).`);
    if (!istObj(z)) throw new Error(`${kid}: kein gültiger Eintrag.`);
    const ids = new Set<string>();
    const lek = (o: string, ls: unknown) => {
      if (!Array.isArray(ls)) throw new Error(`${o}: Lektionen fehlen`);
      for (const l of ls) { lektionPruefen(o, l); if (ids.has(l.id)) throw new Error(`${o}/${l.id}: Lektions-ID doppelt`); ids.add(l.id); }
    };
    if (z.kern !== undefined) {
      if (!istObj(z.kern)) throw new Error(`${kid}/kern: kein gültiger Eintrag.`);
      lek(`${kid}/kern`, z.kern.lektionen);
      if (z.kern.karte !== undefined && (!Array.isArray(z.kern.karte) || z.kern.karte.some((e: unknown) => !istObj(e) || typeof e.titel !== "string" || typeof e.punkte !== "number" || !Array.isArray(e.ideen))))
        throw new Error(`${kid}/kern: Klausurkarte ungültig (je Eintrag titel, punkte, ideen).`);
    }
    if (z.kapitel !== undefined) {
      if (!Array.isArray(z.kapitel)) throw new Error(`${kid}/kapitel: muss eine Liste sein.`);
      for (const c of z.kapitel) { if (!istObj(c) || typeof c.id !== "string" || !c.id.trim() || typeof c.titel !== "string") throw new Error(`${kid}/kapitel: Kapitel ohne ID oder Titel.`); lek(`${kid}/${c.id}`, c.lektionen); }
    }
    if (z.glossar !== undefined && (!Array.isArray(z.glossar) || z.glossar.some((g: unknown) => !istObj(g) || typeof g.b !== "string" || typeof g.e !== "string")))
      throw new Error(`${kid}/glossar: jeder Eintrag braucht Begriff (b) und Erklärung (e).`);
    if (z.marken !== undefined && !istObj(z.marken)) throw new Error(`${kid}/marken: muss ein Objekt sein.`);
  }
  return json as Zusatz;
}

// ---------- Sparte „Kernideen“
/** Die Kernideen eines Kurses in Lernreihenfolge (leer, wenn der Kurs keine hat) */
export function kernideen(k: Kurs): Lektion[] {
  return k.kern ? k.kapitel.find((c) => c.id === k.kern!.kapitel)?.lektionen ?? [] : [];
}
export type KernStatus = { l: Lektion; nr: number; gelesen: boolean; wert: number; sitzt: boolean };
export type KernStand = { ideen: KernStatus[]; gelesen: number; sitzen: number; wert: number; fragen: number; minuten: number; naechste: KernStatus | null;
  /** Klausurkarte: summe = alle Teile, erreichbar = Teile mit mindestens einer Kernidee, sicher = Punkte × Anteil, der davon schon sitzt */
  karte: { e: KernKarte; ideen: KernStatus[]; wert: number }[]; summe: number; erreichbar: number; sicher: number };
/** Stand der Kernideen eines Kurses aus dem Lernstand (wie lektionStand: Anteil sicherer Fragen) */
export function kernStand(k: Kurs, stand: Record<string, Stand>): KernStand {
  const boxen = (l: Lektion) => l.fragen.map((f) => stand[`${k.id}/${l.id}/${f.id}`]?.box ?? 0);
  const ideen = kernideen(k).map((l, i): KernStatus => { const wert = beherrschung(boxen(l)), gelesen = !!stand[`gelesen:${k.id}/${l.id}`]; return { l, nr: i + 1, gelesen, wert, sitzt: gelesen && wert >= SITZT }; });
  const je = new Map(ideen.map((s) => [s.l.id, s]));
  const karte = (k.kern?.karte ?? []).map((e) => { const x = e.ideen.map((i) => je.get(i)!).filter(Boolean); return { e, ideen: x, wert: x.length ? x.reduce((n, s) => n + s.wert, 0) / x.length : 0 }; });
  const alle = ideen.flatMap((s) => boxen(s.l));
  return { ideen, gelesen: ideen.filter((s) => s.gelesen).length, sitzen: ideen.filter((s) => s.sitzt).length, wert: beherrschung(alle), fragen: alle.length,
    minuten: ideen.reduce((n, s) => n + s.l.dauer_min, 0), naechste: ideen.find((s) => !s.gelesen || s.wert < 0.5) ?? ideen.find((s) => !s.sitzt) ?? null,
    karte, summe: karte.reduce((n, x) => n + x.e.punkte, 0), erreichbar: karte.filter((x) => x.ideen.length).reduce((n, x) => n + x.e.punkte, 0),
    sicher: karte.reduce((n, x) => n + x.e.punkte * x.wert, 0) };
}

// ---------- Vertiefen: Lektionen des Kurses, die dieselben Skriptseiten behandeln wie eine Kernidee
const SEITEN = /\b(?:S\.|Seiten?|Folien?|F\.)\s*(\d{1,4})(?:\s*(?:[–-]|bis)\s*(\d{1,4}))?/g;
/** Seiten einer Lektion: Markierungen, Folien an Bausteinen und Seitenangaben in der Quelle („S. 12–15“, „Folie 12“, „Folien 12–15“) */
export function seitenVon(l: Lektion): Set<number> {
  const s = new Set<number>();
  for (const n of Object.values(l.marken ?? {})) for (const x of n ?? []) s.add(x);
  for (const b of l.inhalt) for (const x of b.folien ?? []) s.add(x);
  for (const m of (l.quelle ?? "").matchAll(SEITEN)) {
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    if (b >= a && b - a <= 60) for (let x = a; x <= b; x++) s.add(x); else s.add(a);
  }
  return s;
}
const vertiefCache = new WeakMap<Kurs, Map<string, Lektion[]>>();
/** bis zu max Lektionen (keine Kernideen, Übungen oder Lernchecks), die die meisten Seiten mit der Kernidee teilen */
export function vertiefung(k: Kurs, l: Lektion, max = 4): Lektion[] {
  const bereich = l.kern?.bereich ?? []; if (!bereich.length) return [];
  let c = vertiefCache.get(k); if (!c) vertiefCache.set(k, (c = new Map()));
  const da = c.get(l.id); if (da) return da;
  const drin = (x: number) => bereich.some(([a, b]) => x >= a && x <= b);
  const out = k.kapitel.flatMap((kap) => kap.lektionen).filter((x) => !x.art).map((x, i) => ({ x, i, n: [...seitenVon(x)].filter(drin).length }))
    .filter((y) => y.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, max).sort((a, b) => a.i - b.i).map((y) => y.x);
  c.set(l.id, out); return out;
}
