// Signale des Lerntimers nach außen: Ton, Vibration und Benachrichtigung.
//  · Android-App: Benachrichtigungen werden beim Handy vorgemerkt und kommen auch bei gesperrtem Bildschirm (ab der Hülle mit „LocalNotifications“).
//  · Browser: Benachrichtigung, wenn der Tab im Hintergrund liegt. · Mac/Windows: Ton, und das Symbol im Dock bzw. in der Taskleiste meldet sich.
import { haptik } from "../haptik";

const cap = typeof window !== "undefined" ? (window as any).Capacitor : null;
const nativ = !!cap?.isNativePlatform?.();
const LN = () => (nativ ? cap?.Plugins?.LocalNotifications ?? null : null);
const istTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const KANAL = "lernen";

export type Erlaubnis = "ja" | "nein" | "offen" | "ohne";
/** Ob dieses Gerät Benachrichtigungen des Lerntimers zeigen kann – und ob es das schon darf */
export async function erlaubnis(fragen = false): Promise<Erlaubnis> {
  try {
    const p = LN();
    if (p) {
      let r = await p.checkPermissions();
      if (fragen && r?.display !== "granted" && r?.display !== "denied") r = await p.requestPermissions();
      return r?.display === "granted" ? "ja" : r?.display === "denied" ? "nein" : "offen";
    }
    if (nativ || istTauri || !("Notification" in window)) return "ohne";
    if (fragen && Notification.permission === "default") await Notification.requestPermission();
    return Notification.permission === "granted" ? "ja" : Notification.permission === "denied" ? "nein" : "offen";
  } catch { return "ohne"; }
}
/** Android: Benachrichtigungen lassen sich im Voraus vormerken (kommen auch, wenn die App nicht offen ist) */
export const kannVormerken = () => !!LN();

let kanalDa = false;
async function kanal() {
  const p = LN(); if (!p || kanalDa) return; kanalDa = true;
  try {
    await p.createChannel({ id: KANAL, name: "Lerntimer", description: "Pausen, Weiterlernen und Lern-Erinnerung", importance: 4, visibility: 1, vibration: true });
    p.addListener?.("localNotificationActionPerformed", (e: any) => { const h = e?.notification?.extra?.ziel; if (h) location.hash = h; });
  } catch { /* ohne Kanal: Standard */ }
}

export type Merk = { id: number; wann: number; titel: string; text: string; ziel?: string };
/** Vorgemerkte Benachrichtigungen dieser Nummern ersetzen (leere Liste = nur absagen). Nur Android. */
let kette: Promise<void> = Promise.resolve();
export function vormerken(ids: number[], neu: Merk[]) { kette = kette.then(() => vormerkenJetzt(ids, neu)); return kette; }   // nacheinander: sonst überholt ein Absagen das Vormerken davor
async function vormerkenJetzt(ids: number[], neu: Merk[]) {
  const p = LN(); if (!p) return;
  try {
    await p.cancel({ notifications: ids.map((id) => ({ id })) }).catch(() => {});
    const kommend = neu.filter((m) => m.wann > Date.now() + 1500);
    if (!kommend.length || (await erlaubnis()) !== "ja") return;
    await kanal();
    await p.schedule({ notifications: kommend.map((m) => ({ id: m.id, title: m.titel, body: m.text, channelId: KANAL, smallIcon: "ic_stat_medialyte",
      schedule: { at: new Date(m.wann).toISOString(), allowWhileIdle: true }, extra: { ziel: m.ziel ?? "#/o/heute" } })) });
  } catch { /* Timer läuft auch ohne Benachrichtigung */ }
}

// ---------- Ton (ohne Datei: kurze Glockenfolge)
let ctx: AudioContext | null = null;
/** Bei einem Tipp aufrufen, damit später Töne erlaubt sind */
export function tonBereit() {
  try { ctx ??= new (window.AudioContext ?? (window as any).webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume().catch(() => {}); } catch { /* ohne Ton */ }
}
const FOLGEN: Record<string, number[]> = { pause: [783.99, 659.25, 523.25], weiter: [523.25, 659.25, 783.99], fertig: [523.25, 659.25, 783.99, 1046.5] };
export function ton(art: "pause" | "weiter" | "fertig") {
  try {
    tonBereit(); const c = ctx; if (!c || c.state !== "running") return;
    FOLGEN[art].forEach((f, i) => {
      const t = c.currentTime + 0.02 + i * 0.19, o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.8);
    });
  } catch { /* ohne Ton */ }
}

/** Jetzt auf einen Phasenwechsel hinweisen (die App ist offen, vielleicht im Hintergrund) */
export async function signal(art: "pause" | "weiter" | "fertig", titel: string, text: string, mitTon: boolean) {
  haptik(art === "pause" ? "erfolg" : "mittel");
  // In der Android-App meldet sich die vorgemerkte Benachrichtigung selbst (mit Systemton) – nicht doppelt klingeln
  if (mitTon && !(kannVormerken() && (await erlaubnis()) === "ja")) ton(art);
  try {
    if (istTauri && !document.hasFocus()) { const { getCurrentWindow } = await import("@tauri-apps/api/window"); await getCurrentWindow().requestUserAttention(2); }
    else if (!nativ && !istTauri && document.hidden && "Notification" in window && Notification.permission === "granted") {
      const r = await navigator.serviceWorker?.getRegistration?.();
      const o = { body: text, tag: "lerntimer", icon: "icon-512.png", data: { ziel: "#/o/heute" } };
      if (r) await r.showNotification(titel, o); else new Notification(titel, o);
    }
  } catch { /* Hinweis in der App reicht */ }
}
