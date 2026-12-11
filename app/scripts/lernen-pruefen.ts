// Prüft alle Lerninhalte auf Fehler: IDs, Antworten, Buchungssätze, Formeln (KaTeX), Grafiken, Rechengeneratoren.
// Aufruf: cd app && npx --yes tsx scripts/lernen-pruefen.ts <ordner mit kurs.json-Dateien> [kurs]
// Liegt im Ordner eine kernideen.json (Zusatz mit Kernideen, siehe src/lib/lernen/zusatz.ts), wird sie wie in der App in jeden Kurs
// eingemischt und mitgeprüft – auch für ein Fach ohne eigene Kursdatei.
import katex from "katex";
import { readFileSync, existsSync } from "node:fs";
import { funktion, parse } from "../src/lib/lernen/ausdruck";
import { erzeuge } from "../src/lib/lernen/generator";
import type { Baustein, Frage, Grafik, Kurs, KursId, Zusatz, ZusatzKurs } from "../src/lib/lernen/typen";
import { bewerten, loesungText, zahlLesen } from "../src/lib/lernen/pruefen";
import { kernideen, leererKurs, mitZusatz, zusatzLesen } from "../src/lib/lernen/zusatz";

const ordner = process.argv[2] ?? "."; const nur = process.argv[3];
const fehler: string[] = [], warnungen: string[] = [];
const F = (o: string, m: string) => fehler.push(`${o}: ${m}`);
const W = (o: string, m: string) => warnungen.push(`${o}: ${m}`);

function formeln(o: string, text: string | undefined) {
  if (!text) return;
  // Geldbeträge wie „5 $“ sind keine Formeln: nur Paare prüfen
  const re = /\$\$([^$]+)\$\$|\$([^$\n]+)\$/g; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const t = m[1] ?? m[2];
    try { katex.renderToString(t, { throwOnError: true, displayMode: !!m[1], strict: "ignore" }); }
    catch (e: any) { F(o, `KaTeX-Fehler in „${t.slice(0, 60)}“: ${String(e.message).slice(0, 120)}`); }
  }
  const ohne = text.replace(re, "");
  if ((ohne.match(/\$/g) ?? []).length % 2) W(o, `einzelnes $ im Text: „${text.slice(0, 80)}“`);
  if (/\*\*[^*]*$/.test(text.replace(/\*\*[^*]*\*\*/g, ""))) W(o, `offenes ** in „${text.slice(0, 80)}“`);
}

function grafik(o: string, g: Grafik) {
  switch (g.art) {
    case "graph":
      if (!(g.x[0] < g.x[1] && g.y[0] < g.y[1])) F(o, "Achsenbereich ungültig");
      for (const k of g.kurven) {
        let ok = 0;
        try { parse(k.f); } catch (e: any) { F(o, `Kurve „${k.name}“: ${e.message}`); continue; }
        const f = funktion(k.f);
        for (let i = 0; i <= 50; i++) { const x = (k.von ?? g.x[0]) + (((k.bis ?? g.x[1]) - (k.von ?? g.x[0])) * i) / 50; const y = f(x); if (Number.isFinite(y) && y >= g.y[0] && y <= g.y[1]) ok++; }
        if (ok < 5) F(o, `Kurve „${k.name}“ liegt fast ganz außerhalb des Bildes`);
      }
      if (g.flaeche) for (const a of [g.flaeche.f, g.flaeche.g]) if (a) try { parse(a); } catch (e: any) { F(o, `Fläche: ${e.message}`); }
      for (const p of g.punkte ?? []) if (p.x < g.x[0] || p.x > g.x[1] || p.y < g.y[0] || p.y > g.y[1]) F(o, `Punkt ${p.name ?? ""} (${p.x}|${p.y}) außerhalb des Bildes`);
      break;
    case "bilanz": {
      const s = (l: [string, number | string][]) => l.reduce((n, [, v]) => n + (typeof v === "number" ? v : 0), 0);
      if (g.aktiva.every(([, v]) => typeof v === "number") && g.passiva.every(([, v]) => typeof v === "number") && Math.abs(s(g.aktiva) - s(g.passiva)) > 0.005) F(o, `Bilanz unausgeglichen: Aktiva ${s(g.aktiva)} ≠ Passiva ${s(g.passiva)}`);
      break;
    }
    case "tkonto":
      for (const k of g.konten) { const s = k.soll.reduce((n, [, v]) => n + v, 0), h = k.haben.reduce((n, [, v]) => n + v, 0); if (k.saldo === "soll" && s > h) F(o, `T-Konto ${k.name}: Saldo soll im Soll stehen, aber die Sollseite ist schon größer`); if (k.saldo === "haben" && h > s) F(o, `T-Konto ${k.name}: Saldo soll im Haben stehen, aber die Habenseite ist schon größer`); }
      break;
    case "matrix": if (g.felder.length !== 4) F(o, "Matrix braucht 4 Felder"); break;
  }
  const texte = JSON.stringify(g, (_, v) => (typeof v === "function" ? undefined : v));
  for (const m of texte.match(/"(?:[^"\\]|\\.)*"/g) ?? []) formeln(o, JSON.parse(m));
}

