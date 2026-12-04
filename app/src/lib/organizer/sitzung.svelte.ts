// Lernsitzung: Timer mit Fokus- und Pausenphasen, der mitschreibt, wie lange wirklich gelernt wurde.
//  · Fokus läuft herunter → Pause startet von selbst → danach wartet die Sitzung auf „Weiter“.
//  · Im Lernbereich startet die Sitzung von allein (abschaltbar) und hält an, wenn nichts mehr passiert oder du den Bereich verlässt.
//  · Je gelerntem Abschnitt entsteht eine Zeile in org_lernzeit; daraus rechnen sich Tagesziel, Serie und Wochenübersicht.
// Gerechnet wird nur mit Zeitpunkten: Schläft das Gerät oder ist die App zu, holt der nächste Takt alles nach.
import { sb } from "../supabase";
import { auth } from "../auth.svelte";
import { daten } from "../daten.svelte";
import { lies, merk } from "../speicher";
import { haptik } from "../haptik";
import { MIN, plusTage, tagBeginn, tagKey, wochenBeginn, minuten, beiMinute, dauer } from "./zeit";
import * as melder from "./melder";

export type Art = "frei" | "aufgabe" | "lesen" | "abfrage" | "pruefung" | "arbeit";
/** Woran gelernt wird. pfad = Seite, auf der es weitergeht; ohnePause = nicht unterbrechen (Prüfungssimulation) */
export type Ziel = { art: Art; titel: string; fach_id?: string | null; kurs?: string | null; lektion?: string | null; aufgabe_id?: string | null; pfad?: string; ohnePause?: boolean };
export type Zeit = { id: string; start: string; ende: string; sek: number; art: Art; titel: string; fach_id: string | null; kurs: string | null; lektion: string | null; fragen: number; richtig: number };
/** notfall: Kalender und „Hier geht es weiter“ folgen dem Notfallplan (Wichtigstes zuerst); vor: vorgezogene Kapitel („kurs/kapitel“, für ein Zwischenziel mit Ablauftag „kurs/kapitel@JJJJ-MM-TT“) */
export type LernEinst = { fokus: number; pause: number; lang: number; runden: number; ziel: number; auto: boolean; ton: boolean; weiter: boolean; erinnerung: string; planAuto: boolean; notfall: boolean; vor: string[];
  /** Notfallplan: welches Fach zurücksteht, wenn die Zeit nicht für alle reicht – "" = automatisch, "keins" = alle gleich behandeln, sonst die Kurs-ID */
  hinten: string;
  /** Notfallplan aktiv: welche Fächer beim letzten Ordnen des Kalenders zurückstanden (Kurs-IDs mit Komma, "-" = keines, "" = noch nicht geordnet).
   *  Daran hält die Rechnung fest, damit ein Fach an der Kante nicht bei jeder kleinen Verschiebung die Seite wechselt. */
  hintenZuletzt: string };
export const LERN_STANDARD: LernEinst = { fokus: 25, pause: 5, lang: 20, runden: 4, ziel: 120, auto: true, ton: true, weiter: false, erinnerung: "", planAuto: true, notfall: false, vor: [], hinten: "", hintenZuletzt: "" };
export const RHYTHMEN = [
  { name: "Kurz", text: "25 Min. lernen, 5 Min. Pause", fokus: 25, pause: 5, lang: 20, runden: 4 },
  { name: "Lang", text: "50 Min. lernen, 10 Min. Pause", fokus: 50, pause: 10, lang: 30, runden: 3 },
];
export const PAUSEN_TIPPS = [
  "Steh auf und geh ein paar Schritte.", "Trink ein Glas Wasser.", "Schau aus dem Fenster in die Ferne – das entspannt die Augen.",
  "Schultern kreisen, Nacken dehnen.", "Fenster auf, kurz durchlüften.", "Handy liegen lassen: Die Pause soll den Kopf leeren, nicht füllen.",
];

