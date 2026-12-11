// Lernstand: was du schon kannst, was heute fällig ist, wie weit jeder Kurs ist.
// Inhalte (Kurse) werden erst beim Öffnen geladen; der Lernstand liegt in org_lernstand, das Fehlerheft in org_lernfehler.
import { untrack } from "svelte";
import { sb } from "../supabase";
import { auth } from "../auth.svelte";
import { daten } from "../daten.svelte";
import { lies, merk } from "../speicher";
import { org } from "../organizer/org.svelte";
import { TAG, tagBeginn, tagKey, plusTage, keyZuDatum, relativTag, tagKurz } from "../organizer/zeit";
import { norm } from "../organizer/schnell";
import { kapazitaet, type Iv } from "../organizer/planer";
import { beherrschung, weiter, type Antwort } from "./pruefen";
import { lektionsDauer } from "./klausur";
import { notfallplan, type NotEingabe, type Notfallplan } from "./notfall";
import { erzeuge } from "./generator";
import { istDesktop } from "../appupdate.svelte";
import { sitzung } from "../organizer/sitzung.svelte";
import { mitZusatz, zusatzLesen } from "./zusatz";
import { KURSE, type Frage, type Kapitel, type Kurs, type KursId, type KursKopf, type Lektion, type Stand, type Zusatz } from "./typen";

// Die Inhalte liegen privat im eigenen Speicher (organizer/<user>/lernen/<kurs>.json), nicht im öffentlichen Code.
// Erst die gemerkte Fassung (sofort, auch offline), dann im Hintergrund die neueste.
// Dazu kommt – falls vorhanden – die Zusatzdatei mit den Kernideen (organizer/<user>/lernen/kernideen.json, siehe zusatz.ts):
// Sie wird beim Laden in jeden Kurs eingemischt; die Kursdateien selbst bleiben unverändert.
const CACHE = "lernen-v1", ZUSATZ = "kernideen";
async function ausCache<T>(name: string): Promise<T | null> {
  try { const c = await caches.open(CACHE); const r = await c.match(`/lernen/${name}.json`); return r ? await r.json() : null; } catch { return null; }
}
async function inCache(name: string, text: string) {
  try { const c = await caches.open(CACHE); await c.put(`/lernen/${name}.json`, new Response(text, { headers: { "content-type": "application/json" } })); } catch { /* ohne Cache weiter */ }
}
async function ausSpeicher<T>(name: string): Promise<{ daten: T; text: string } | null> {
  const uid = auth.session?.user.id; if (!uid) return null;
  const r = await sb.storage.from("organizer").download(`${uid}/lernen/${name}.json`);
  if (r.error || !r.data) return null;
  const text = await r.data.text();
  try { return { daten: JSON.parse(text), text }; } catch { return null; }
}
/** Anzahl Kernideen und Fächer in einer Zusatzdatei */
const zaehle = (z: Zusatz) => ({ ideen: Object.values(z.kurse).reduce((n, k) => n + (k?.kern?.lektionen.length ?? 0), 0), faecher: Object.values(z.kurse).filter((k) => k?.kern?.lektionen.length).length });

export { lektionsDauer };
export type Lauf = { id: string; kurs: KursId; punkte: number; max: number; dauer_s: number; fehler: string[]; erstellt: string };
type PlanSicher = { id: string; geplant: string | null; frist: string | null; position: number; fixiert: boolean; erledigt: string | null; prio: 1 | 2 | 3 };
export type Eintrag = { kurs: Kurs; lektion: Lektion; frage: Frage; schluessel: string };

// ---------- Fehlerheft
export type FehlerArt = "wissen" | "ansatz" | "rechnen" | "lesen";
export const FEHLER_ART: Record<FehlerArt, string> = { wissen: "Wissen fehlte", ansatz: "Ansatz fehlte", rechnen: "Verrechnet", lesen: "Falsch gelesen" };
/** Eintrag im Fehlerheft. alt = aus dem Lernstand abgeleitet (Fehler von früher, noch ohne eigene Zeile) */
export type Fehler = { schluessel: string; anzahl: number; zuerst: string; zuletzt: string; anteil: number; antwort: Record<string, any> | null; behoben: string | null; art: FehlerArt | null; notiz: string | null; alt?: boolean };
/** Zusatz zu einer Antwort fürs Fehlerheft: was geantwortet wurde, wie viele Hilfestufen nötig waren, bei erzeugten Aufgaben deren Zahlen (seed) */
export type AntwortZusatz = { antwort?: Antwort; hilfe?: number; seed?: number };
/** Schlüssel, die nicht ins Fehlerheft gehören (gelesene Lektionen, Vokabeln und die Formel-Abfrage haben ihre eigenen Listen) */
export const KEIN_FEHLER = /^(gelesen|vok|formel):/;
/** „von gestern“ / „vom Mi., 2. Dez.“ – für den letzten Lerntag mit offenen Fehlern */
export const fehlerTagText = (tag: string) => (relativTag(tag) === "gestern" ? "von gestern" : `vom ${tagKurz(keyZuDatum(tag))}`);
function kompakt(z?: AntwortZusatz): Record<string, any> | null {
  if (!z) return null;
  const rest = { ...(z.hilfe ? { hilfe: z.hilfe } : {}), ...(z.seed != null ? { seed: z.seed } : {}) };
  const voll = { ...(z.antwort ?? {}), ...rest };
  const o = JSON.stringify(voll).length <= 3000 ? voll : rest;
  return Object.keys(o).length ? o : null;
}

class Lernen {
  stand = $state<Record<string, Stand>>(lies("lern:stand", {}));
  laeufe = $state<Lauf[]>(lies("lern:laeufe", []));
  fehler = $state<Record<string, Fehler>>(lies("lern:fehler", {}));
  /** geladene Kurse – mit eingemischtem Zusatz (Kernideen), falls vorhanden */
  kurse = $state<Partial<Record<KursId, Kurs>>>({});
  geladen = $state(false);
  #warte = new Map<KursId, Promise<Kurs>>();
  /** die Kurse, wie sie in ihren Dateien stehen (ohne Zusatz) – zum neu Einmischen, wenn der Zusatz später kommt oder sich ändert */
  #roh: Partial<Record<KursId, Kurs>> = {};
  /** Zusatzdatei mit den Kernideen (null = keine) · zusatzDa: laedt = noch unklar, da, fehlt = nicht eingespielt · zusatzFehler: Datei im Speicher passt nicht */
  zusatz = $state.raw<Zusatz | null>(null);
  zusatzDa = $state<"laedt" | "da" | "fehlt">("laedt");
  zusatzFehler = $state<string | null>(null);
  #zusatzStart: Promise<void> | null = null;
  #zusatzHol: Promise<void> | null = null;
  #zusatzGeholt = false;

  async laden() {
    const [s, l, f] = await Promise.all([
      sb.from("org_lernstand").select("schluessel,box,faellig,richtig,falsch,zuletzt").limit(10000),
      sb.from("org_pruefungslauf").select("*").order("erstellt", { ascending: false }).limit(200),
      sb.from("org_lernfehler").select("schluessel,anzahl,zuerst,zuletzt,anteil,antwort,behoben,art,notiz").limit(5000),
    ]);
    if (s.error || l.error) { if (!this.geladen) daten.melden("Lernstand nicht geladen: " + (s.error ?? l.error)!.message, undefined, true); return; }
    this.stand = Object.fromEntries(((s.data ?? []) as Stand[]).map((x) => [x.schluessel, x]));
    this.laeufe = ((l.data ?? []) as any[]).map((x) => ({ ...x, punkte: Number(x.punkte), max: Number(x.max) }));
    this.geladen = true; merk("lern:stand", this.stand); merk("lern:laeufe", this.laeufe);
    // Fehlerheft: was noch nicht hochgeladen ist, bleibt vorn (ohne Netz geschrieben)
    if (!f.error) {
      const offen = lies<string[]>("lern:fehler-offen", []), lokal = this.fehler;
      this.fehler = merk("lern:fehler", { ...Object.fromEntries(((f.data ?? []) as Fehler[]).map((x) => [x.schluessel, { ...x, anteil: Number(x.anteil) }])), ...Object.fromEntries(offen.filter((k) => lokal[k]).map((k) => [k, lokal[k]])) });
      if (offen.length) this.#fehlerNachtragen();
    }
  }

