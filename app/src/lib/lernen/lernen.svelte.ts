// Lernstand: was du schon kannst, was heute fällig ist, wie weit jeder Kurs ist.
// Inhalte (Kurse) werden erst beim Öffnen geladen; der Lernstand liegt in org_lernstand.
import { sb } from "../supabase";
import { auth } from "../auth.svelte";
import { daten } from "../daten.svelte";
import { lies, merk } from "../speicher";
import { org } from "../organizer/org.svelte";
import { tagBeginn, tagKey, plusTage } from "../organizer/zeit";
import { norm } from "../organizer/schnell";
import { beherrschung, weiter } from "./pruefen";
import { istDesktop } from "../appupdate.svelte";
import { sitzung } from "../organizer/sitzung.svelte";
import { KURSE, type Frage, type Kurs, type KursId, type KursKopf, type Lektion, type Stand } from "./typen";

// Die Inhalte liegen privat im eigenen Speicher (organizer/<user>/lernen/<kurs>.json), nicht im öffentlichen Code.
// Erst die gemerkte Fassung (sofort, auch offline), dann im Hintergrund die neueste.
const CACHE = "lernen-v1";
async function ausCache(id: KursId): Promise<Kurs | null> {
  try { const c = await caches.open(CACHE); const r = await c.match(`/lernen/${id}.json`); return r ? await r.json() : null; } catch { return null; }
}
async function inCache(id: KursId, text: string) {
  try { const c = await caches.open(CACHE); await c.put(`/lernen/${id}.json`, new Response(text, { headers: { "content-type": "application/json" } })); } catch { /* ohne Cache weiter */ }
}
async function ausSpeicher(id: KursId): Promise<{ kurs: Kurs; text: string } | null> {
  const uid = auth.session?.user.id; if (!uid) return null;
  const r = await sb.storage.from("organizer").download(`${uid}/lernen/${id}.json`);
  if (r.error || !r.data) return null;
  const text = await r.data.text();
  try { return { kurs: JSON.parse(text), text }; } catch { return null; }
}

/** Zeit für eine Lektion im Plan: Lesen + Abfrage (etwa 35 Sekunden je Frage), auf 5 Minuten gerundet */
// Tabellen zum Selbstausfüllen zählen nicht mit: Sie sind zusätzliches Praxis-Training und würden den ohnehin vollen Lernplan weiter aufblähen.
export const lektionsDauer = (l: Lektion) => Math.max(15, Math.ceil((l.dauer_min + l.fragen.filter((f) => f.typ !== "tabelle").length * 0.6) / 5) * 5);
export type Lauf = { id: string; kurs: KursId; punkte: number; max: number; dauer_s: number; fehler: string[]; erstellt: string };
type PlanSicher = { id: string; geplant: string | null; frist: string | null; position: number; fixiert: boolean; erledigt: string | null };
export type Eintrag = { kurs: Kurs; lektion: Lektion; frage: Frage; schluessel: string };

class Lernen {
  stand = $state<Record<string, Stand>>(lies("lern:stand", {}));
  laeufe = $state<Lauf[]>(lies("lern:laeufe", []));
  kurse = $state<Partial<Record<KursId, Kurs>>>({});
  geladen = $state(false);
  #warte = new Map<KursId, Promise<Kurs>>();

  async laden() {
    const [s, l] = await Promise.all([
      sb.from("org_lernstand").select("schluessel,box,faellig,richtig,falsch,zuletzt").limit(10000),
      sb.from("org_pruefungslauf").select("*").order("erstellt", { ascending: false }).limit(200),
    ]);
    if (s.error || l.error) { if (!this.geladen) daten.melden("Lernstand nicht geladen: " + (s.error ?? l.error)!.message, undefined, true); return; }
    this.stand = Object.fromEntries(((s.data ?? []) as Stand[]).map((x) => [x.schluessel, x]));
    this.laeufe = ((l.data ?? []) as any[]).map((x) => ({ ...x, punkte: Number(x.punkte), max: Number(x.max) }));
    this.geladen = true; merk("lern:stand", this.stand); merk("lern:laeufe", this.laeufe);
  }