/** Klausuraufbau (typen.ts: Kurs.teile, Lektion.teil / vor / ansatz, Frage.teil / hilfe, Kurs.ziele) – gerechnet wird damit in klausur.ts und notfall.ts */
function klausuraufbau(id: string, k: Kurs) {
  const lektionen = k.kapitel.flatMap((c) => c.lektionen), lids = new Set(lektionen.map((l) => l.id)), kids = new Set(k.kapitel.map((c) => c.id));
  const teile = new Set<string>();
  if (k.teile !== undefined) {
    if (!Array.isArray(k.teile) || !k.teile.length) F(id + "/teile", "muss eine nicht leere Liste sein");
    for (const t of k.teile ?? []) {
      if (!/^[a-z0-9-]{1,40}$/.test(t.id)) F(`${id}/teile/${t.id}`, "ID ungültig"); if (teile.has(t.id)) F(`${id}/teile/${t.id}`, "ID doppelt"); teile.add(t.id);
      if (!t.titel?.trim()) F(`${id}/teile/${t.id}`, "Titel fehlt"); if (!(t.punkte > 0)) F(`${id}/teile/${t.id}`, "Punkte müssen größer als 0 sein");
      formeln(`${id}/teile/${t.id}`, t.text);
    }
    if (!k.teileQuelle?.trim()) F(id + "/teileQuelle", "fehlt – woher stammt die Punkteverteilung?"); else formeln(id + "/teileQuelle", k.teileQuelle);
    if (typeof k.teileSicher !== "boolean") F(id + "/teileSicher", "fehlt (true = belegt, false = geschätzt)");
    // in jedem Teil muss es Fragen geben, sonst kann man dort nie einen Stand zeigen
    for (const t of teile) if (!lektionen.some((l) => (l.teil?.[t] ?? 0) > 0 && l.fragen.some((f) => !f.teil || f.teil === t))) F(`${id}/teile/${t}`, "keine Lektion mit Fragen in diesem Teil");
  }
  for (const l of lektionen) {
    const o = `${id}/${l.id}`;
    if (l.teil !== undefined) {
      if (!k.teile) F(o + "/teil", "Lektion hat Klausurteile, der Kurs aber keinen Aufbau (teile)");
      for (const [t, w] of Object.entries(l.teil)) { if (!teile.has(t)) F(o + "/teil", `unbekannter Klausurteil ${t}`); if (!(typeof w === "number" && w > 0 && Number.isFinite(w))) F(o + "/teil", `Gewicht für ${t} muss größer als 0 sein`); }
      if (!l.fragen.length) F(o + "/teil", "Lektion ohne Fragen kann kein Gewicht tragen");
      for (const t of Object.keys(l.teil)) if (!l.fragen.some((f) => !f.teil || f.teil === t)) F(o + "/teil", `Teil ${t} hat Gewicht, aber keine Frage gehört dazu`);
    }
    for (const f of l.fragen) {
      if (f.teil !== undefined && !((l.teil?.[f.teil] ?? 0) > 0)) F(`${o}/${f.id}/teil`, `Teil ${f.teil} hat in der Lektion kein Gewicht`);
      if (f.gewicht !== undefined && !(typeof f.gewicht === "number" && f.gewicht > 0 && f.gewicht <= 50)) F(`${o}/${f.id}/gewicht`, "muss eine Zahl über 0 sein (höchstens 50)");
      if (f.hilfe !== undefined) { if (!Array.isArray(f.hilfe) || !f.hilfe.length || f.hilfe.some((h) => typeof h !== "string" || !h.trim())) F(`${o}/${f.id}/hilfe`, "muss eine nicht leere Liste aus Texten sein"); else f.hilfe.forEach((h) => formeln(`${o}/${f.id}/hilfe`, h)); }
    }
    if (l.ansatz !== undefined) { if (!l.ansatz.trim()) F(o + "/ansatz", "leer"); formeln(o + "/ansatz", l.ansatz); }
    if (l.vor !== undefined) { if (!Array.isArray(l.vor)) F(o + "/vor", "muss eine Liste sein"); else for (const v of l.vor) { if (!lids.has(v)) F(o + "/vor", `Lektion ${v} gibt es nicht`); if (v === l.id) F(o + "/vor", "baut auf sich selbst auf"); } }
  }
  // Voraussetzungen dürfen keinen Kreis bilden (ausdrücklich angegebene; der Standard „die Lektion davor im Kapitel“ kann keinen bilden)
  const vor = new Map(lektionen.map((l) => [l.id, Array.isArray(l.vor) ? l.vor.filter((v) => lids.has(v)) : []])), zustand = new Map<string, 1 | 2>();
  const besuch = (x: string, weg: string[]): void => { if (zustand.get(x) === 2) return; if (zustand.get(x) === 1) return void F(`${id}/${x}/vor`, `Kreis: ${[...weg, x].join(" → ")}`); zustand.set(x, 1); for (const v of vor.get(x) ?? []) besuch(v, [...weg, x]); zustand.set(x, 2); };
  for (const l of lektionen) besuch(l.id, []);
  for (const z of k.ziele ?? []) {
    const o = `${id}/ziele/${z.id}`;
    if (!/^[a-z0-9-]{1,40}$/.test(z.id)) F(o, "ID ungültig"); if (!z.titel?.trim()) F(o, "Titel fehlt"); if (!/^\d{4}-\d{2}-\d{2}$/.test(z.wann) || Number.isNaN(Date.parse(z.wann))) F(o, "wann muss ein Tag sein (JJJJ-MM-TT)");
    if (!(z.punkte > 0)) F(o, "Punkte müssen größer als 0 sein"); if (!z.kapitel?.length) F(o, "Kapitel fehlen"); for (const c of z.kapitel ?? []) if (!kids.has(c)) F(o, `Kapitel ${c} gibt es nicht`);
    formeln(o, z.text);
  }
}