type Halt = "ich" | "still" | "weg";
type Lauf = {
  ziel: Ziel; auto: boolean; begonnen: number;
  phase: "fokus" | "pause" | "bereit"; runde: number; lang: boolean;
  dauer: number;            // Länge der laufenden Phase (für den Ring)
  bis: number;              // Ende der laufenden Phase; im Zustand „bereit“: seit wann die Pause vorbei ist
  rest: number;             // angehalten: was vom Fokus noch übrig ist
  halt: Halt | null; haltSeit: number;
  abStart: number; abMs: number; abSeit: number | null; fragen: number; richtig: number;   // laufender Abschnitt
  gesamtMs: number;         // schon abgeschlossene Abschnitte dieser Sitzung
  aktion: number; draussen: number | null;
};
export type Hinweis = { art: "pause" | "weiter" | "still" | "weg" | "ende"; titel: string; text: string; tipp?: string };

const LAUF_KEY = "ml-s1:lernlauf",   // unter dem Vorzeichen des Gerätespeichers: wird beim Abmelden mit geleert
   STILL_NACH = 5 * MIN, WEG_NACH = 2 * MIN, IM_APP: Art[] = ["lesen", "abfrage", "pruefung"];
const IDS_TIMER = [9001, 9002], IDS_ERINNERUNG = [9101, 9102, 9103, 9104, 9105];
const gleich = (a: Ziel, b: Ziel) => a.art === b.art && a.titel === b.titel && (a.kurs ?? null) === (b.kurs ?? null) && (a.lektion ?? null) === (b.lektion ?? null) && (a.aufgabe_id ?? null) === (b.aufgabe_id ?? null);

class Sitzung {
  lauf = $state<Lauf | null>(null);
  jetzt = $state(Date.now());
  zeiten = $state<Zeit[]>(lies("lern:zeiten", []));
  einst = $state<LernEinst>({ ...LERN_STANDARD, ...lies<Partial<LernEinst>>("lern:einst", {}) });
  hinweis = $state<Hinweis | null>(null);
  offen = $state(false);            // großes Sitzungsfenster
  #uhr: number | undefined;
  #gemerkt = 0;
  #besuch = 0;
  #geladen = 0;