  fehlt = $state<KursId[]>([]);
  kurs(id: KursId): Promise<Kurs | null> {
    const da = this.kurse[id]; if (da) return Promise.resolve(da);
    let p = this.#warte.get(id);
    if (!p) {
      p = (async () => {
        // die gemerkte Zusatzdatei zuerst (schnell), damit ein Kurs nicht erst ohne und gleich darauf mit Kernideen erscheint
        const [alt] = await Promise.all([ausCache<Kurs>(id), this.#zusatzStarten()]);
        if (alt) this.#setzen(id, alt);
        const neu = await ausSpeicher<Kurs>(id).catch(() => null);
        if (neu && neu.daten.stand !== alt?.stand) { this.#setzen(id, neu.daten); inCache(id, neu.text); }
        if (!alt && !neu) { this.fehlt = [...new Set([...this.fehlt, id])]; this.#warte.delete(id); return null; }
        return this.kurse[id]!;
      })() as Promise<Kurs>;
      this.#warte.set(id, p);
    }
    return p;
  }
  alleLaden() { return Promise.all(KURSE.map((k) => this.kurs(k.id))); }
  /** Kurs aus seiner Datei übernehmen und den Zusatz einmischen */
  #setzen(id: KursId, roh: Kurs) {
    this.#roh[id] = roh;
    this.kurse = { ...this.kurse, [id]: mitZusatz(roh, this.zusatz?.kurse[id], this.zusatz?.stand) };
  }
  /** neuer Zusatz: in alle geladenen Kurse neu einmischen */
  #zusatzSetzen(z: Zusatz | null) {
    this.zusatz = z; this.zusatzDa = z ? "da" : "fehlt";
    const neu: Partial<Record<KursId, Kurs>> = { ...this.kurse };
    for (const [id, roh] of Object.entries(this.#roh) as [KursId, Kurs][]) neu[id] = mitZusatz(roh, z?.kurse[id], z?.stand);
    this.kurse = neu;
  }
  /** Zusatz laden: die gemerkte Fassung sofort (einmal), die neueste aus dem Speicher im Hintergrund (sobald jemand angemeldet ist) */
  #zusatzStarten(): Promise<void> {
    if (!this.#zusatzStart) this.#zusatzStart = (async () => {
      const alt = await ausCache<unknown>(ZUSATZ);
      if (alt && !this.zusatz) { try { this.zusatz = zusatzLesen(alt); this.zusatzDa = "da"; } catch { /* gemerkte Fassung unbrauchbar: auf den Speicher warten */ } }
    })();
    if (!this.#zusatzGeholt && !this.#zusatzHol && auth.session) this.#zusatzHol = this.#zusatzHolen().finally(() => { this.#zusatzHol = null; });
    return this.#zusatzStart;
  }
  async #zusatzHolen() {
    await this.#zusatzStart;
    const neu = await ausSpeicher<unknown>(ZUSATZ).catch(() => null);
    this.#zusatzGeholt = true;
    if (!neu) { if (!this.zusatz) this.zusatzDa = "fehlt"; return; }   // keine Datei (oder kein Netz): die gemerkte Fassung bleibt
    let z: Zusatz;
    try { z = zusatzLesen(neu.daten); } catch (e) { this.zusatzFehler = (e as Error).message; if (!this.zusatz) this.zusatzDa = "fehlt"; return; }
    this.zusatzFehler = null;
    if (z.stand !== this.zusatz?.stand) { this.#zusatzSetzen(z); inCache(ZUSATZ, neu.text); }
    else this.zusatzDa = "da";
  }
  /** Zusatz laden, falls noch nicht geschehen (für Seiten, die ihn brauchen, bevor ein Kurs geladen ist) */
  zusatzLaden(): Promise<void> { const start = this.#zusatzStarten(); return this.#zusatzHol ?? start; }
  /** Kernideen-Datei vom Gerät einspielen: prüfen, in den eigenen Speicher legen (ersetzt die alte) und gleich einmischen */
  async zusatzEinspielen(datei: File): Promise<{ ok: true; ideen: number; faecher: number } | { ok: false; fehler: string }> {
    const uid = auth.session?.user.id; if (!uid) return { ok: false, fehler: "Bitte zuerst anmelden." };
    if (datei.size > 25_000_000) return { ok: false, fehler: "Die Datei ist zu groß für eine Kernideen-Datei." };
    const text = await datei.text();
    let z: Zusatz;
    try { z = zusatzLesen(JSON.parse(text)); }
    catch (e) { return { ok: false, fehler: e instanceof SyntaxError ? "Die Datei ist kein gültiges JSON." : (e as Error).message }; }
    const r = await sb.storage.from("organizer").upload(`${uid}/lernen/${ZUSATZ}.json`, new Blob([text], { type: "application/json" }), { upsert: true, contentType: "application/json", cacheControl: "0" });
    if (r.error) return { ok: false, fehler: "Nicht gespeichert: " + r.error.message };
    await inCache(ZUSATZ, text);
    this.zusatzFehler = null; this.#zusatzGeholt = true;
    this.#zusatzSetzen(z);
    return { ok: true, ...zaehle(z) };
  }
  /** Zusatz neu aus dem Speicher holen (z. B. nachdem neue Kernideen ausgeliefert wurden) */
  zusatzNeu() { this.#zusatzGeholt = false; return this.zusatzLaden(); }

  /** Lektion mit Kapitel, Nachbarn und Position im Kurs */
  finde(k: Kurs, id: string) {
    const alle = k.kapitel.flatMap((c) => c.lektionen.map((l) => ({ kapitel: c, lektion: l })));
    const i = alle.findIndex((x) => x.lektion.id === id);
    if (i < 0) return null;
    return { ...alle[i], nr: i + 1, gesamt: alle.length, vor: alle[i - 1]?.lektion ?? null, nach: alle[i + 1]?.lektion ?? null };
  }
  #index = new WeakMap<Kurs, Map<string, { kapitel: Kapitel; lektion: Lektion; frage?: Frage }>>();
  /** Frage zu einem Schlüssel aus Lernstand oder Fehlerheft („kurs/lektion/frage“; bei erzeugten Rechenaufgaben „gen:kurs/lektion/generator“ mit den Zahlen von damals) */
  frageZu(schluessel: string, seed?: number): { kurs: Kurs; kapitel: Kapitel; lektion: Lektion; frage: Frage } | null {
    const gen = schluessel.startsWith("gen:"), [kid, lid, fid] = (gen ? schluessel.slice(4) : schluessel).split("/");
    const kurs = this.kurse[kid as KursId]; if (!kurs || !lid || !fid) return null;
    let ix = this.#index.get(kurs);
    if (!ix) {
      ix = new Map();
      for (const kapitel of kurs.kapitel) for (const lektion of kapitel.lektionen) { ix.set(lektion.id, { kapitel, lektion }); for (const frage of lektion.fragen) ix.set(`${lektion.id}/${frage.id}`, { kapitel, lektion, frage }); }
      this.#index.set(kurs, ix);
    }
    if (gen) {
      const x = ix.get(lid), g = x?.lektion.generatoren?.find((y) => y.id === fid);
      if (!x || !g || seed == null) return null;
      try { return { kurs, kapitel: x.kapitel, lektion: x.lektion, frage: { ...erzeuge(g, seed), id: `${g.id}-${seed}` } }; } catch { return null; }
    }
    const x = ix.get(`${lid}/${fid}`);
    return x?.frage ? { kurs, kapitel: x.kapitel, lektion: x.lektion, frage: x.frage } : null;
  }
  /** Lektionen ohne Aufgabe im Plan (noch nicht gelesen). Im Notfallplan zählt nur, was dort unter „zuerst“ steht. */
  ungeplant(id: KursId) {
    const k = this.kurse[id]; if (!k) return 0;
    const da = new Set(org.aufgaben.filter((a) => a.lektion?.startsWith(id + "/")).map((a) => a.lektion)), zuerst = this.#zuerst(id);
    return k.kapitel.flatMap((c) => c.lektionen).filter((l) => (zuerst ? zuerst.has(l.id) : l.art !== "uebung") && !da.has(`${id}/${l.id}`) && !this.gelesen(id, l.id)).length;
  }
  /** Geplante Termine der Lektionen aus dem Organizer (Aufgaben mit Lektion) */
  plan(k: KursId) {
    const m = new Map<string, { geplant: string | null; erledigt: boolean; id: string; spaeter: boolean }>();
    for (const a of org.aufgaben) if (a.lektion?.startsWith(k + "/")) { const id = a.lektion.slice(k.length + 1), alt = m.get(id); if (!alt || (a.geplant ?? "") < (alt.geplant ?? "~")) m.set(id, { geplant: a.geplant, erledigt: !!a.erledigt, id: a.id, spaeter: a.prio === 3 }); }
    return m;
  }

  // ---------- Schlüssel
  key = (k: KursId, l: string, f: string) => `${k}/${l}/${f}`;
  heute = () => tagKey(org.jetzt);

  /** Klausurtermin: aus dem Kalender (Fach + Klausur), sonst der bekannte Termin */
  klausur(k: KursKopf): string {
    const fach = this.fach(k);
    const t = fach && org.termine.filter((x) => x.art === "klausur" && x.fach_id === fach.id).sort((a, b) => a.start.localeCompare(b.start)).find((x) => Date.parse(x.ende) > org.jetzt);
    return t?.start ?? k.klausur ?? KURSE.find((x) => x.id === k.id)?.klausur ?? "";
  }
  // Fachnamen aus dem Kurs, sonst aus der festen Liste (eine Kursdatei ohne „fach“ darf nicht jede Antwort scheitern lassen)
  fach(k: KursKopf) { const n = (k.fach ?? KURSE.find((x) => x.id === k.id)?.fach ?? []).map(norm); return org.faecher.find((f) => n.includes(norm(f.name)) || (f.name_lang && n.includes(norm(f.name_lang)))) ?? null; }
  /** Letzter Wiederholungstag vor der Klausur */
  bis = (k: KursKopf) => tagKey(plusTage(new Date(this.klausur(k)), -1));

  // ---------- Fortschritt
  fragenVon = (l: Lektion) => l.fragen;
  boxen(k: Kurs, l: Lektion) { return l.fragen.map((f) => this.stand[this.key(k.id, l.id, f.id)]?.box ?? 0); }
  lektionStand(k: Kurs, l: Lektion) { return beherrschung(this.boxen(k, l)); }
  gelesen = (k: KursId, l: string) => !!this.stand[`gelesen:${k}/${l}`];
  kursStand(k: Kurs) {
    const boxen = k.kapitel.flatMap((c) => c.lektionen.flatMap((l) => this.boxen(k, l)));
    const lek = k.kapitel.flatMap((c) => c.lektionen);
    return { wert: beherrschung(boxen), fragen: boxen.length, sicher: boxen.filter((b) => b >= 4).length, neu: boxen.filter((b) => b === 0).length, gelesen: lek.filter((l) => this.gelesen(k.id, l.id)).length, lektionen: lek.length };
  }
  /** Fällige Wiederholungen (schon gesehene Fragen, deren Termin erreicht ist) */
  faellig(k: Kurs): Eintrag[] {
    const h = this.heute(), out: Eintrag[] = [];
    for (const c of k.kapitel) for (const l of c.lektionen) for (const f of l.fragen) {
      const s = this.stand[this.key(k.id, l.id, f.id)];
      if (s && s.box > 0 && s.faellig && s.faellig <= h) out.push({ kurs: k, lektion: l, frage: f, schluessel: this.key(k.id, l.id, f.id) });
    }
    return out;
  }
  anzahlFaellig(id?: KursId) { return KURSE.filter((k) => !id || k.id === id).reduce((n, k) => n + (this.kurse[k.id] ? this.faellig(this.kurse[k.id]!).length : 0), 0); }
  /** Nächste Lektion: erste, die noch nicht gelesen oder noch nicht sicher ist – im Notfallplan die erste aus „zuerst“ */
  naechste(k: Kurs): Lektion | null {
    const offen = (l: Lektion) => !this.gelesen(k.id, l.id) || this.lektionStand(k, l) < 0.5;
    if (sitzung.einst.notfall) { const e = this.notfall?.kurse.find((x) => x.kid === k.id)?.zuerst.find((x) => offen(x.l)); if (e) return e.l; }
    // freiwillige Übungen lenken den roten Faden nicht um; die Kernideen stehen als erstes Kapitel vorn und kommen so zuerst
    for (const c of k.kapitel) for (const l of c.lektionen) if (l.art !== "uebung" && offen(l)) return l;
    return null;
  }

  /** Offene Lektions-Aufgaben, deren Dauer nicht mehr zur (inzwischen aktualisierten) Lektion passt */
  veraltet(id: KursId) {
    const k = this.kurse[id]; if (!k) return [];
    const m = new Map<string, Lektion>(k.kapitel.flatMap((c) => c.lektionen).map((l) => [`${id}/${l.id}`, l]));
    return org.aufgaben.filter((a) => !a.erledigt && a.lektion && m.has(a.lektion) && lektionsDauer(m.get(a.lektion)!) !== a.dauer_min);
  }

  // ---------- Notfallplan: was bis zu den Klausuren am meisten Punkte bringt (notfall.ts)
  // Gerechnet wird immer – ob Kalender und „Hier geht es weiter“ ihm folgen, entscheidet die Einstellung (sitzung.einst.notfall).
  #takt = $derived(Math.floor(org.jetzt / 600_000) * 600_000);   // alle zehn Minuten neu reicht
  /** Fächer, die bei dieser Wahl zurückstünden – frisch gerechnet, als Merkzettel für die Beständigkeit ("-" = keines) */
  #hintenBei(wert: string): string {
    const ein = this.#notEin; if (!ein) return "";
    return notfallplan({ ...ein, hinten: (wert || undefined) as KursId | "keins" | undefined }).kurse.filter((k) => k.hinten).map((k) => k.kid).join(",") || "-";
  }
  /** Eingabe für die Rechnung – ohne die Wahl, welches Fach zurücksteht (die kommt je Aufruf dazu) */
  #notEin = $derived.by((): NotEingabe | null => {
    const jetzt = this.#takt, da = KURSE.filter((k) => this.kurse[k.id]);
    if (!da.length) return null;
    const klausur = untrack(() => new Map(da.map((k) => [k.id, Date.parse(this.klausur(k))])));
    // belegte Zeiten wie beim Planen; die Lektionen selbst gelten als verschiebbar, alles andere behält seinen Platz
    const j = jetzt - TAG, belegt: Iv[] = [...org.termine.filter((t) => !t.ganztag && Date.parse(t.ende) > j).map((t) => [Date.parse(t.start), Date.parse(t.ende)] as Iv), ...org.fahrten(j).map((f) => [f.von, f.bis] as Iv)];
    const fest = org.aufgaben.filter((a) => !a.erledigt && a.geplant && (!a.lektion || a.lektion.endsWith("/pruefung")));
    // vorgezogene Kapitel, die noch gelten (der Tag kommt aus dem Zehn-Minuten-Takt, damit nicht jede halbe Minute neu gerechnet wird);
    // mit Enddatum (Zwischenziel): Lernzeit bis zu diesem Tag – ist er heute, bis heute Abend
    const h = tagKey(jetzt), vor = sitzung.einst.vor.map((x) => x.split("@") as [string, string | undefined]).filter(([, bis]) => !bis || bis >= h);
    const mitEnde = vor.filter(([, bis]) => !!bis) as [string, string][];
    const ende = mitEnde.map(([, bis]) => (bis > h ? keyZuDatum(bis) : plusTage(keyZuDatum(bis), 1)).getTime());
    const frei = kapazitaet({ belegt, gewohnheiten: org.gewohnheiten, einst: org.einst, routine: org.routine, fest, jetzt, bis: [...da.map((k) => tagBeginn(klausur.get(k.id)!).getTime()), ...ende] });
    const halten = new Map<string, 1 | 2>();
    if (sitzung.einst.notfall) for (const a of org.aufgaben) if (!a.erledigt && a.lektion && !a.lektion.endsWith("/pruefung")) halten.set(a.lektion, a.prio === 3 ? 2 : 1);
    // Die Kernideen jedes Fachs sind immer vorgezogen (Stufe 0): erst die 20 %, die 80 % der Punkte aufschließen, dann der Rest nach Punkten je Stunde
    const kern = da.flatMap((k) => { const kk = this.kurse[k.id]!.kern; return kk ? [`${k.id}/${kk.kapitel}`] : []; });
    return { kurse: da.map((kopf, i) => ({ kopf, kurs: this.kurse[kopf.id]!, klausur: klausur.get(kopf.id)!, frei: frei[i] })), stand: this.stand, jetzt,
      vor: [...new Set([...kern, ...vor.map(([kap]) => kap)])], vorBis: new Map(mitEnde.map(([kap], i) => [kap, { bis: ende[i], frei: frei[da.length + i] }])), halten };
  });
  notfall = $derived.by((): Notfallplan | null => {
    const ein = this.#notEin;
    // Beständigkeit nur, wenn der Kalender nach dem Notfallplan geordnet ist
    const z = sitzung.einst.notfall ? sitzung.einst.hintenZuletzt : "";
    return ein ? notfallplan({ ...ein, hinten: (sitzung.einst.hinten || undefined) as KursId | "keins" | undefined, zuletztHinten: z ? (z === "-" ? [] : (z.split(",") as KursId[])) : undefined }) : null;
  });
  /** Was jede Wahl bedeuten würde (nur wenn die Zeit nicht für alle Fächer reicht): Vorschlag, je ein Fach zurückgestellt, keines.
   *  Gerechnet wird erst, wenn die Notfallplan-Seite danach fragt. */
  notfallWahl = $derived.by((): { wert: "" | "keins" | KursId; plan: Notfallplan }[] => {
    const ein = this.#notEin; if (!ein) return [];
    const rechne = (wert: "" | "keins" | KursId) => ({ wert, plan: notfallplan({ ...ein, hinten: (wert || undefined) as KursId | "keins" | undefined }) });
    const vorschlag = rechne(""), keins = rechne("keins");
    // nur zeigen, wenn überhaupt etwas zu entscheiden ist: Irgendein Fach bleibt unter der Bestehensgrenze
    if (!keins.plan.kurse.some((k) => k.mitPlan < k.max / 2) && !vorschlag.plan.kurse.some((k) => k.hinten)) return [];
    const unten = vorschlag.plan.kurse.filter((k) => k.jetzt < k.max / 2).map((k) => k.kid);
    return [vorschlag, ...unten.map(rechne), keins];
  });
  /** Vorgezogene Kapitel („kurs/kapitel“), die gerade gelten: Ein Kapitel, das für ein Zwischenziel vorgezogen wurde, reiht sich nach dessen Tag von selbst wieder ein. */
  get vorgezogen(): string[] {
    const h = this.heute();
    return [...new Set(sitzung.einst.vor.filter((x) => { const bis = x.split("@")[1]; return !bis || bis >= h; }).map((x) => x.split("@")[0]))];
  }
  /** Lektionen, die der Notfallplan für diesen Kurs nach vorn stellt (null = Notfallplan ist aus oder kennt den Kurs nicht) */
  #zuerst(id: KursId): Set<string> | null {
    const nk = sitzung.einst.notfall ? this.notfall?.kurse.find((x) => x.kid === id) : null;
    return nk ? new Set(nk.zuerst.map((e) => e.l.id)) : null;
  }
  /** Soll-Rang der Lektionen im Kalender: Stufe (0 vorgezogen, 1 normal, 2 wenn Zeit bleibt) und Platz in der Reihenfolge. Ohne Notfallplan: alles Stufe 1 in Kursreihenfolge. */
  #rang(id: KursId): Map<string, { stufe: 0 | 1 | 2; pos: number }> | null {
    const k = this.kurse[id]; if (!k) return null;
    const nk = sitzung.einst.notfall ? this.notfall?.kurse.find((x) => x.kid === id) : null;
    const stufe = new Map<string, 0 | 1 | 2>(nk ? nk.zuerst.map((e) => [e.l.id, e.stufe] as [string, 0 | 1 | 2]) : []), out = new Map<string, { stufe: 0 | 1 | 2; pos: number }>();
    k.kapitel.flatMap((c) => c.lektionen).forEach((l, i) => { const s = nk ? stufe.get(l.id) ?? 2 : 1; out.set(l.id, { stufe: s, pos: s * 1000 + i }); });
    return out;
  }