function baustein(o: string, b: Baustein) {
  switch (b.t) {
    case "text": case "merke": case "fehler": case "klausur": case "quelle": formeln(o, b.md); if (!b.md.trim()) F(o, "leerer Baustein"); break;
    case "formel": try { katex.renderToString(b.tex, { throwOnError: true, displayMode: true, strict: "ignore" }); } catch (e: any) { F(o, `Formel: ${String(e.message).slice(0, 140)}`); } if (b.legende !== undefined && !(Array.isArray(b.legende) && b.legende.every((x: unknown) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === "string")))) { F(o, "Formel: legende muss eine Liste von Paaren [Zeichen, Bedeutung] sein"); break; } for (const [a, c] of b.legende ?? []) { formeln(o, a); formeln(o, c); } break;
    case "beispiel": formeln(o, b.aufgabe); b.schritte.forEach((s) => formeln(o, s)); formeln(o, b.ergebnis); if (!b.schritte.length) F(o, "Beispiel ohne Schritte"); break;
    case "tabelle": b.zeilen.forEach((z, i) => { if (z.length !== b.kopf.length) F(o, `Tabelle Zeile ${i + 1}: ${z.length} statt ${b.kopf.length} Spalten`); z.forEach((c) => typeof c === "string" && formeln(o, c)); }); break;
    case "grafik": grafik(o, b.g); formeln(o, b.unter); break;
    case "begriffe": b.liste.forEach(([, e]) => formeln(o, e)); break;
    case "aufdecken": formeln(o, b.frage); formeln(o, b.antwort); if (!b.frage.trim() || !b.antwort.trim()) F(o, "aufdecken ohne Frage/Antwort"); break;
    case "regler": formeln(o, b.titel); formeln(o, b.md); formeln(o, b.unter); b.regler.forEach((r) => formeln(o, r.name)); (b.werte ?? []).forEach((w) => formeln(o, w.name)); break;
    case "aktuell": formeln(o, b.skript); formeln(o, b.aktuell); formeln(o, b.quelle); if (!b.skript.trim() || !b.aktuell.trim() || !b.quelle.trim() || !b.stand.trim()) F(o, "aktuell: skript, aktuell, quelle und stand sind Pflicht"); break;
    default: F(o, "unbekannter Baustein " + (b as any).t);
  }
}

