// Womit die nächste Lernsitzung startet: geplante Einheit, fällige Wiederholungen, nächste Lektion – und die Ziele dazu.
import { org } from "./org.svelte";
import { sitzung, type Ziel } from "./sitzung.svelte";
import { fehlerTagText, lernen } from "../lernen/lernen.svelte";
import { router } from "../router.svelte";
import { KURSE, type KursId, type Lektion } from "../lernen/typen";
import { MIN, tagKey, uhr } from "./zeit";
import type { Aufgabe } from "./typen";

export type Vorschlag = { id: string; ziel: Ziel; kopf: string; titel: string; unter: string; farbe: string; icon: string };

export function lektionsZiel(kid: KursId, l: Pick<Lektion, "id" | "titel">): Ziel {
  const kopf = KURSE.find((k) => k.id === kid)!;
  return { art: "lesen", titel: `${kopf.titel}: ${l.titel}`, kurs: kid, lektion: l.id, fach_id: lernen.fach(kopf)?.id ?? null, pfad: `/o/lernen/${kid}/${l.id}` };
}
export function kursZiel(kid: KursId | null, art: "abfrage" | "pruefung", titel: string, pfad: string, lektion?: string | null): Ziel {
  const kopf = kid ? KURSE.find((k) => k.id === kid)! : null;
  return { art, titel: kopf ? `${kopf.titel}: ${titel}` : titel, kurs: kid, lektion: lektion ?? null, fach_id: kopf ? lernen.fach(kopf)?.id ?? null : null, pfad, ohnePause: art === "pruefung" };
}
export function aufgabenZiel(a: Aufgabe): Ziel {
  if (a.lektion) {
    const [kid, lid] = a.lektion.split("/") as [KursId, string];
    if (lid === "pruefung") return kursZiel(kid, "abfrage", "Prüfungssimulation", `/o/lernen/pruefung/${kid}`);
    const l = lernen.kurse[kid] ? lernen.finde(lernen.kurse[kid]!, lid)?.lektion : null;
    if (l) return { ...lektionsZiel(kid, l), aufgabe_id: a.id };
    return { art: "lesen", titel: a.titel, kurs: kid, lektion: lid, fach_id: a.fach_id, aufgabe_id: a.id, pfad: `/o/lernen/${kid}/${lid}` };
  }
  return { art: a.arbeit_id ? "arbeit" : "aufgabe", titel: a.titel, fach_id: a.fach_id, aufgabe_id: a.id, pfad: a.arbeit_id ? `/o/arbeiten/${a.arbeit_id}` : undefined };
}

/** Sitzung für ein Ziel starten und – wenn es eine Seite dazu gibt – dorthin gehen */
export function lernStart(ziel: Ziel, oeffnen = true) {
  sitzung.starten(ziel);
  if (ziel.pfad && ziel.art !== "arbeit" && router.pfad !== ziel.pfad) { sitzung.offen = false; router.geh(ziel.pfad); }
  else if (oeffnen) sitzung.offen = true;
}

/** Bis zu vier Vorschläge, das Dringendste zuerst. Der Lerntag beginnt mit den Fehlern vom letzten Lerntag. */
export function vorschlaege(): Vorschlag[] {
  const out: Vorschlag[] = [], n = org.jetzt, h = tagKey(n);
  const fehler = lernen.fehlerVomLetztenTag;
  if (fehler) out.push({ id: "fehler", ziel: kursZiel(null, "abfrage", `Fehler ${fehlerTagText(fehler.tag)}`, "/o/lernen/abfrage/fehler/alle/gestern"), kopf: "Zuerst", titel: `${fehler.liste.length} Fehler ${fehlerTagText(fehler.tag)} durchgehen`, unter: `etwa ${Math.max(1, Math.round(fehler.liste.length * 0.7))} Min.`, farbe: "#F27A6A", icon: "heft" });
  const heute = org.aufgaben.filter((a) => !a.erledigt && a.geplant && tagKey(a.geplant) === h)
    .sort((a, b) => { const la = Date.parse(a.geplant!) <= n && Date.parse(a.geplant!) + a.dauer_min * MIN > n ? 0 : 1, lb = Date.parse(b.geplant!) <= n && Date.parse(b.geplant!) + b.dauer_min * MIN > n ? 0 : 1; return la - lb || a.geplant!.localeCompare(b.geplant!); });
  for (const a of heute.slice(0, 2)) {
    const s = Date.parse(a.geplant!), laeuft = s <= n && s + a.dauer_min * MIN > n;
    out.push({ id: "a" + a.id, ziel: aufgabenZiel(a), kopf: laeuft ? "Jetzt geplant" : s < n ? `Offen seit ${uhr(s)} Uhr` : `Geplant um ${uhr(s)} Uhr`, titel: a.titel, unter: `${a.dauer_min} Min.`, farbe: org.farbe(a.fach_id, "#8E7CFF"), icon: a.lektion ? "buch" : "check" });
  }
  const faellig = lernen.anzahlFaellig();
  if (faellig) out.push({ id: "faellig", ziel: kursZiel(null, "abfrage", "Fällige Wiederholungen", "/o/lernen/abfrage/faellig"), kopf: "Wiederholung", titel: `${faellig} ${faellig === 1 ? "Frage ist" : "Fragen sind"} fällig`, unter: `etwa ${Math.max(1, Math.round(faellig * 0.6))} Min.`, farbe: "#B48CFF", icon: "refresh" });
  if (out.length < (fehler ? 4 : 3)) {
    const kurse = KURSE.map((k) => ({ k, kurs: lernen.kurse[k.id] })).filter((x) => x.kurs && Date.parse(lernen.klausur(x.k)) > n).sort((a, b) => lernen.klausur(a.k).localeCompare(lernen.klausur(b.k)));
    for (const { k, kurs } of kurse) {
      const l = lernen.naechste(kurs!); if (!l || out.some((v) => v.ziel.kurs === k.id && v.ziel.lektion === l.id)) continue;
      out.push({ id: "l" + k.id, ziel: lektionsZiel(k.id, l), kopf: `${l.art === "kern" ? "Nächste Kernidee" : "Nächste Lektion"} · ${k.titel}`, titel: l.titel, unter: `${l.dauer_min} Min. lesen`, farbe: k.farbe, icon: l.art === "kern" ? "key" : "buch" });
      if (out.length >= (fehler ? 4 : 3)) break;
    }
  }
  return out.slice(0, 4);
}