  constructor() {
    if (typeof window === "undefined") return;
    try { const roh = localStorage.getItem(LAUF_KEY); if (roh) this.lauf = JSON.parse(roh); } catch { /* frisch */ }
    const aktion = () => this.#aktion();
    for (const e of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(e, aktion, { passive: true, capture: true });
    addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      this.takt();
      if (this.#geladen && Date.now() - this.#geladen > 5 * MIN && auth.session) this.laden();   // am anderen Gerät Gelerntes nachholen
    });
    addEventListener("pagehide", () => this.#merken());
    if (this.lauf) { this.#uhrAn(); this.takt(); }
  }

  // ---------- Anzeige
  /** Verbleibende Zeit der Phase in ms (im Zustand „bereit“ negativ: so lange ist die Pause schon vorbei) */
  get rest() { const l = this.lauf; if (!l) return 0; if (l.phase === "bereit") return l.bis - this.jetzt; return l.halt ? l.rest : Math.max(0, l.bis - this.jetzt); }
  get anteil() { const l = this.lauf; if (!l || l.phase === "bereit" || l.ziel.ohnePause) return 1; return Math.max(0, Math.min(1, 1 - this.rest / l.dauer)); }
  get abschnittMs() { const l = this.lauf; return l ? l.abMs + (l.abSeit ? Math.max(0, this.jetzt - l.abSeit) : 0) : 0; }
  /** In dieser Sitzung gelernt (ms) */
  get gelerntMs() { return (this.lauf?.gesamtMs ?? 0) + this.abschnittMs; }
  /** Tipp für die laufende Pause */
  get tipp() { const l = this.lauf; return l ? PAUSEN_TIPPS[(l.runde + new Date(l.begonnen).getDate()) % PAUSEN_TIPPS.length] : ""; }
  get laeuft() { const l = this.lauf; return !!l && l.phase === "fokus" && !l.halt; }
  uhr(ms = this.rest) { const s = Math.max(0, Math.round(Math.abs(ms) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }

  // ---------- Auswertung
  #proTag = $derived.by(() => { const m = new Map<string, number>(); for (const z of this.zeiten) { const k = tagKey(z.start); m.set(k, (m.get(k) ?? 0) + z.sek); } return m; });
  sekAm(tag: string) { return this.#proTag.get(tag) ?? 0; }
  /** Heute gelernt in Minuten, die laufende Sitzung zählt mit */
  get heuteMin() { return (this.sekAm(tagKey(this.jetzt)) + this.abschnittMs / 1000) / 60; }
  /** Tage in Folge mit mindestens 10 Minuten (heute zählt, sobald es so weit ist; sonst bis gestern) */
  get serie() {
    const h = tagKey(this.jetzt), sek = (k: string) => this.sekAm(k) + (k === h ? this.abschnittMs / 1000 : 0);
    let n = 0, d = tagBeginn(this.jetzt);
    if (sek(h) < 600) d = plusTage(d, -1);
    while (sek(tagKey(d)) >= 600 && n < 400) { n++; d = plusTage(d, -1); }
    return n;
  }
  /** Sieben Tage ab Montag der Woche (versatz = −1: letzte Woche) */
  woche(versatz = 0) {
    const mo = plusTage(wochenBeginn(this.jetzt), versatz * 7), h = tagKey(this.jetzt);
    return Array.from({ length: 7 }, (_, i) => { const tag = tagKey(plusTage(mo, i)); return { tag, min: (this.sekAm(tag) + (tag === h ? this.abschnittMs / 1000 : 0)) / 60 }; });
  }
  /** Lernzeit je Fach seit einem Tag (Minuten, absteigend) */
  jeFach(seit: string) {
    const m = new Map<string, { fach_id: string | null; kurs: string | null; min: number; fragen: number; richtig: number }>();
    for (const z of this.zeiten) if (tagKey(z.start) >= seit) {
      const k = z.fach_id ?? z.kurs ?? "", x = m.get(k) ?? { fach_id: z.fach_id, kurs: z.kurs, min: 0, fragen: 0, richtig: 0 };
      x.min += z.sek / 60; x.fragen += z.fragen; x.richtig += z.richtig; m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.min - a.min);
  }

  // ---------- Laden und Speichern
  async laden() {
    this.#geladen = Date.now();
    const seit = plusTage(tagBeginn(Date.now()), -70).toISOString();
    const [z, e] = await Promise.all([
      sb.from("org_lernzeit").select("id,start,ende,sek,art,titel,fach_id,kurs,lektion,fragen,richtig").gte("start", seit).order("start", { ascending: false }).limit(4000),
      sb.from("org_einstellungen").select("lernen").maybeSingle(),
    ]);
    if (!z.error) {
      const offen = lies<Zeit[]>("lern:zeiten-offen", []), da = new Set(((z.data ?? []) as Zeit[]).map((x) => x.id));
      this.zeiten = merk("lern:zeiten", [...offen.filter((x) => !da.has(x.id)), ...((z.data ?? []) as Zeit[])]);
      if (offen.length) this.#nachtragen();
    }
    if (!e.error && e.data?.lernen && typeof e.data.lernen === "object") this.einst = merk("lern:einst", { ...LERN_STANDARD, ...(e.data.lernen as Partial<LernEinst>) });
    this.erinnerungPlanen();
  }
  async #nachtragen() {
    const uid = auth.session?.user.id; if (!uid) return;
    const offen = lies<Zeit[]>("lern:zeiten-offen", []); if (!offen.length) return;
    const r = await sb.from("org_lernzeit").upsert(offen.map((z) => ({ user_id: uid, ...z })), { onConflict: "id" });
    const fertig = new Set<string>();
    if (!r.error) for (const z of offen) fertig.add(z.id);
    else if (/^2[23]/.test(String((r.error as any).code ?? ""))) {
      // eine Zeile passt nicht zu den Regeln der Datenbank: einzeln nachtragen, damit sie die anderen nicht aufhält
      for (const z of offen) { const e = await sb.from("org_lernzeit").upsert({ user_id: uid, ...z }, { onConflict: "id" }); if (!e.error || /^2[23]/.test(String((e.error as any).code ?? ""))) fertig.add(z.id); }
    }
    if (fertig.size) merk("lern:zeiten-offen", lies<Zeit[]>("lern:zeiten-offen", []).filter((z) => !fertig.has(z.id)));
  }
  async #zeile(z: Zeit) {
    this.zeiten = merk("lern:zeiten", [z, ...this.zeiten]);
    merk("lern:zeiten-offen", [...lies<Zeit[]>("lern:zeiten-offen", []), z]);
    await this.#nachtragen();   // ohne Netz bleibt die Zeile vorgemerkt und wird beim nächsten Laden nachgetragen
    this.erinnerungPlanen();
  }
  async einstSpeichern(e: LernEinst) {
    const sauber: LernEinst = { fokus: grenze(e.fokus, 5, 180, 25), pause: grenze(e.pause, 1, 60, 5), lang: grenze(e.lang, 5, 90, 20), runden: grenze(e.runden, 2, 8, 4),
      ziel: grenze(e.ziel, 10, 720, 120), auto: !!e.auto, ton: !!e.ton, weiter: !!e.weiter, erinnerung: /^\d{2}:\d{2}$/.test(e.erinnerung) ? e.erinnerung : "", planAuto: e.planAuto !== false,
      notfall: !!e.notfall, vor: (Array.isArray(e.vor) ? e.vor : []).filter((x) => typeof x === "string" && /^(mathe|rewe|im|bwl)\/[a-z0-9-]{1,40}(@\d{4}-\d{2}-\d{2})?$/.test(x)).slice(0, 16),
      hinten: ["mathe", "rewe", "im", "bwl", "keins"].includes(e.hinten) ? e.hinten : "",
      hintenZuletzt: typeof e.hintenZuletzt === "string" && /^(-|(mathe|rewe|im|bwl)(,(mathe|rewe|im|bwl)){0,3})$/.test(e.hintenZuletzt) ? e.hintenZuletzt : "" };
    this.einst = merk("lern:einst", sauber);
    const r = await sb.from("org_einstellungen").upsert({ user_id: auth.session?.user.id, lernen: sauber });
    if (r.error) daten.melden("Timer-Einstellungen nicht gespeichert: " + r.error.message, undefined, true);
    this.erinnerungPlanen(); this.#vormerken();
    return !r.error;
  }

  // ---------- Steuerung
  /** Sitzung starten oder – wenn schon eine läuft – auf ein anderes Ziel wechseln */
  starten(ziel: Ziel, auto = false) {
    const n = Date.now();
    if (!auto) { melder.tonBereit(); melder.erlaubnis(true); }
    if (this.lauf) {
      this.#wechseln(ziel, n);
      // von Hand gestartet heißt: jetzt lernen – auch wenn gerade angehalten oder Pause war
      if (!auto) { const l = this.lauf; if (l.phase !== "fokus") this.weiter(); else if (l.halt) this.fortsetzen(); }
      return;
    }
    const d = this.einst.fokus * MIN;
    this.lauf = { ziel, auto, begonnen: n, phase: "fokus", runde: 1, lang: false, dauer: d, bis: n + d, rest: d, halt: null, haltSeit: 0,
      abStart: n, abMs: 0, abSeit: n, fragen: 0, richtig: 0, gesamtMs: 0, aktion: n, draussen: null };
    this.hinweis = null; this.jetzt = n; this.#uhrAn(); this.#geaendert();
    if (!auto) haptik("mittel");
  }
  /** Eine Lernseite wurde geöffnet (Lektion, Abfrage, Simulation): mitstoppen, wenn gewünscht */
  betreten(ziel: Ziel): number {
    const besuch = ++this.#besuch;
    if (this.lauf) this.#wechseln(ziel, Date.now());
    else if (this.einst.auto) this.starten(ziel, true);
    return besuch;
  }
  /** Die Lernseite wurde verlassen: Nach kurzer Zeit hält die Sitzung an. besuch = Rückgabe von betreten (eine neuere Seite gewinnt) */
  verlassen(besuch: number) { const l = this.lauf; if (besuch === this.#besuch && l && IM_APP.includes(l.ziel.art) && !l.draussen) { l.draussen = Date.now(); this.#merken(); } }
  /** Prüfungssimulation vorbei: Abschnitt speichern; für die Auswertung beginnt eine frische Fokusrunde (keine Pause über dem Ergebnis) */
  simulationEnde() {
    const l = this.lauf; if (!l || !l.ziel.ohnePause) return;
    const n = Date.now(), d = this.einst.fokus * MIN; this.#abschnittZu(n);
    l.ziel = { ...l.ziel, art: "abfrage", ohnePause: false };
    l.phase = "fokus"; l.dauer = d; l.bis = n + d; l.rest = d; l.halt = null; l.abStart = n; l.abSeit = n; l.aktion = n;
    this.#geaendert();
  }

  #wechseln(ziel: Ziel, n: number) {
    const l = this.lauf!;
    l.draussen = null; l.aktion = n;
    if (!gleich(l.ziel, ziel)) {
      const war = !!l.ziel.ohnePause;
      this.#abschnittZu(n); l.ziel = ziel;
      // Simulation ohne Unterbrechung; danach wieder eine frische Fokusrunde
      if (ziel.ohnePause || war) { const d = ziel.ohnePause ? 12 * 60 * MIN : this.einst.fokus * MIN; l.phase = "fokus"; l.dauer = d; l.bis = n + d; l.rest = d; l.halt = null; }
    }
    if (l.phase === "fokus") { if (l.halt && l.halt !== "ich") this.fortsetzen(); else if (!l.halt && !l.abSeit) { l.abSeit = n; l.abStart = n; } }
    else if (l.phase === "bereit") this.weiter();
    if (this.hinweis?.art === "weg" || this.hinweis?.art === "still") this.hinweis = null;
    this.#geaendert();
  }
  anhalten(grund: Halt = "ich", zeit = Date.now()) {
    const l = this.lauf; if (!l || l.phase !== "fokus" || l.halt) return;
    const t = Math.max(l.abSeit ?? zeit, Math.min(zeit, Date.now()));
    if (l.abSeit) l.abMs += t - l.abSeit;
    l.abSeit = null; l.rest = Math.max(0, l.bis - t); l.halt = grund; l.haltSeit = t;
    this.#geaendert();
  }
  fortsetzen() {
    const l = this.lauf; if (!l || l.phase !== "fokus" || !l.halt) return;
    const n = Date.now();
    l.halt = null; l.abSeit = n; if (!l.abMs) l.abStart = n; l.bis = n + l.rest; l.aktion = n; l.draussen = null;
    if (this.hinweis?.art === "still" || this.hinweis?.art === "weg") this.hinweis = null;
    this.#geaendert();
  }
  umschalten() { if (this.lauf?.halt) this.fortsetzen(); else this.anhalten(); }
  /** Jetzt Pause machen (auch vor Ablauf der Fokuszeit) */
  pauseJetzt(lang?: boolean) { const l = this.lauf; if (!l || l.phase !== "fokus") return; this.#inPause(Date.now(), lang, false); this.#geaendert(); }
  /** Nach der Pause (oder mittendrin) die nächste Fokusrunde starten */
  weiter() {
    const l = this.lauf; if (!l || l.phase === "fokus") return;
    const n = Date.now(), d = (l.ziel.ohnePause ? 12 * 60 : this.einst.fokus) * MIN;
    l.phase = "fokus"; l.runde += 1; l.dauer = d; l.bis = n + d; l.rest = d; l.halt = null; l.abStart = n; l.abMs = 0; l.abSeit = n; l.aktion = n;
    this.hinweis = null; melder.tonBereit(); this.#geaendert();
  }
  /** Pause verschieben: noch ein paar Minuten weiterlernen */
  laenger(min = 5) {
    const l = this.lauf; if (!l || l.phase === "fokus") return;
    const n = Date.now(), d = min * MIN;
    l.phase = "fokus"; l.dauer = d; l.bis = n + d; l.rest = d; l.halt = null; l.abStart = n; l.abMs = 0; l.abSeit = n; l.aktion = n;
    this.hinweis = null; this.#geaendert();
  }
  /** Frei weiterlernen (ohne Bezug zur App), wenn die Lernseite verlassen wurde */
  freiWeiter() {
    const l = this.lauf; if (!l) return;
    this.#abschnittZu(Date.now()); l.ziel = { art: "frei", titel: l.ziel.titel, fach_id: l.ziel.fach_id, kurs: l.ziel.kurs }; l.draussen = null;
    if (l.phase === "fokus") { if (l.halt) this.fortsetzen(); } else this.weiter();
    this.hinweis = null; this.#geaendert();
  }
  beenden(still = false, zeit = Date.now()) {
    const l = this.lauf; if (!l) return;
    this.#abschnittZu(zeit);
    const min = l.gesamtMs / MIN;
    this.lauf = null; this.offen = false; this.#uhrAus(); this.#geaendert();
    if (min >= 1) { this.hinweis = still ? { art: "ende", titel: "Sitzung beendet", text: `Gelernt: ${dauer(min)}. Die Sitzung wurde geschlossen, weil du länger weg warst.` } : null; if (!still) daten.melden(`Sitzung beendet: ${dauer(min)} gelernt`); }
    else this.hinweis = null;
  }
  /** Eine Frage wurde beantwortet (zählt für den laufenden Abschnitt) */
  frage(anteil: number) {
    const l = this.lauf; if (!l) return;
    if (l.phase !== "fokus") this.weiter(); else if (l.halt && l.halt !== "ich") this.fortsetzen();
    const j = this.lauf!; j.fragen += 1; if (anteil >= 1) j.richtig += 1; j.aktion = Date.now();
  }

  // ---------- Takt: Übergänge nachholen
  takt() {
    const n = Date.now(); this.jetzt = n;
    let l = this.lauf; if (!l) return;
    if (l.phase === "fokus" && !l.halt) {
      const imApp = IM_APP.includes(l.ziel.art);
      if (imApp && l.draussen && n - l.draussen > WEG_NACH) {
        this.anhalten("weg", l.draussen);
        this.hinweis = { art: "weg", titel: "Timer angehalten", text: "Du hast die Lernseite verlassen. Die Zeit seitdem zählt nicht mit." };
      } else if (imApp && !l.ziel.ohnePause && !l.draussen && n - l.aktion > STILL_NACH && l.aktion + MIN < l.bis) {
        this.anhalten("still", l.aktion + MIN);
        this.hinweis = { art: "still", titel: "Noch da?", text: `Seit ${Math.round((n - l.aktion) / MIN)} Minuten keine Eingabe – der Timer ist angehalten.` };
      } else if (!l.ziel.ohnePause && n >= l.bis) {
        this.#inPause(l.bis, undefined, n - l.bis < 2 * MIN);
      }
    }
    l = this.lauf; if (!l) return;
    if (l.phase === "pause" && n >= l.bis) {
      l.phase = "bereit";
      const frisch = n - l.bis < 2 * MIN;
      if (this.einst.weiter && frisch) { this.weiter(); if (this.einst.ton) melder.signal("weiter", "Weiter geht's", "Die nächste Runde läuft.", true); }
      else {
        this.hinweis = { art: "weiter", titel: "Pause vorbei", text: `Bereit für Runde ${l.runde + 1}?` };
        if (frisch) melder.signal("weiter", "Pause vorbei", "Weiter geht's mit der nächsten Runde.", this.einst.ton);
        this.#geaendert();
      }
    }
    l = this.lauf; if (!l) return;
    // Lange weg: Sitzung von selbst schließen (die Zeit ist längst gespeichert)
    if (l.phase === "bereit" && n - l.bis > 45 * MIN) this.beenden(true, l.bis);
    else if (l.phase === "fokus" && l.halt && n - l.haltSeit > (l.halt === "ich" ? 90 : 25) * MIN) this.beenden(true, l.haltSeit);
    else if (n - this.#gemerkt > 20_000) this.#merken();
  }
  #inPause(zeit: number, lang: boolean | undefined, melden: boolean) {
    const l = this.lauf!;
    this.#abschnittZu(zeit);
    const istLang = lang ?? l.runde % this.einst.runden === 0, d = (istLang ? this.einst.lang : this.einst.pause) * MIN;
    l.phase = "pause"; l.lang = istLang; l.dauer = d; l.bis = zeit + d; l.halt = null;
    const min = Math.round(d / MIN), tipp = this.tipp;
    this.hinweis = { art: "pause", titel: istLang ? `Große Pause: ${min} Minuten` : `Pause: ${min} Minuten`, text: `Runde ${l.runde} geschafft.`, tipp };
    if (melden) melder.signal("pause", `Pause: ${min} Minuten`, `Runde ${l.runde} geschafft. ${tipp}`, this.einst.ton);
    this.#geaendert();
  }
  #abschnittZu(zeit: number) {
    const l = this.lauf!; const ms = l.abMs + (l.abSeit ? Math.max(0, zeit - l.abSeit) : 0);
    if (ms >= 60_000 || (l.fragen > 0 && ms >= 15_000)) {
      const vorher = this.heuteMin;
      l.gesamtMs += ms;
      const z: Zeit = { id: crypto.randomUUID(), start: new Date(l.abStart).toISOString(), ende: new Date(Math.max(zeit, l.abStart + 1000)).toISOString(), sek: Math.min(43200, Math.max(1, Math.round(ms / 1000))),
        art: l.ziel.art, titel: l.ziel.titel.slice(0, 160), fach_id: l.ziel.fach_id ?? null, kurs: l.ziel.kurs ?? null, lektion: l.ziel.lektion ?? null, fragen: l.fragen, richtig: Math.min(l.richtig, l.fragen) };
      l.abMs = 0; l.abSeit = null;   // erst leeren, dann eintragen: sonst zählte die Zeit kurz doppelt
      this.#zeile(z);
      if (vorher < this.einst.ziel && vorher + ms / MIN >= this.einst.ziel) { haptik("erfolg"); daten.melden(`Tagesziel erreicht: ${dauer(this.einst.ziel)} gelernt`); }
    }
    l.abStart = zeit; l.abMs = 0; l.abSeit = null; l.fragen = 0; l.richtig = 0;
  }

  #aktion() {
    const l = this.lauf; if (!l) return;
    const n = Date.now();
    if (l.halt === "still" && !l.draussen) this.fortsetzen();
    l.aktion = n;
    if (this.einst.ton) melder.tonBereit();   // Töne sind nur erlaubt, wenn sie bei einer Eingabe freigeschaltet wurden
  }
  #uhrAn() { if (this.#uhr == null) this.#uhr = setInterval(() => this.takt(), 1000) as unknown as number; }
  #uhrAus() { clearInterval(this.#uhr); this.#uhr = undefined; }
  #merken() { this.#gemerkt = Date.now(); try { if (this.lauf) localStorage.setItem(LAUF_KEY, JSON.stringify(this.lauf)); else localStorage.removeItem(LAUF_KEY); } catch { /* egal */ } }
  #geaendert() { this.jetzt = Date.now(); this.#merken(); this.#vormerken(); }

  /** Android: Die nächsten Phasenwechsel beim Handy vormerken, damit sie auch bei gesperrtem Bildschirm ankommen */
  #vormerken() {
    if (!melder.kannVormerken()) return;
    const l = this.lauf, m: melder.Merk[] = [];
    if (l && !l.ziel.ohnePause) {
      if (l.phase === "fokus" && !l.halt) {
        const lang = l.runde % this.einst.runden === 0, p = lang ? this.einst.lang : this.einst.pause;
        m.push({ id: IDS_TIMER[0], wann: l.bis, titel: `Pause: ${p} Minuten`, text: `Runde ${l.runde} geschafft. Kurz aufstehen und durchatmen.` });
        if (!IM_APP.includes(l.ziel.art)) m.push({ id: IDS_TIMER[1], wann: l.bis + p * MIN, titel: "Pause vorbei", text: "Weiter geht's mit der nächsten Runde." });
      } else if (l.phase === "pause") m.push({ id: IDS_TIMER[1], wann: l.bis, titel: "Pause vorbei", text: "Weiter geht's mit der nächsten Runde." });
    }
    melder.vormerken(IDS_TIMER, m);
  }
  /** Android: tägliche Erinnerung für die nächsten Tage vormerken; für heute nur, solange noch nicht gelernt wurde */
  erinnerungPlanen(text?: string) {
    if (!melder.kannVormerken()) return;
    const m: melder.Merk[] = [], zeit = this.einst.erinnerung;
    if (zeit) for (let i = 0; i < IDS_ERINNERUNG.length; i++) {
      const tag = plusTage(tagBeginn(Date.now()), i), wann = beiMinute(tag, minuten(zeit)).getTime();
      if (i === 0 && this.sekAm(tagKey(tag)) >= 600) continue;
      m.push({ id: IDS_ERINNERUNG[i], wann, titel: "Zeit zum Lernen", text: i === 0 && text ? text : "Heute noch nicht gelernt. Eine Runde reicht für den Anfang.", ziel: "#/o/heute" });
    }
    melder.vormerken(IDS_ERINNERUNG, m);
  }
}
const grenze = (x: unknown, min: number, max: number, ersatz: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : ersatz; };

export const sitzung = new Sitzung();