function frage(o: string, f: Frage, generiert = false) {
  formeln(o, f.frage); formeln(o, f.erkl); formeln(o, f.tipp);
  (f.material ?? []).forEach((b) => baustein(o + " (Material)", b));
  if (!f.frage?.trim()) F(o, "Frage ohne Text");
  if (!generiert && !f.erkl && f.typ !== "karte" && f.typ !== "frei") W(o, "keine Erklärung");
  switch (f.typ) {
    case "mc":
      if (f.optionen.length < 2) F(o, "weniger als 2 Optionen");
      if (!f.richtig.length) F(o, "keine richtige Option");
      if (f.richtig.some((i) => i < 0 || i >= f.optionen.length || !Number.isInteger(i))) F(o, "richtig-Index ungültig");
      if (new Set(f.richtig).size !== f.richtig.length) F(o, "richtig doppelt");
      if (new Set(f.optionen.map((x) => x.trim())).size !== f.optionen.length) F(o, "doppelte Option");
      f.optionen.forEach((x) => formeln(o, x));
      if (f.richtig.length === f.optionen.length) W(o, "alle Optionen richtig");
      break;
    case "zahl":
      if (!Number.isFinite(f.antwort)) F(o, "Antwort keine Zahl");
      if (f.toleranz != null && !(f.toleranz >= 0)) F(o, "Toleranz ungültig");
      if (bewerten(f, { typ: "zahl", text: String(f.antwort).replace(".", ",") }) !== 1) F(o, "eigene Antwort wird nicht als richtig erkannt");
      break;
    case "buchung": {
      const k = new Set(f.konten);
      for (const [n] of [...f.soll, ...f.haben]) if (!k.has(n)) F(o, `Konto „${n}“ nicht in der Auswahl`);
      const s = f.soll.reduce((x, [, b]) => x + b, 0), h = f.haben.reduce((x, [, b]) => x + b, 0);
      if (Math.abs(s - h) > 0.005) F(o, `Buchung unausgeglichen: Soll ${s} ≠ Haben ${h}`);
      if (f.konten.length < 3) W(o, "sehr wenige Konten zur Auswahl");
      if (bewerten(f, { typ: "buchung", soll: f.soll.map(([a, b]) => [a, String(b)]), haben: f.haben.map(([a, b]) => [a, String(b)]) }) !== 1) F(o, "Musterbuchung wird nicht erkannt");
      break;
    }
    case "zuordnen":
      if (f.gruppen.length < 2) F(o, "weniger als 2 Gruppen");
      for (const [e, g] of f.elemente) { if (g < 0 || g >= f.gruppen.length) F(o, `Gruppe von „${e}“ ungültig`); formeln(o, e); }
      break;
    case "reihe": if (f.elemente.length < 2) F(o, "Reihe zu kurz"); f.elemente.forEach((x) => formeln(o, x)); break;
    case "tabelle": {
      if (!f.kopf?.length || !f.zeilen?.length) { F(o, "Tabelle ohne Kopf oder Zeilen"); break; }
      let ein = 0;
      f.zeilen.forEach((r, i) => { if (r.length !== f.kopf.length) F(o, `Zeile ${i + 1}: ${r.length} Zellen bei ${f.kopf.length} Spalten`);
        for (const z of r) { if (typeof z === "string") { formeln(o, z); continue; } if ("leer" in z) continue; ein++;
          if ("z" in z) { if (!Number.isFinite(z.z)) F(o, "Zahl-Zelle ohne Zahl"); }
          else if ("w" in z) { if (!z.w?.trim()) F(o, "leere Einsetz-Zelle"); else formeln(o, z.w); }
          else if ("e" in z) { if (!z.e?.length || z.e.some((x) => !x?.trim())) F(o, "Eintipp-Zelle ohne Lösung"); }
          else F(o, "unbekannte Zelle"); } });
      if (ein < 2) F(o, "Tabelle braucht mindestens 2 auszufüllende Zellen");
      f.kopf.forEach((x) => formeln(o, x)); (f.vorrat ?? []).forEach((x) => formeln(o, x)); if (f.unter) formeln(o, f.unter);
      break;
    }
    case "karte": case "frei": formeln(o, f.antwort); if (!f.antwort.trim()) F(o, "keine Antwort"); break;
    case "wahr": break;
    default: F(o, `unbekannter Typ ${(f as any).typ}`);
  }
  loesungText(f);
}