  fehlt = $state<KursId[]>([]);
  kurs(id: KursId): Promise<Kurs | null> {
    const da = this.kurse[id]; if (da) return Promise.resolve(da);
    let p = this.#warte.get(id);
    if (!p) {
      p = (async () => {
        const alt = await ausCache(id);
        if (alt) this.kurse = { ...this.kurse, [id]: alt };
        const neu = await ausSpeicher(id).catch(() => null);
        if (neu && neu.kurs.stand !== alt?.stand) { this.kurse = { ...this.kurse, [id]: neu.kurs }; inCache(id, neu.text); }
        if (!alt && !neu) { this.fehlt = [...new Set([...this.fehlt, id])]; this.#warte.delete(id); return null; }
        return this.kurse[id]!;
      })() as Promise<Kurs>;
      this.#warte.set(id, p);
    }
    return p;
  }
  alleLaden() { return Promise.all(KURSE.map((k) => this.kurs(k.id))); }

  /** Lektion mit Kapitel, Nachbarn und Position im Kurs */
  finde(k: Kurs, id: string) {
    const alle = k.kapitel.flatMap((c) => c.lektionen.map((l) => ({ kapitel: c, lektion: l })));
    const i = alle.findIndex((x) => x.lektion.id === id);
    if (i < 0) return null;
    return { ...alle[i], nr: i + 1, gesamt: alle.length, vor: alle[i - 1]?.lektion ?? null, nach: alle[i + 1]?.lektion ?? null };
  }
  /** Lektionen ohne Aufgabe im Plan (noch nicht gelesen) */
  ungeplant(id: KursId) {
    const k = this.kurse[id]; if (!k) return 0;
    const da = new Set(org.aufgaben.filter((a) => a.lektion?.startsWith(id + "/")).map((a) => a.lektion));
    return k.kapitel.flatMap((c) => c.lektionen).filter((l) => l.art !== "uebung" && !da.has(`${id}/${l.id}`) && !this.gelesen(id, l.id)).length;
  }
  /** Geplante Termine der Lektionen aus dem Organizer (Aufgaben mit Lektion) */
  plan(k: KursId) {
    const m = new Map<string, { geplant: string | null; erledigt: boolean; id: string }>();
    for (const a of org.aufgaben) if (a.lektion?.startsWith(k + "/")) { const id = a.lektion.slice(k.length + 1), alt = m.get(id); if (!alt || (a.geplant ?? "") < (alt.geplant ?? "~")) m.set(id, { geplant: a.geplant, erledigt: !!a.erledigt, id: a.id }); }
    return m;
  }

  // ---------- Schlüssel
  key = (k: KursId, l: string, f: string) => `${k}/${l}/${f}`;
  heute = () => tagKey(org.jetzt);

  /** Klausurtermin: aus dem Kalender (Fach + Klausur), sonst der bekannte Termin */
  klausur(k: KursKopf): string {
    const fach = this.fach(k);
    const t = fach && org.termine.filter((x) => x.art === "klausur" && x.fach_id === fach.id).sort((a, b) => a.start.localeCompare(b.start)).find((x) => Date.parse(x.ende) > org.jetzt);
    return t?.start ?? k.klausur;
  }
  fach(k: KursKopf) { const n = k.fach.map(norm); return org.faecher.find((f) => n.includes(norm(f.name)) || (f.name_lang && n.includes(norm(f.name_lang)))) ?? null; }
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
  /** Nächste Lektion: erste, die noch nicht gelesen oder noch nicht sicher ist */
  naechste(k: Kurs): Lektion | null {
    for (const c of k.kapitel) for (const l of c.lektionen) if (l.art !== "uebung" && (!this.gelesen(k.id, l.id) || this.lektionStand(k, l) < 0.5)) return l;   // freiwillige Übungen lenken den roten Faden nicht um
    return null;
  }

  /** Offene Lektions-Aufgaben, deren Dauer nicht mehr zur (inzwischen aktualisierten) Lektion passt */
  veraltet(id: KursId) {
    const k = this.kurse[id]; if (!k) return [];
    const m = new Map<string, Lektion>(k.kapitel.flatMap((c) => c.lektionen).map((l) => [`${id}/${l.id}`, l]));
    return org.aufgaben.filter((a) => !a.erledigt && a.lektion && m.has(a.lektion) && lektionsDauer(m.get(a.lektion)!) !== a.dauer_min);
  }

  // ---------- Lernplan im Organizer: je Lektion eine Aufgabe (mit Link), Fristen gestaffelt bis 3 Tage vor der Klausur,
  // dazu zwei Prüfungssimulationen. Danach plant der Organizer alles in freie Lernzeit.
  // Gibt es schon einen Plan und die Lerninhalte wurden aktualisiert, wird er nachgezogen: neue Lektionen (z. B. Lernchecks)
  // kommen direkt hinter die Lektion davor im selben Kapitel, geänderte Lernzeiten werden übernommen, dann wird alles neu verteilt.
  async planAnlegen(ids: KursId[]) {
    const neu = new Set<string>(); let n = 0, angepasst = 0, nachtrag = false;
    for (const id of ids) {
      const k = await this.kurs(id); if (!k) continue;
      const kopf = KURSE.find((x) => x.id === id)!, fach = this.fach(kopf);
      for (const a of this.veraltet(id)) {
        const l = k.kapitel.flatMap((c) => c.lektionen).find((x) => `${id}/${x.id}` === a.lektion); if (!l) continue;
        if (await org.aufgabeSpeichern({ ...a, dauer_min: lektionsDauer(l) }, false)) { angepasst++; nachtrag = true; }
      }
      const meine = org.aufgaben.filter((a) => a.lektion?.startsWith(id + "/"));
      const vorhanden = new Set(meine.map((a) => a.lektion!)), hatPlan = meine.some((a) => !a.lektion!.endsWith("/pruefung"));
      const lek = k.kapitel.flatMap((c) => c.lektionen).filter((l) => l.art !== "uebung" && !vorhanden.has(`${id}/${l.id}`) && !this.gelesen(id, l.id));   // Original-Übungen sind freiwillig
      const heute = tagBeginn(org.jetzt), klausur = tagBeginn(new Date(this.klausur(kopf)));
      const ende = plusTage(klausur, -3), spanne = Math.max(1, Math.round((ende.getTime() - heute.getTime()) / 86_400_000));
      for (let i = 0; i < lek.length; i++) {
        const l = lek[i]; let frist = tagKey(plusTage(heute, Math.max(0, Math.ceil(((i + 1) / lek.length) * spanne) - 1))), position = Date.now() / 1e6 + n++;
        if (hatPlan) {
          const kap = k.kapitel.find((c) => c.lektionen.includes(l))!;
          const davor = kap.lektionen.slice(0, kap.lektionen.indexOf(l)).map((x) => meine.find((a) => !a.erledigt && a.lektion === `${id}/${x.id}`)).filter((a) => !!a).pop();
          if (davor) { frist = davor.frist ?? frist; position = davor.position + 0.5; }
          else frist = tagKey(plusTage(heute, Math.min(2, spanne)));   // Kapitel schon durch: bald nachholen
          nachtrag = true;
        }
        const dauer = lektionsDauer(l);
        const r = await org.aufgabeSpeichern({ titel: `${kopf.titel}: ${l.titel}`.slice(0, 300), fach_id: fach?.id ?? null, dauer_min: dauer, frist, prio: 2, lektion: `${id}/${l.id}`, position }, false);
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
    if (nachtrag) await org.planen(undefined, true);   // der bestehende Plan hat sich geändert: alles neu verteilen, damit die Reihenfolge stimmt
    else if (neu.size) await org.planen(neu, true);
    return { neu: neu.size, angepasst };
  }

  // ---------- Lernplan ↔ Lernstand: Der Kalender soll immer dort ansetzen, wo du im Kurs wirklich stehst.
  //  · gelesene Lektion → ihre Aufgabe ist erledigt; abgehakte Lektions-Aufgabe → Lektion gilt als gelesen
  //  · die offenen Lektionen bleiben in Kursreihenfolge; Liegengebliebenes rückt nach vorn
  #offenerPlan(id: KursId) {
    const k = this.kurse[id]; if (!k) return null;
    const ord = new Map<string, number>(k.kapitel.flatMap((c) => c.lektionen).map((l, i) => [`${id}/${l.id}`, i]));
    const meine = org.aufgaben.filter((a) => a.lektion && ord.has(a.lektion));
    const offen = meine.filter((a) => !a.erledigt).sort((a, b) => ord.get(a.lektion!)! - ord.get(b.lektion!)!);
    return { k, ord, meine, offen };
  }
  /** Abweichungen eines Kurses zwischen Kalender und Lernstand */
  #versatz(id: KursId) {
    const x = this.#offenerPlan(id); if (!x) return null;
    const j = org.jetzt, lid = (a: { lektion?: string | null }) => a.lektion!.slice(id.length + 1), liegt = (a: { geplant: string | null; dauer_min: number }) => !!a.geplant && Date.parse(a.geplant) + a.dauer_min * 60_000 < j;
    const gelesenOffen = x.offen.filter((a) => this.gelesen(id, lid(a))).length;
    const abgehakt = x.meine.filter((a) => a.erledigt && !this.gelesen(id, lid(a))).length;
    const liegen = x.offen.filter(liegt).length;
    // Reihenfolge: geplante Zeiten der offenen Lektionen müssen in Kursreihenfolge aufsteigen
    // (Lernchecks dürfen ohne Termin sein; von Hand festgelegte künftige Zeiten bleiben, wie sie sind)
    let letzte = -Infinity, verdreht = false;
    for (const a of x.offen) {
      if (a.lektion!.includes("/lerncheck") || this.gelesen(id, lid(a)) || (a.fixiert && !liegt(a)) || !a.geplant) continue;
      const t = Date.parse(a.geplant); if (t < letzte) { verdreht = true; break; } letzte = t;
    }
    return { ...x, lid, liegt, gelesenOffen, abgehakt, liegen, verdreht };
  }
  /** Wo Plan und Lernstand auseinanderlaufen (leer = alles stimmt) */
  get planVersatz(): { kurs: KursId; titel: string; grund: string }[] {
    const out: { kurs: KursId; titel: string; grund: string }[] = [];
    for (const kopf of KURSE) {
      const v = this.#versatz(kopf.id); if (!v) continue;
      const grund = v.gelesenOffen ? `${v.gelesenOffen} gelesene ${v.gelesenOffen === 1 ? "Lektion steht" : "Lektionen stehen"} noch im Plan` : v.liegen ? `${v.liegen} ${v.liegen === 1 ? "Lerneinheit ist" : "Lerneinheiten sind"} liegengeblieben`
        : v.verdreht ? "die Reihenfolge im Kalender passt nicht zum Kurs" : v.abgehakt ? `${v.abgehakt} abgehakte ${v.abgehakt === 1 ? "Lektion zählt" : "Lektionen zählen"} noch nicht als gelesen` : "";
      if (grund) out.push({ kurs: kopf.id, titel: kopf.titel, grund });
    }
    return out;
  }
  /** Merkmal des Zustands, für den zuletzt angeglichen wurde (damit es nicht in Schleife läuft, wenn der Planer nichts mehr verbessern kann) */
  #planMerkmal() {
    return tagKey(org.jetzt) + "|" + KURSE.map((kopf) => { const v = this.#versatz(kopf.id); return v ? [v.offen.length, v.gelesenOffen, v.liegen, v.abgehakt, v.verdreht ? 1 : 0].join(":") : "-"; }).join("|");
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
      const sicherung = new Map<string, PlanSicher>(), ids = new Set<string>(), jetzt = new Date().toISOString();
      const merken = (a: (typeof org.aufgaben)[number]) => { if (!sicherung.has(a.id)) sicherung.set(a.id, { id: a.id, geplant: a.geplant, frist: a.frist, position: a.position, fixiert: a.fixiert, erledigt: a.erledigt }); };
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
        if (auto && !x.liegen && !x.verdreht && !x.gelesenOffen) continue;
        // offene Lektionen in Kursreihenfolge: Fristen von heute bis 3 Tage vor der Klausur staffeln
        const heute = tagBeginn(org.jetzt), ende = plusTage(tagBeginn(new Date(this.klausur(kopf))), -3), spanne = Math.max(1, Math.round((ende.getTime() - heute.getTime()) / 86_400_000));
        rest.forEach((a, i) => {
          if (auto && a.fixiert && !x.liegt(a)) return;
          const frist = tagKey(plusTage(heute, Math.max(0, Math.ceil(((i + 1) / rest.length) * spanne) - 1)));
          merken(a); ids.add(a.id);
          if (a.frist !== frist || a.position !== i) aend.set(a.id, { frist, position: i });
        });
      }
      if (neuGelesen.length) { this.stand = { ...this.stand, ...Object.fromEntries(neuGelesen.map((z) => [z.schluessel, z])) }; merk("lern:stand", this.stand); await this.#speichern(neuGelesen); }
      if (aend.size) {
        org.aufgaben = org.aufgaben.map((a) => (aend.has(a.id) ? { ...a, ...(aend.get(a.id) as object) } : a));
        const alle = [...aend.entries()];
        for (let i = 0; i < alle.length; i += 20) await Promise.all(alle.slice(i, i + 20).map(([id, z]) => sb.from("org_aufgaben").update(z).eq("id", id).then((r) => r, (e) => ({ error: e }))));
        merk("org:aufgaben", org.aufgaben);
      }
      const vorher = new Map(org.aufgaben.map((a) => [a.id, a.geplant]));
      if (ids.size) await org.planen(ids, true, true);
      const verschoben = org.aufgaben.filter((a) => ids.has(a.id) && vorher.get(a.id) !== a.geplant).length, geaendert = verschoben + [...aend.values()].filter((z) => "erledigt" in z).length + neuGelesen.length;
      this.#planSicherung = geaendert ? [...sicherung.values()] : []; this.planRuecknehmbar = geaendert > 0;
      merk("lern:plan-merkmal", this.#planMerkmal());
      return { geaendert };
    } finally { this.planGleichtAn = false; }
  }
  /** Das letzte Angleichen zurücknehmen (Zeiten, Fristen und Haken der Lerneinheiten wie davor) */
  async planZurueck() {
    const s = this.#planSicherung; if (!s.length || org.plant) return;
    this.#planSicherung = []; this.planRuecknehmbar = false;
    const m = new Map(s.map((z) => [z.id, z]));
    org.aufgaben = org.aufgaben.map((a) => { const z = m.get(a.id); return z ? { ...a, geplant: z.geplant, frist: z.frist, position: z.position, fixiert: z.fixiert, erledigt: z.erledigt } : a; });
    for (let i = 0; i < s.length; i += 20) await Promise.all(s.slice(i, i + 20).map((z) => sb.from("org_aufgaben").update({ geplant: z.geplant, frist: z.frist, position: z.position, fixiert: z.fixiert, erledigt: z.erledigt }).eq("id", z.id).then((r) => r, (e) => ({ error: e }))));
    merk("org:aufgaben", org.aufgaben); merk("lern:plan-merkmal", this.#planMerkmal());
    daten.melden("Lernplan wie vorher");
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
  /** Erste Folienangabe einer Quelle („Skript Folien 45–58“ → 45) */
  folie = (quelle?: string) => { const m = quelle?.match(/Folien?\s+(\d+)/i) ?? quelle?.match(/\bF\s?(\d+)/) ?? quelle?.match(/\bS(?:eiten?|\.)\s*(\d+)/); return m ? Number(m[1]) : undefined; };

  // ---------- Schreiben
  async #speichern(z: Stand[]) {
    const uid = auth.session?.user.id; if (!uid || !z.length) return;
    const r = await sb.from("org_lernstand").upsert(z.map((s) => ({ user_id: uid, ...s })), { onConflict: "user_id,schluessel" });
    if (r.error) daten.melden("Lernstand nicht gespeichert: " + r.error.message, undefined, true);
  }
  async antwort(k: KursKopf, schluessel: string, anteil: number) {
    sitzung.frage(anteil);
    const s = weiter(this.stand[schluessel], schluessel, anteil, this.heute(), this.bis(k));
    this.stand = { ...this.stand, [schluessel]: s }; merk("lern:stand", this.stand);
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