  // ---------- Lernplan im Organizer: je Lektion eine Aufgabe (mit Link), Fristen gestaffelt bis 3 Tage vor der Klausur,
  // dazu zwei Prüfungssimulationen. Danach plant der Organizer alles in freie Lernzeit.
  // Gibt es schon einen Plan und die Lerninhalte wurden aktualisiert, wird er nachgezogen: neue Lektionen (z. B. Lernchecks)
  // kommen direkt hinter die Lektion davor im selben Kapitel, geänderte Lernzeiten werden übernommen, dann wird alles neu verteilt.
  #legtAn = false;
  /** stumm: Das Einplanen meldet nichts – für Aufrufer, die gleich danach den Plan angleichen (dessen Ergebnis zählt). */
  async planAnlegen(ids: KursId[], stumm = false) {
    const neu = new Set<string>(); let n = 0, angepasst = 0, nachtrag = false;
    if (this.#legtAn) return { neu: 0, angepasst: 0 };   // läuft schon (sonst entstünden Lerneinheiten doppelt)
    this.#legtAn = true;
    try {
    for (const id of ids) {
      const k = await this.kurs(id); if (!k) continue;
      const kopf = KURSE.find((x) => x.id === id)!, fach = this.fach(kopf);
      for (const a of this.veraltet(id)) {
        const l = k.kapitel.flatMap((c) => c.lektionen).find((x) => `${id}/${x.id}` === a.lektion); if (!l) continue;
        if (await org.aufgabeSpeichern({ ...a, dauer_min: lektionsDauer(l) }, false)) { angepasst++; nachtrag = true; }
      }
      const meine = org.aufgaben.filter((a) => a.lektion?.startsWith(id + "/"));
      const vorhanden = new Set(meine.map((a) => a.lektion!)), hatPlan = meine.some((a) => !a.lektion!.endsWith("/pruefung")), zuerst = this.#zuerst(id);
      // Original-Übungen sind freiwillig – außer der Notfallplan stellt sie nach vorn (dann zählt nur seine Auswahl)
      const lek = k.kapitel.flatMap((c) => c.lektionen).filter((l) => (zuerst ? zuerst.has(l.id) : l.art !== "uebung") && !vorhanden.has(`${id}/${l.id}`) && !this.gelesen(id, l.id));
      const heute = tagBeginn(org.jetzt), klausur = tagBeginn(new Date(this.klausur(kopf)));
      const ende = plusTage(klausur, -3), spanne = Math.max(1, Math.round((ende.getTime() - heute.getTime()) / 86_400_000));
      const kernNr = new Map(k.kern ? (k.kapitel.find((c) => c.id === k.kern!.kapitel)?.lektionen ?? []).map((l, i) => [l.id, i + 1] as [string, number]) : []);
      for (let i = 0; i < lek.length; i++) {
        const l = lek[i]; let frist = tagKey(plusTage(heute, Math.max(0, Math.ceil(((i + 1) / lek.length) * spanne) - 1))), position = Date.now() / 1e6 + n++;
        if (hatPlan) {
          const kap = k.kapitel.find((c) => c.lektionen.includes(l))!;
          const davor = kap.lektionen.slice(0, kap.lektionen.indexOf(l)).map((x) => meine.find((a) => !a.erledigt && a.lektion === `${id}/${x.id}`)).filter((a) => !!a).pop();
          if (davor) { frist = davor.frist ?? frist; position = davor.position + 0.5; }
          else if (l.art === "kern") { frist = tagKey(heute); position = -1000 + i; }   // Kernideen kommen in einen bestehenden Plan ganz nach vorn
          else frist = tagKey(plusTage(heute, Math.min(2, spanne)));   // Kapitel schon durch: bald nachholen
          nachtrag = true;
        }
        const dauer = lektionsDauer(l), nr = kernNr.get(l.id);
        const r = await org.aufgabeSpeichern({ titel: `${kopf.titel}: ${nr ? `Kernidee ${nr} · ` : ""}${l.titel}`.slice(0, 300), fach_id: fach?.id ?? null, dauer_min: dauer, frist, prio: 2, lektion: `${id}/${l.id}`, position }, false);
        if (r) { neu.add(r.id); meine.push(r); }
      }
      // eine Prüfungssimulation in den letzten Tagen vor der Klausur (wichtig: vor den letzten Lektionen eingeplant)
      if (!vorhanden.has(`${id}/pruefung`)) {
        const frist = tagKey(plusTage(klausur, -5));
        if (frist >= tagKey(heute)) {
          const r = await org.aufgabeSpeichern({ titel: `${kopf.titel}: Prüfungssimulation (kurz)`, fach_id: fach?.id ?? null, dauer_min: 35, frist, prio: 1, lektion: `${id}/pruefung`, position: 0 }, false);
          if (r) neu.add(r.id);
        }
      }
    }
    if (nachtrag) await org.planen(undefined, true, false, stumm);   // der bestehende Plan hat sich geändert: alles neu verteilen, damit die Reihenfolge stimmt
    else if (neu.size) await org.planen(neu, true, false, stumm);
    return { neu: neu.size, angepasst };
    } finally { this.#legtAn = false; }
  }

  // ---------- Lernplan ↔ Lernstand: Der Kalender soll immer dort ansetzen, wo du im Kurs wirklich stehst.
  //  · gelesene Lektion → ihre Aufgabe ist erledigt; abgehakte Lektions-Aufgabe → Lektion gilt als gelesen
  //  · die offenen Lektionen bleiben in Kursreihenfolge; Liegengebliebenes rückt nach vorn
  //  · mit Notfallplan: erst die vorgezogenen Kapitel, dann „zuerst“, ganz hinten „wenn Zeit bleibt“ – je in Kursreihenfolge
  #offenerPlan(id: KursId) {
    const k = this.kurse[id], rang = this.#rang(id); if (!k || !rang) return null;
    const lid = (a: { lektion?: string | null }) => a.lektion!.slice(id.length + 1);
    const meine = org.aufgaben.filter((a) => a.lektion?.startsWith(id + "/") && rang.has(lid(a)));
    const offen = meine.filter((a) => !a.erledigt).sort((a, b) => rang.get(lid(a))!.pos - rang.get(lid(b))!.pos);
    return { k, rang, lid, meine, offen };
  }
  /** Abweichungen eines Kurses zwischen Kalender und Lernstand */
  #versatz(id: KursId) {
    const x = this.#offenerPlan(id); if (!x) return null;
    const j = org.jetzt, lid = x.lid, liegt = (a: { geplant: string | null; dauer_min: number }) => !!a.geplant && Date.parse(a.geplant) + a.dauer_min * 60_000 < j;
    const gelesenOffen = x.offen.filter((a) => this.gelesen(id, lid(a))).length;
    const abgehakt = x.meine.filter((a) => a.erledigt && !this.gelesen(id, lid(a))).length;
    const liegen = x.offen.filter(liegt).length;
    // Rang: im Notfallplan trägt jede Lerneinheit ihre Stufe als Wichtigkeit (hoch = vorgezogen, niedrig = wenn Zeit bleibt)
    const rangFalsch = sitzung.einst.notfall ? x.offen.filter((a) => !this.gelesen(id, lid(a)) && a.prio !== x.rang.get(lid(a))!.stufe + 1).length : 0;
    // Reihenfolge: geplante Zeiten der offenen Lektionen müssen in der Soll-Reihenfolge aufsteigen
    // (Lernchecks dürfen ohne Termin sein; von Hand festgelegte künftige Zeiten bleiben, wie sie sind)
    let letzte = -Infinity, verdreht = false;
    for (const a of x.offen) {
      if ((!sitzung.einst.notfall && a.lektion!.includes("/lerncheck")) || this.gelesen(id, lid(a)) || (a.fixiert && !liegt(a)) || !a.geplant) continue;
      const t = Date.parse(a.geplant); if (t < letzte) { verdreht = true; break; } letzte = t;
    }
    return { ...x, liegt, gelesenOffen, abgehakt, liegen, verdreht, rangFalsch };
  }
  /** Wo Plan und Lernstand auseinanderlaufen (leer = alles stimmt). nurRang: Nur der Notfallplan hat sich verschoben (neue Einstufung
   *  oder eine Lektion ist neu unter „zuerst“) – das gleicht die App still an, ohne Hinweis auf der Startseite. */
  get planVersatz(): { kurs: KursId; titel: string; grund: string; nurRang?: boolean }[] {
    const out: { kurs: KursId; titel: string; grund: string; nurRang?: boolean }[] = [];
    for (const kopf of KURSE) {
      const v = this.#versatz(kopf.id); if (!v) continue;
      const grund = v.gelesenOffen ? `${v.gelesenOffen} gelesene ${v.gelesenOffen === 1 ? "Lektion steht" : "Lektionen stehen"} noch im Plan` : v.liegen ? `${v.liegen} ${v.liegen === 1 ? "Lerneinheit ist" : "Lerneinheiten sind"} liegengeblieben`
        : v.verdreht ? "die Reihenfolge im Kalender passt nicht zum Kurs" : v.abgehakt ? `${v.abgehakt} abgehakte ${v.abgehakt === 1 ? "Lektion zählt" : "Lektionen zählen"} noch nicht als gelesen` : "";
      if (grund) out.push({ kurs: kopf.id, titel: kopf.titel, grund });
      else if (v.rangFalsch) out.push({ kurs: kopf.id, titel: kopf.titel, grund: `${v.rangFalsch} ${v.rangFalsch === 1 ? "Lerneinheit hat" : "Lerneinheiten haben"} im Notfallplan einen neuen Rang`, nurRang: true });
      else if (sitzung.einst.notfall && this.ungeplant(kopf.id)) out.push({ kurs: kopf.id, titel: kopf.titel, grund: "im Notfallplan ist eine Lektion nach vorn gerückt, die noch nicht im Kalender steht", nurRang: true });
    }
    return out;
  }
  /** Merkmal des Zustands, für den zuletzt angeglichen wurde (damit es nicht in Schleife läuft, wenn der Planer nichts mehr verbessern kann).
   *  Der Rang im Notfallplan gehört bewusst nicht dazu: Er wird beim nächsten Anlass mit angeglichen (neuer Tag, Lektion gelesen), nicht bei jeder Antwort. */
  #planMerkmal() {
    return tagKey(org.jetzt) + (sitzung.einst.notfall ? "|n" + KURSE.map((k) => this.ungeplant(k.id)).join(",") : "") + "|" + KURSE.map((kopf) => { const v = this.#versatz(kopf.id); return v ? [v.offen.length, v.gelesenOffen, v.liegen, v.abgehakt, v.verdreht ? 1 : 0].join(":") : "-"; }).join("|");
  }
  planGleichtAn = $state(false);
  #planSicherung: PlanSicher[] = [];
  planRuecknehmbar = $state(false);
  /** Plan an den Lernstand angleichen. auto = nur, wenn sich seit dem letzten Mal etwas geändert hat */
  async planAngleichen(auto = false): Promise<{ geaendert: number } | null> {
    if (this.planGleichtAn || org.plant || !auth.session) return null;
    if (auto && lies("lern:plan-merkmal", "") === this.#planMerkmal()) return null;
    this.planGleichtAn = true;
    try {
      // Notfallplan: Was neu unter „zuerst“ steht (weil anderes inzwischen sitzt), braucht erst eine Lerneinheit im Kalender
      if (auto && sitzung.einst.notfall && KURSE.some((k) => this.ungeplant(k.id) > 0)) await this.planAnlegen(KURSE.map((k) => k.id), true);
      const sicherung = new Map<string, PlanSicher>(), ids = new Set<string>(), jetzt = new Date().toISOString(), modus = sitzung.einst.notfall;
      // welche Fächer in diesem Durchgang zurückstehen (gleicher Stand wie die Ränge unten) – wird am Ende für die Beständigkeit gemerkt
      const hintenJetzt = modus ? (this.notfall?.kurse ?? []).filter((k) => k.hinten).map((k) => k.kid).join(",") || "-" : "";
      // eng: Im Notfallplan hat die gestaffelte Verteilung zuletzt nicht vor alle Klausuren gepasst – dann gilt streng „das nächste Fach zuerst“
      const eng = modus && lies("lern:plan-eng", false);
      const merken = (a: (typeof org.aufgaben)[number]) => { if (!sicherung.has(a.id)) sicherung.set(a.id, { id: a.id, geplant: a.geplant, frist: a.frist, position: a.position, fixiert: a.fixiert, erledigt: a.erledigt, prio: a.prio }); };
      const aend = new Map<string, Record<string, unknown>>(), neuGelesen: Stand[] = [];
      for (const kopf of KURSE) {
        const x = this.#versatz(kopf.id); if (!x) continue;
        const lid = x.lid;
        // abgehakt im Kalender → gelesen
        for (const a of x.meine) if (a.erledigt && !this.gelesen(kopf.id, lid(a))) neuGelesen.push({ schluessel: `gelesen:${kopf.id}/${lid(a)}`, box: 0, faellig: null, richtig: 0, falsch: 0, zuletzt: a.erledigt });
        // gelesen → Aufgabe erledigt
        const rest = [];
        for (const a of x.offen) { if (this.gelesen(kopf.id, lid(a))) { merken(a); aend.set(a.id, { erledigt: jetzt }); } else rest.push(a); }
        // Nur wenn etwas nicht stimmt, die Lerneinheiten neu ordnen – ein passender Plan bleibt, wie er ist.
        // Von selbst werden von Hand festgelegte künftige Zeiten nicht angefasst; auf Knopfdruck alles.
        if (auto && !x.liegen && !x.verdreht && !x.gelesenOffen && !x.rangFalsch) continue;
        // offene Lektionen in Soll-Reihenfolge: Fristen von heute bis 3 Tage vor der Klausur staffeln (so kommt jeden Tag jedes Fach dran);
        // Vorgezogenes sofort, „wenn Zeit bleibt“ erst am Tag vor der Klausur (der Planer verteilt es ohnehin zuletzt).
        // eng: alle bis zum Tag vor der Klausur – der Planer füllt dann streng nach Klausurtermin
        const heute = tagBeginn(org.jetzt), klausur = tagBeginn(new Date(this.klausur(kopf))), ende = plusTage(klausur, -3), spanne = Math.max(1, Math.round((ende.getTime() - heute.getTime()) / 86_400_000));
        const vorn = rest.filter((a) => x.rang.get(lid(a))!.stufe < 2);
        rest.forEach((a, i) => {
          if (auto && a.fixiert && !x.liegt(a)) return;
          const stufe = x.rang.get(lid(a))!.stufe, platz = vorn.indexOf(a);
          const frist = stufe === 2 || (eng && stufe === 1) ? tagKey(plusTage(klausur, -1)) : stufe === 0 ? tagKey(heute) : tagKey(plusTage(heute, Math.max(0, Math.ceil(((platz + 1) / vorn.length) * spanne) - 1)));
          const prio = modus ? ((stufe + 1) as 1 | 2 | 3) : a.prio;
          merken(a); ids.add(a.id);
          if (a.frist !== frist || a.position !== i || a.prio !== prio) aend.set(a.id, { frist, position: i, prio });
        });
      }
      if (neuGelesen.length) { this.stand = { ...this.stand, ...Object.fromEntries(neuGelesen.map((z) => [z.schluessel, z])) }; merk("lern:stand", this.stand); await this.#speichern(neuGelesen); }
      const schreiben = async (neu: Map<string, Record<string, unknown>>) => {
        if (!neu.size) return;
        org.aufgaben = org.aufgaben.map((a) => (neu.has(a.id) ? { ...a, ...(neu.get(a.id) as object) } : a));
        const alle = [...neu.entries()];
        for (let i = 0; i < alle.length; i += 20) await Promise.all(alle.slice(i, i + 20).map(([id, z]) => sb.from("org_aufgaben").update(z).eq("id", id).then((r) => r, (e) => ({ error: e }))));
        merk("org:aufgaben", org.aufgaben);
      };
      await schreiben(aend);
      const vorher = new Map(org.aufgaben.map((a) => [a.id, a.geplant]));
      // (im Notfallplan erst einmal ohne Meldung: Folgt gleich der strenge zweite Durchgang, zählt nur dessen Ergebnis)
      const meldung = ids.size ? await org.planen(ids, true, true, modus && !eng) : undefined;
      // Im Notfallplan müssen die Lerneinheiten aus „zuerst“ vor ihrer Klausur liegen. Ist die Zeit sehr knapp, nehmen sich die Fächer mit
      // gestaffelten Fristen gegenseitig die frühen Lernzeiten weg – dann noch einmal, streng nach Klausurtermin (das nächste Fach zuerst).
      if (modus && !eng && ids.size) {
        const klausurVon = new Map<string, number>(KURSE.map((k) => [k.id, Date.parse(this.klausur(k))]));
        const vorn = org.aufgaben.filter((a) => ids.has(a.id) && !a.erledigt && a.prio !== 3 && !!a.lektion);
        const kl = (a: (typeof vorn)[number]) => klausurVon.get(a.lektion!.split("/")[0]) ?? Infinity;
        if (vorn.some((a) => !a.geplant || Date.parse(a.geplant) + a.dauer_min * 60_000 > kl(a))) {
          merk("lern:plan-eng", true);
          const neu = new Map<string, Record<string, unknown>>();
          for (const a of vorn) { if (a.prio === 1 || kl(a) === Infinity) continue; const frist = tagKey(plusTage(tagBeginn(kl(a)), -1)); if (a.frist !== frist) neu.set(a.id, { frist }); }
          if (neu.size) { await schreiben(neu); await org.planen(ids, true, true); } else meldung?.();
        } else meldung?.();
      }
      const verschoben = org.aufgaben.filter((a) => ids.has(a.id) && vorher.get(a.id) !== a.geplant).length, geaendert = verschoben + [...aend.values()].filter((z) => "erledigt" in z).length + neuGelesen.length;
      this.#planSicherung = geaendert ? [...sicherung.values()] : []; this.planRuecknehmbar = geaendert > 0;
      // der Kalender trägt jetzt den neuen Rang: merken, was zurücksteht
      if (modus && sitzung.einst.notfall && sitzung.einst.hintenZuletzt !== hintenJetzt) await sitzung.einstSpeichern({ ...sitzung.einst, hintenZuletzt: hintenJetzt });
      merk("lern:plan-merkmal", this.#planMerkmal());
      return { geaendert };
    } finally { this.planGleichtAn = false; }
  }
  /** Das letzte Angleichen zurücknehmen (Zeiten, Fristen, Rang und Haken der Lerneinheiten wie davor) */
  async planZurueck() {
    const s = this.#planSicherung; if (!s.length || org.plant) return;
    this.#planSicherung = []; this.planRuecknehmbar = false;
    const m = new Map(s.map((z) => [z.id, z]));
    org.aufgaben = org.aufgaben.map((a) => { const z = m.get(a.id); return z ? { ...a, geplant: z.geplant, frist: z.frist, position: z.position, fixiert: z.fixiert, erledigt: z.erledigt, prio: z.prio } : a; });
    for (let i = 0; i < s.length; i += 20) await Promise.all(s.slice(i, i + 20).map((z) => sb.from("org_aufgaben").update({ geplant: z.geplant, frist: z.frist, position: z.position, fixiert: z.fixiert, erledigt: z.erledigt, prio: z.prio }).eq("id", z.id).then((r) => r, (e) => ({ error: e }))));
    merk("org:aufgaben", org.aufgaben); merk("lern:plan-merkmal", this.#planMerkmal());
    daten.melden("Lernplan wie vorher");
  }

  /** Notfallplan einschalten: fehlende Lerneinheiten für „zuerst“ anlegen und den Kalender danach ordnen */
  async notfallAnwenden(): Promise<{ geaendert: number; neu: number } | null> {
    if (this.planGleichtAn || org.plant || !auth.session) return null;
    // Merkzettel für die Beständigkeit: das, was gerade auf der Seite stand – beim Umbau des Kalenders verschiebt sich die freie Zeit leicht,
    // und ein Fach an der Kante soll deswegen nicht gleich die Seite wechseln
    if (!sitzung.einst.notfall && !(await sitzung.einstSpeichern({ ...sitzung.einst, notfall: true, hintenZuletzt: this.#hintenBei(sitzung.einst.hinten) }))) return null;
    merk("lern:plan-eng", false);   // neu prüfen, ob die gestaffelte Verteilung passt
    const r = await this.planAnlegen(KURSE.map((k) => k.id), true), a = await this.planAngleichen(false);
    this.#planSicherung = []; this.planRuecknehmbar = false;   // zurück geht es hier über „Zurück zum vollen Plan“
    return { geaendert: a?.geaendert ?? 0, neu: r.neu };
  }
  /** Notfallplan ausschalten: alle Lerneinheiten wieder gleich wichtig und in Kursreihenfolge */
  async notfallAus(): Promise<{ geaendert: number } | null> {
    if (this.planGleichtAn || org.plant || !auth.session) return null;
    if (!(await sitzung.einstSpeichern({ ...sitzung.einst, notfall: false, hintenZuletzt: "" }))) return null;
    merk("lern:plan-eng", false);
    const zurueck = org.aufgaben.filter((a) => !a.erledigt && a.lektion && !a.lektion.endsWith("/pruefung") && a.prio !== 2);
    if (zurueck.length) {
      const ids = new Set(zurueck.map((a) => a.id));
      org.aufgaben = org.aufgaben.map((a) => (ids.has(a.id) ? { ...a, prio: 2 as const } : a));
      for (let i = 0; i < zurueck.length; i += 20) await Promise.all(zurueck.slice(i, i + 20).map((a) => sb.from("org_aufgaben").update({ prio: 2 }).eq("id", a.id).then((r) => r, (e) => ({ error: e }))));
      merk("org:aufgaben", org.aufgaben);
    }
    const a = await this.planAngleichen(false);
    this.#planSicherung = []; this.planRuecknehmbar = false;
    return { geaendert: (a?.geaendert ?? 0) + zurueck.length };
  }
  /** Kapitel im Notfallplan vorziehen oder wieder einreihen. bis: Tag, nach dem es sich von selbst wieder einreiht (Zwischenziel).
   *  Ist der Notfallplan aktiv, ordnet sich der Kalender gleich mit. */
  async kapitelVor(k: KursId, kapitel: string | string[], an: boolean, bis?: string) {
    const h = this.heute(), s = (Array.isArray(kapitel) ? kapitel : [kapitel]).map((c) => `${k}/${c}`);
    // abgelaufene Einträge räumt jede Änderung mit auf
    const vor = sitzung.einst.vor.filter((x) => { const [kap, ende] = x.split("@"); return !s.includes(kap) && (!ende || ende >= h); });
    if (!(await sitzung.einstSpeichern({ ...sitzung.einst, vor: an ? [...vor, ...s.map((x) => (bis ? `${x}@${bis}` : x))] : vor }))) return false;
    if (sitzung.einst.notfall && auth.session && !this.planGleichtAn && !org.plant) {
      await this.planAnlegen(KURSE.map((x) => x.id), true); await this.planAngleichen(false);
      this.#planSicherung = []; this.planRuecknehmbar = false;
    }
    return true;
  }

  /** Notfallplan: festlegen, welches Fach zurücksteht ("" = automatisch, "keins" = keines). Ist der Notfallplan aktiv, ordnet sich der Kalender gleich mit. */
  async hintenWaehlen(wert: "" | "keins" | KursId) {
    if (sitzung.einst.hinten === wert) return true;
    // neu gewählt: Der Merkzettel für die Beständigkeit ist die frische Rechnung zu dieser Wahl (nicht mehr, was vorher zurückstand)
    if (!(await sitzung.einstSpeichern({ ...sitzung.einst, hinten: wert, hintenZuletzt: sitzung.einst.notfall ? this.#hintenBei(wert) : "" }))) return false;
    if (sitzung.einst.notfall && auth.session && !this.planGleichtAn && !org.plant) {
      await this.planAnlegen(KURSE.map((x) => x.id), true); await this.planAngleichen(false);
      this.#planSicherung = []; this.planRuecknehmbar = false;
    }
    return true;
  }

  /** Original-Skript öffnen, auf Wunsch an einer Folie */
  async skriptOeffnen(datei: string, seite?: number) {
    const uid = auth.session?.user.id; if (!uid) return;
    const { data, error } = await sb.storage.from("organizer").createSignedUrl(`${uid}/skripte/${datei}`, 3600);
    if (error || !data?.signedUrl) { daten.melden("Skript nicht gefunden", undefined, true); return; }
    const url = data.signedUrl + (seite ? `#page=${seite}` : "");
    if (istDesktop()) { const { openUrl } = await import("@tauri-apps/plugin-opener"); await openUrl(url); }
    else window.open(url, "_blank", "noopener");
  }
  /** Fertiges PDF aus dem eigenen Speicher öffnen (z. B. das Vorabend-Blatt: lernen/pdf/vorabend-<fach>.pdf) */
  async pdfOeffnen(name: string, dateiname?: string) {
    const uid = auth.session?.user.id; if (!uid) return false;
    const { data, error } = await sb.storage.from("organizer").createSignedUrl(`${uid}/lernen/pdf/${name}.pdf`, 3600, dateiname ? { download: dateiname } : undefined);
    if (error || !data?.signedUrl) return false;
    if (istDesktop()) { const { openUrl } = await import("@tauri-apps/plugin-opener"); await openUrl(data.signedUrl); }
    else window.open(data.signedUrl, "_blank", "noopener");
    return true;
  }
  /** Erste Folienangabe einer Quelle („Skript Folien 45–58“ → 45) */
  folie = (quelle?: string) => { const m = quelle?.match(/Folien?\s+(\d+)/i) ?? quelle?.match(/\bF\s?(\d+)/) ?? quelle?.match(/\bS(?:eiten?|\.)\s*(\d+)/); return m ? Number(m[1]) : undefined; };

  // ---------- Fehlerheft: jede falsche (oder nur mit Hilfe gelöste) Antwort, bis sie wieder richtig beantwortet ist
  /** Alle Einträge, neueste zuerst: die mitgeschriebenen und – für Fehler von früher – die aus dem Lernstand (zuletzt falsch beantwortet) */
  fehlerListe = $derived.by((): Fehler[] => {
    const out = Object.values(this.fehler).filter((f) => !KEIN_FEHLER.test(f.schluessel));
    for (const s of Object.values(this.stand)) if (s.box === 1 && s.falsch > 0 && s.zuletzt && !this.fehler[s.schluessel] && !/^(gelesen|vok|formel|gen):/.test(s.schluessel))
      out.push({ schluessel: s.schluessel, anzahl: s.falsch, zuerst: s.zuletzt, zuletzt: s.zuletzt, anteil: 0, antwort: null, behoben: null, art: null, notiz: null, alt: true });
    return out.sort((a, b) => b.zuletzt.localeCompare(a.zuletzt));
  });
  fehlerOffen = $derived(this.fehlerListe.filter((f) => !f.behoben));
  /** Offene Fehler vom letzten Lerntag vor heute – damit beginnt der Tag („deine Fehler von gestern“) */
  fehlerVomLetztenTag = $derived.by((): { tag: string; liste: Fehler[] } | null => {
    const h = this.heute(), alt = this.fehlerOffen.filter((f) => tagKey(f.zuletzt) < h);
    if (!alt.length) return null;
    const tag = alt.reduce((m, f) => (tagKey(f.zuletzt) > m ? tagKey(f.zuletzt) : m), "");
    return { tag, liste: alt.filter((f) => tagKey(f.zuletzt) === tag) };
  });
  #fehlerBuchen(schluessel: string, anteil: number, vorher: Stand | undefined, z?: AntwortZusatz) {
    if (KEIN_FEHLER.test(schluessel)) return;
    const jetzt = new Date().toISOString(), da = this.fehler[schluessel];
    const frueher = !da && !!vorher && vorher.box === 1 && vorher.falsch > 0 && !!vorher.zuletzt && !schluessel.startsWith("gen:");   // Fehler von früher, noch ohne eigene Zeile
    if (anteil < 1) {
      this.#fehlerSpeichern({ schluessel, anzahl: (da?.anzahl ?? (frueher ? vorher!.falsch : 0)) + 1, zuerst: da?.zuerst ?? (frueher ? vorher!.zuletzt! : jetzt), zuletzt: jetzt, anteil: Math.min(0.99, Math.max(0, anteil)),
        antwort: kompakt(z), behoben: null, art: da?.art ?? null, notiz: da?.notiz ?? null });
    } else if (da ? !da.behoben : frueher) {
      this.#fehlerSpeichern({ ...(da ?? { schluessel, anzahl: vorher!.falsch, zuerst: vorher!.zuletzt!, zuletzt: vorher!.zuletzt!, anteil: 0, antwort: null, art: null, notiz: null }), behoben: jetzt });
    }
  }
  #fehlerSpeichern(f: Fehler) {
    const { alt: _alt, ...zeile } = f;
    this.fehler = merk("lern:fehler", { ...this.fehler, [f.schluessel]: zeile });
    merk("lern:fehler-offen", [...new Set([...lies<string[]>("lern:fehler-offen", []), f.schluessel])]);
    this.#fehlerNachtragen();
  }
  #traegtNach = false;
  /** Vorgemerkte Einträge hochladen – ohne Netz bleiben sie vorgemerkt und gehen beim nächsten Laden mit */
  async #fehlerNachtragen() {
    const uid = auth.session?.user.id; if (!uid || this.#traegtNach) return;
    this.#traegtNach = true;
    try {
      for (let runde = 0; runde < 5; runde++) {
        const offen = lies<string[]>("lern:fehler-offen", []), zeilen = offen.map((k) => this.fehler[k]).filter(Boolean);
        if (!zeilen.length) { if (offen.length) merk("lern:fehler-offen", []); return; }
        const sende = (l: Fehler[]) => sb.from("org_lernfehler").upsert(l.map(({ alt: _alt, ...z }) => ({ user_id: uid, ...z })), { onConflict: "user_id,schluessel" }).then((x) => x.error, (e) => ({ code: "", message: String(e) }));
        let gesendet = new Map(zeilen.map((z) => [z.schluessel, z]));
        if (await sende(zeilen)) {
          // Eine einzelne Zeile darf nicht alle aufhalten: einzeln senden. Lehnt die Datenbank eine Zeile wegen ihres Inhalts ab
          // (Regelverstoß, SQL-Fehlerklassen 22 und 23), geht sie ohne die gespeicherte Antwort – und wenn auch das nicht geht, bleibt
          // sie nur auf diesem Gerät. Bei allem anderen (kein Netz, Anmeldung abgelaufen) bleibt alles vorgemerkt.
          const inhalt = (e: { code?: string } | null) => !!e && /^2[23]/.test(e.code ?? "");
          gesendet = new Map();
          for (const z of zeilen) {
            let e = await sende([z]);
            if (inhalt(e) && z.antwort) e = await sende([{ ...z, antwort: null }]);
            if (e && !inhalt(e)) return;
            gesendet.set(z.schluessel, z);
          }
        }
        // was sich während des Hochladens noch einmal geändert hat, bleibt vorgemerkt
        const rest = lies<string[]>("lern:fehler-offen", []).filter((k) => this.fehler[k] !== gesendet.get(k));
        merk("lern:fehler-offen", rest);
        if (!rest.length) return;
      }
    } finally { this.#traegtNach = false; }
  }
  /** Eigene Einordnung und Notiz zu einem Fehler (legt die Zeile an, wenn der Eintrag bisher nur aus dem Lernstand kam) */
  fehlerNotiz(f: Fehler, neu: { art?: FehlerArt | null; notiz?: string | null }) {
    this.#fehlerSpeichern({ ...(this.fehler[f.schluessel] ?? f), ...("art" in neu ? { art: neu.art ?? null } : {}), ...("notiz" in neu ? { notiz: neu.notiz?.trim().slice(0, 600) || null } : {}) });
  }

  // ---------- Schreiben
  async #speichern(z: Stand[]) {
    const uid = auth.session?.user.id; if (!uid || !z.length) return;
    const r = await sb.from("org_lernstand").upsert(z.map((s) => ({ user_id: uid, ...s })), { onConflict: "user_id,schluessel" });
    if (r.error) daten.melden("Lernstand nicht gespeichert: " + r.error.message, undefined, true);
  }
  async antwort(k: KursKopf, schluessel: string, anteil: number, zusatz?: AntwortZusatz) {
    sitzung.frage(anteil);
    const vorher = this.stand[schluessel], s = weiter(vorher, schluessel, anteil, this.heute(), this.bis(k));
    this.stand = { ...this.stand, [schluessel]: s }; merk("lern:stand", this.stand);
    this.#fehlerBuchen(schluessel, anteil, vorher, zusatz);
    await this.#speichern([s]);
    return s;
  }
  async alsGelesen(k: KursId, l: string) {
    const schluessel = `gelesen:${k}/${l}`; if (this.stand[schluessel]) return;
    const s: Stand = { schluessel, box: 0, faellig: null, richtig: 0, falsch: 0, zuletzt: new Date().toISOString() };
    this.stand = { ...this.stand, [schluessel]: s }; merk("lern:stand", this.stand);
    await this.#speichern([s]);
    // passende Aufgabe im Plan abhaken
    const a = org.aufgaben.find((x) => !x.erledigt && x.lektion === `${k}/${l}`);
    if (a) await org.erledigen(a, true);
  }
  async laufSpeichern(l: Omit<Lauf, "id" | "erstellt">) {
    const z = { id: crypto.randomUUID(), erstellt: new Date().toISOString(), ...l };
    this.laeufe = [z, ...this.laeufe]; merk("lern:laeufe", this.laeufe);
    const r = await sb.from("org_pruefungslauf").insert({ ...z, user_id: auth.session?.user.id });
    if (r.error) daten.melden("Prüfung nicht gespeichert: " + r.error.message, undefined, true);
    const a = org.aufgaben.filter((x) => !x.erledigt && x.lektion === `${l.kurs}/pruefung`).sort((x, y) => (x.frist ?? "").localeCompare(y.frist ?? ""))[0];
    if (a) await org.erledigen(a, true);
  }
}

export const lernen = new Lernen();