/** Regeln für den Zusatz eines Kurses (Kernideen und weitere Kapitel) – roh: der Kurs aus seiner Datei, k: mit eingemischtem Zusatz */
function zusatzRegeln(id: string, roh: Kurs, k: Kurs, z: ZusatzKurs) {
  const da = new Set(roh.kapitel.flatMap((c) => c.lektionen.map((l) => l.id)));
  // gleiche Lektions-ID wie im Kurs: die App ließe die Lektion des Zusatzes weg (der Lernstand hängt an der ID)
  for (const l of [...(z.kern?.lektionen ?? []), ...(z.kapitel ?? []).flatMap((c) => c.lektionen)]) if (da.has(l.id)) F(`${id}/zusatz/${l.id}`, "Lektions-ID gibt es im Kurs schon – die Lektion des Zusatzes fiele weg");
  for (const c of z.kapitel ?? []) if (roh.kapitel.some((x) => x.id === c.id)) W(`${id}/zusatz/${c.id}`, "Kapitel-ID gibt es im Kurs schon – das Kapitel bekommt eine andere ID");
  if (!z.kern) return;
  const o = `${id}/kern`;
  if (!z.kern.text?.trim()) F(o, "Einleitung (text) fehlt"); else formeln(o + "/text", z.kern.text);
  if (z.kern.titel !== undefined && !z.kern.titel.trim()) F(o, "Titel leer");
  if (!z.kern.lektionen.length) F(o, "keine Kernideen");
  for (const l of z.kern.lektionen) {
    const ol = `${o}/${l.id}`;
    if (l.art === undefined) W(ol, "art fehlt – wird als „kern“ eingemischt");
    else if (l.art !== "kern") F(ol, `art ist „${l.art}“ – Kernideen haben art „kern“`);
    const ki = l.kern;
    if (!ki || typeof ki !== "object") { F(ol, "Angaben zur Kernidee (kern) fehlen"); continue; }
    if (typeof ki.kurz !== "string" || !ki.kurz.trim()) F(ol + "/kern.kurz", "fehlt"); else formeln(ol + "/kern.kurz", ki.kurz);
    if (typeof ki.schliesst !== "string" || !ki.schliesst.trim()) F(ol + "/kern.schliesst", "fehlt"); else formeln(ol + "/kern.schliesst", ki.schliesst);
    if (ki.punkte !== undefined && !(typeof ki.punkte === "number" && ki.punkte >= 0 && ki.punkte <= 100)) F(ol + "/kern.punkte", "muss eine Zahl von 0 bis 100 sein");
    if (ki.bereich !== undefined && (!Array.isArray(ki.bereich) || ki.bereich.some((b) => !Array.isArray(b) || b.length !== 2 || !b.every((x) => Number.isInteger(x) && x > 0) || b[0] > b[1])))
      F(ol + "/kern.bereich", "muss eine Liste von [von, bis] (ganze Seitenzahlen, von ≤ bis) sein");
    const lw = ki.lernweg;
    if (lw !== undefined) {
      for (const f of ["einfach", "fach", "hilft"] as const) { if (typeof lw[f] !== "string" || !lw[f].trim()) F(`${ol}/lernweg.${f}`, "fehlt"); else formeln(`${ol}/lernweg.${f}`, lw[f]); }
      for (const f of ["erkennen", "merken", "aneignen"] as const) { if (!Array.isArray(lw[f]) || !lw[f].length || lw[f].some((t) => typeof t !== "string" || !t.trim())) F(`${ol}/lernweg.${f}`, "muss eine nicht leere Liste aus Texten sein"); else lw[f].forEach((t) => formeln(`${ol}/lernweg.${f}`, t)); }
    } else W(ol, "Lernweg (kern.lernweg) fehlt");
  }
  // Klausurkarte: jede Kernidee, auf die sie zeigt, muss es geben (eingemischt, also nicht wegen gleicher ID weggefallen)
  const ideen = new Set(kernideen(k).map((l) => l.id));
  let summe = 0, mit = 0;
  for (const [i, e] of (z.kern.karte ?? []).entries()) {
    const oe = `${o}/karte[${i}]`;
    if (!e.titel?.trim()) F(oe, "Titel fehlt"); else formeln(oe, e.titel);
    if (!(e.punkte > 0)) F(oe, "Punkte müssen größer als 0 sein");
    formeln(oe, e.text); formeln(oe, e.muster);
    if (e.chance !== undefined && !["hoch", "mittel", "gering"].includes(e.chance)) F(oe, "chance muss hoch, mittel oder gering sein");
    for (const x of e.ideen) if (!ideen.has(x)) F(oe, `Kernidee ${x} gibt es nicht`);
    summe += e.punkte || 0; if (e.ideen.length) mit += e.punkte || 0;
  }
  if (summe && Math.abs(summe - 100) > 0.01) W(o + "/karte", `Punkte zusammen ${summe} (erwartet 100)`);
  console.log(`${id}: ${ideen.size} Kernideen${summe ? `, Klausurkarte ${mit} von ${summe} Punkten mit Kernideen` : ""}${k.kern?.weitere.length ? `, ${k.kern.weitere.length} weitere Kapitel` : ""}`);
}

// Zusatzdatei mit Kernideen (optional)
let zusatz: Zusatz | null = null;
if (existsSync(`${ordner}/kernideen.json`)) {
  try { zusatz = zusatzLesen(JSON.parse(readFileSync(`${ordner}/kernideen.json`, "utf8"))); }
  catch (e: any) { F("kernideen.json", e.message); }
}

const kurse = ["mathe", "rewe", "im", "bwl"].filter((k) => !nur || k === nur);
for (const id of kurse) {
  const datei = `${ordner}/${id}.json`, z = zusatz?.kurse[id as KursId];
  if (!existsSync(datei) && !z) { console.log(`${id}: (keine Datei)`); continue; }
  // ohne Kursdatei: nur den Zusatz prüfen (Platzhalterkurs aus der Kursliste)
  const eigen = existsSync(datei), roh: Kurs = eigen ? JSON.parse(readFileSync(datei, "utf8")) : leererKurs(id as KursId);
  const k: Kurs = z ? mitZusatz(roh, z, zusatz!.stand) : roh;
  if (eigen) {
    if (!k.stand) F(id, "stand fehlt");
    if (k.id !== id) F(id, `id ist „${k.id}“`);
  }
  if (z) zusatzRegeln(id, roh, k, z);
  formeln(id + "/format", k.format);
  // Skript-Markierungen: jede verwendete Markierung braucht einen Eintrag in der Legende des Kurses
  const MARKEN = ["stern", "gelb", "orange", "grau", "exkurs", "uebersicht", "altklausur", "unterricht", "probeklausur"];
  const marken = (o: string, m: unknown) => { if (m === undefined) return; if (!Array.isArray(m) || !m.length) return F(o, "marke muss eine nicht leere Liste sein");
    for (const x of m) { if (!MARKEN.includes(x)) F(o, `unbekannte Markierung ${x}`); else if (!k.marken?.[x as keyof typeof k.marken]) F(o, `Markierung ${x} fehlt in der Legende des Kurses`); } };
  for (const [m, i] of Object.entries(k.marken ?? {})) { if (!MARKEN.includes(m)) F(id + "/marken", `unbekannte Markierung ${m}`); if (!i.name?.trim() || !i.kurz?.trim() || !i.text?.trim() || !i.ton) F(id + "/marken", `${m}: name, kurz, text und ton sind Pflicht`); }
  if (k.markenText !== undefined) formeln(id + "/markenText", k.markenText);
  const lids = new Set<string>(); let nf = 0, nl = 0, ng = 0, min = 0;
  const typen: Record<string, number> = {};
  for (const c of k.kapitel) {
    if (!c.lektionen.length) F(`${id}/${c.id}`, "Kapitel ohne Lektionen");
    for (const l of c.lektionen) {
      const o = `${id}/${l.id}`; nl++; min += l.dauer_min;
      if (!/^[a-z0-9-]{1,40}$/.test(l.id)) F(o, "Lektions-ID ungültig (a-z, 0-9, -; max. 40)");
      if (lids.has(l.id)) F(o, "Lektions-ID doppelt"); lids.add(l.id);
      formeln(o + "/ziel", l.ziel);
      if (!l.inhalt.length) F(o, "kein Inhalt");
      l.inhalt.forEach((b, i) => { baustein(`${o}/inhalt[${i}]`, b); marken(`${o}/inhalt[${i}]`, b.marke); });
      for (const m of Object.keys(l.marken ?? {})) marken(o + "/marken", [m]);
      const fids = new Set<string>();
      if (l.fragen.length < 4) W(o, `nur ${l.fragen.length} Fragen`);
      for (const f of l.fragen) {
        nf++; typen[f.typ] = (typen[f.typ] ?? 0) + 1;
        if (!/^[a-z0-9-]{1,40}$/.test(f.id)) F(`${o}/${f.id}`, "Fragen-ID ungültig");
        if (fids.has(f.id)) F(`${o}/${f.id}`, "Fragen-ID doppelt"); fids.add(f.id);
        frage(`${o}/${f.id}`, f); marken(`${o}/${f.id}`, f.marke); if (f.stufe !== undefined && ![1, 2, 3].includes(f.stufe)) F(`${o}/${f.id}`, "stufe muss 1, 2 oder 3 sein");
      }
      for (const g of l.generatoren ?? []) {
        ng++;
        for (let s = 1; s <= 300; s++) {
          let f: Frage;
          try { f = erzeuge(g, s * 7919); } catch (e: any) { F(`${o}/${g.id}`, `Seed ${s}: ${e.message}`); break; }
          const n = fehler.length; frage(`${o}/${g.id}#${s}`, f, true);
          if (f.typ === "zahl" && (Math.abs(f.antwort) > 1e9 || Number.isNaN(f.antwort))) F(`${o}/${g.id}#${s}`, `unplausible Antwort ${f.antwort}`);
          if (fehler.length > n) break;
        }
      }
    }
  }
  klausuraufbau(id, k);
  console.log(`${id}: ${k.kapitel.length} Kapitel, ${nl} Lektionen (${Math.round(min / 60)} Std.), ${nf} Fragen ${JSON.stringify(typen)}, ${ng} Generatoren`);
}
void zahlLesen;
if (warnungen.length) { console.log(`\n${warnungen.length} Hinweise:`); for (const w of warnungen.slice(0, 80)) console.log("  · " + w); }
if (fehler.length) { console.log(`\n${fehler.length} FEHLER:`); for (const f of fehler) console.log("  ✗ " + f); process.exit(1); }
console.log("\nKeine Fehler.");
