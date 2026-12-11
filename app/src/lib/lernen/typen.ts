// Lernbereich des Organizers: Kurse → Kapitel → Lektionen (Erklärung + Abfrage).
// Inhalte liegen als Module in ./kurse und werden erst beim Öffnen geladen.

/** Text mit leichtem Markdown: **fett**, *kursiv*, `$Formel$` (KaTeX), Listen mit „- “ und „1. “ */
export type Md = string;

export type Grafik =
  // f, g: Rechenausdruck in x, z. B. "0.5*x^2 - 3*x + 4" (siehe ausdruck.ts)
  | { art: "graph"; titel?: string; x: [number, number]; y: [number, number]; kurven: { f: string; name: string; farbe?: string; von?: number; bis?: number; gestrichelt?: boolean }[]; punkte?: { x: number; y: number; name?: string }[]; flaeche?: { f: string; g?: string; von: number; bis: number }; xName?: string; yName?: string }
  | { art: "bilanz"; titel?: string; aktiva: [string, number | string][]; passiva: [string, number | string][]; einheit?: string; markiert?: string[] }
  | { art: "tkonto"; konten: { name: string; soll: [string, number][]; haben: [string, number][]; saldo?: "soll" | "haben" }[] }
  | { art: "fluss"; titel?: string; schritte: { t: string; d?: string }[]; richtung?: "quer" | "hoch" }
  | { art: "matrix"; titel?: string; x: [string, string]; y: [string, string]; xName?: string; yName?: string; felder: [string, string, string, string] } // oben links, oben rechts, unten links, unten rechts
  | { art: "balken"; titel?: string; werte: { name: string; wert: number; farbe?: string }[]; einheit?: string }
  | { art: "zeitstrahl"; titel?: string; punkte: { wann: string; t: string; d?: string }[] }
  | { art: "baum"; titel?: string; wurzel: string; aeste: { t: string; blaetter?: string[] }[] }
  | { art: "zyklus"; titel?: string; phasen: { t: string; d?: string }[]; kurve?: number[] };

/** Markierung aus dem Skript: wie der Dozent einen Inhalt für die Klausur gekennzeichnet hat.
 *  stern = besonders klausurrelevant (IM: grüner Stern oben rechts), gelb/orange/grau = farbige Folien (IM: Übung, Rechnen, Aktuelles),
 *  exkurs = als Exkurs überschrieben, uebersicht = laut Skript nur Überblick. Die Bedeutung je Kurs steht in Kurs.marken.
 *  Besonders wichtig (nicht aus dem Skript, sondern Belege dafür, was drankommt): altklausur = kam in einer echten Klausur dran,
 *  unterricht = hat der Dozent in der Klausurvorbereitung gefragt, probeklausur = steht in der Probeklausur des Skripts. */
export type Marke = "stern" | "gelb" | "orange" | "grau" | "exkurs" | "uebersicht" | "altklausur" | "unterricht" | "probeklausur";
export type MarkenInfo = { name: string; kurz: string; text: Md; ton: "gruen" | "gelb" | "orange" | "grau" | "blass" | "rot" | "blau" | "lila" };
/** marke/folien trägt marken/anwenden.py beim Bauen ein (nicht von Hand pflegen) */
export type Baustein = BausteinArt & { marke?: Marke[]; folien?: number[] };
type BausteinArt =
  | { t: "text"; md: Md }
  | { t: "merke"; md: Md; titel?: string }
  | { t: "formel"; tex: string; name?: string; legende?: [string, string][] }
  | { t: "beispiel"; titel: string; aufgabe?: Md; schritte: Md[]; ergebnis?: Md }
  | { t: "fehler"; md: Md }
  | { t: "klausur"; md: Md }
  | { t: "tabelle"; kopf: string[]; zeilen: (string | number)[][]; titel?: string }
  | { t: "grafik"; g: Grafik; unter?: Md }
  | { t: "begriffe"; liste: [string, Md][] }
  | { t: "quelle"; md: Md }
  // Interaktiv: mit Reglern Größen verändern und live sehen, was passiert (Werte, Graph, Balken).
  // Ausdrücke wie bei Generatoren (ausdruck.ts); Regler-IDs und hilfs-Namen sind darin als Variablen nutzbar, im Graph zusätzlich x.
  | { t: "regler"; titel: string; md?: Md; regler: Regler[]; hilfs?: [string, string][];
      werte?: { name: string; f: string; stellen?: number; einheit?: string; hervor?: boolean }[];
      graph?: { x: [number, number]; y: [number, number]; kurven: { f: string; name: string; farbe?: string; gestrichelt?: boolean; von?: number; bis?: number }[];
        punkte?: { x: string; y: string; name?: string }[]; flaeche?: { f: string; g?: string; von: string; bis: string }; xName?: string; yName?: string };
      balken?: { name: string; f: string; farbe?: string }[]; einheit?: string; unter?: Md }
  // Erst selbst überlegen, dann aufdecken (Denkanstoß mitten in der Erklärung)
  | { t: "aufdecken"; frage: Md; antwort: Md }
  // Aktueller Stand: wenn eine Angabe im Skript veraltet ist (Kennzahl, Grenzwert, Rang, Mitgliederzahl …).
  // skript = was im Skript steht (gilt für die Klausur, solange der Dozent nichts anderes sagt), aktuell = heutiger Stand, quelle = Beleg mit Datum
  | { t: "aktuell"; titel?: string; skript: Md; aktuell: Md; quelle: Md; stand: string };
export type Regler = { id: string; name: string; von: number; bis: number; schritt?: number; start: number; einheit?: string };

/** stufe: 1 leicht (wiedererkennen), 2 mittel (selbst anwenden), 3 schwer (Klausurniveau, mehrere Schritte) */
/** material: Angaben zur Aufgabe, die man beim Lösen vor Augen braucht (Saldenliste, Ausgangsbilanz, Journal …) – steht zwischen Fragetext und Eingabe */
/** hilfe: eigene Hilfestufen für Rechen- und Buchungsaufgaben (erst ein Hinweis, dann der nächste Schritt …) – fehlen sie, leitet die App sie aus Tipp, Merksatz und Erklärung ab (hilfe.ts)
 *  teil: zählt die Lektion zu mehreren Klausurteilen, gehört diese Frage nur zu diesem einen (z. B. die Rechenaufgabe in einer Lektion mit Wissens- und Rechenteil)
 *  gewicht: wie schwer die Frage innerhalb ihrer Lektion wiegt (Standard 1) – z. B. mehr, wenn sie in einer Altklausur dran war */
type Basis = { id: string; erkl?: Md; tipp?: Md; punkte?: number; marke?: Marke[]; stufe?: 1 | 2 | 3; material?: Baustein[]; hilfe?: Md[]; teil?: string; gewicht?: number };
/** Zelle einer Tabelle zum Selbstausfüllen:
 *  Text            = vorgegeben
 *  { z: 1200 }     = Zahl eintippen (tol: erlaubte Abweichung, sonst wie bei Rechenaufgaben)
 *  { w: "Kasse" }  = Begriff aus dem Vorrat unter der Tabelle einsetzen
 *  { e: ["Aktivtausch"] } = Begriff eintippen (alle gültigen Schreibweisen; Groß-/Kleinschreibung und Satzzeichen egal) */
/** leer: Feld, das leer bleiben muss (z. B. die nicht benutzte Seite im T-Konto); art legt fest, ob es wie ein Einsetz- (w) oder ein Zahlenfeld (z) aussieht */
/** Fachwort mit Erklärung zum Antippen: b = Begriff, a = weitere Schreibweisen/Formen, die im Text vorkommen,
 *  e = sehr einfache Erklärung, k = Einordnung (wozu gehört das, wofür braucht man es), bsp = Beispiel */
export type Fachwort = { b: string; a?: string[]; e: Md; k?: Md; bsp?: Md };
export type Zelle = string | { z: number; tol?: number } | { w: string } | { e: string[] } | { leer: true; art?: "w" | "z" };
export type Frage = Basis & (
  | { typ: "mc"; frage: Md; optionen: Md[]; richtig: number[] }          // eine oder mehrere richtige
  | { typ: "wahr"; frage: Md; wahr: boolean }
  | { typ: "zahl"; frage: Md; antwort: number; toleranz?: number; einheit?: string }
  | { typ: "buchung"; frage: Md; konten: string[]; soll: [string, number][]; haben: [string, number][] }
  | { typ: "zuordnen"; frage: Md; gruppen: string[]; elemente: [string, number][] }
  | { typ: "reihe"; frage: Md; elemente: string[] }                      // richtige Reihenfolge
  // Tabelle selbst ausfüllen (T-Konto, Bilanz, Schema …). vorrat: zusätzliche falsche Begriffe für den Vorrat. Jede Zelle zählt einzeln.
  | { typ: "tabelle"; frage: Md; kopf: string[]; zeilen: Zelle[][]; vorrat?: string[]; unter?: Md }
  | { typ: "karte"; frage: Md; antwort: Md }                              // selbst bewerten
  | { typ: "frei"; frage: Md; antwort: Md; punkte?: number }              // Musterlösung, selbst bewerten
);

/** Erzeugt unbegrenzt neue Rechenaufgaben einer Sorte (Zahlen zufällig, Lösung wird ausgerechnet).
 *  vars: Name → { von, bis, schritt? } (Schritt Standard 1) oder Liste erlaubter Werte [2, 5, 10]
 *  hilfs: weitere Größen, der Reihe nach berechnet (Ausdrücke)
 *  bedingung: Ausdruck, der wahr (≠ 0) sein muss, sonst wird neu gewürfelt
 *  frage/erkl/tipp: Text mit Platzhaltern [[a]], [[a:2]], [[a:+]], [[=Ausdruck:2]]
 *  antwort: Ausdruck für die richtige Zahl */
export type Generator = {
  id: string; titel: string;
  vars: Record<string, { von: number; bis: number; schritt?: number } | number[]>;
  hilfs?: [string, string][];
  bedingung?: string;
  frage: Md; antwort: string; einheit?: string; toleranz?: number; erkl?: Md; tipp?: Md;
};

export type Lektion = {
  id: string;            // z. B. „m1-2“, eindeutig im Kurs
  titel: string;
  dauer_min: number;
  ziel: Md;              // was du danach kannst
  quelle?: string;       // Skriptstelle
  inhalt: Baustein[];
  fragen: Frage[];
  generatoren?: Generator[];
  /** „lerncheck“: Selbstkontrolle am Kapitelende mit den Kontrollfragen aus dem Skript */
  /** „uebung“: Original-Übung aus der Vorlesung zum Selbst-Durchrechnen – freiwillig, kommt nicht automatisch in den Lernplan */
  /** „kern“: Kernidee (80/20) aus der Zusatzdatei – kommt vor allem anderen, zählt aber nicht noch einmal zum Klausurgewicht */
  art?: "lerncheck" | "uebung" | "kern";
  /** nur bei Kernideen (art „kern“) */
  kern?: KernInfo;
  /** markierte Folien im Seitenbereich der Lektion, z. B. { stern: [19, 21, 22], gelb: [25] } */
  marken?: Partial<Record<Marke, number[]>>;
  /** Klausurteile, zu denen die Lektion gehört: wie schwer die ganze Lektion in diesem Teil wiegt (im Verhältnis zu den anderen Lektionen des Teils).
   *  Das Gewicht verteilt sich gleichmäßig auf ihre Fragen (klausur.ts). */
  teil?: Record<string, number>;
  /** Ansatz für die Rechenaufgaben dieser Lektion (erste Hilfestufe); fehlt er, nimmt die App in Mathe den Merksatz der Lektion */
  ansatz?: Md;
  /** Lektionen, die vorher dran sein sollten (für den Notfallplan). Fehlt die Angabe, gilt die Lektion davor im selben Kapitel; [] = baut auf nichts auf */
  vor?: string[];
};
/** Kernidee (80/20): kurz = die Idee in einem Satz, schliesst = welche Klausuraufgaben sie aufschließt, punkte = Klausurpunkte (von 100), die daran hängen,
 *  bereich = Skriptseiten [von, bis], die sie verdichtet (darüber findet die App die Lektionen zum Vertiefen) */
export type KernInfo = { kurz: Md; schliesst: Md; punkte?: number; bereich?: [number, number][]; lernweg?: Lernweg };
/** So eignest du dir eine Kernidee an: zwei Erklärungen (einfach und in Klausursprache), woran du sie in der Klausur erkennst,
 *  Merkhilfen, die Lernschritte und wie sie dir Punkte bringt */
export type Lernweg = { einfach: Md; fach: Md; erkennen: Md[]; merken: Md[]; aneignen: Md[]; hilft: Md };
/** Klausurkarte der Kernideen: ein Teil der Klausur mit seinen Punkten und den Kernideen, die ihn aufschließen */
/** muster: das Prinzip hinter der Aufgabe (was wird wie abgefragt) – gilt auch, wenn die Inhalte wechseln · chance: wie sicher dieses Muster wieder drankommt */
export type KernKarte = { titel: string; punkte: number; ideen: string[]; text?: Md; muster?: Md; chance?: "hoch" | "mittel" | "gering" };
/** Kernideen eines Fachs (Sparte „Kernideen (80/20)“): Einleitung, Klausurkarte und die Kernideen in Lernreihenfolge */
export type KernPaket = { titel?: string; text: Md; karte?: KernKarte[]; lektionen: Lektion[] };
/** Zusatz zu einem Kurs (zusatz.ts): Kernideen vorn, weitere Kapitel (z. B. eine Übungsklausur) hinten, Fachwörter und Marken-Legenden dazu */
export type ZusatzKurs = { kern?: KernPaket; kapitel?: Kapitel[]; glossar?: Fachwort[]; marken?: Partial<Record<Marke, MarkenInfo>> };
/** Zusatzdatei im eigenen Speicher (organizer/<user>/lernen/kernideen.json) – ergänzt die Kursdateien, ohne sie zu ändern */
export type Zusatz = { stand: string; quelle?: string; kurse: Partial<Record<KursId, ZusatzKurs>> };
export type Kapitel = { id: string; titel: string; lektionen: Lektion[] };
export type Kurs = {
  id: KursId;
  titel: string;
  fach: string[];        // Namen/Kürzel, über die das Organizer-Fach gefunden wird
  farbe: string;
  klausur: string;       // ISO-Datum der Klausur (Fallback, wenn kein Klausurtermin verknüpft ist)
  format: Md;            // Aufbau der Klausur
  /** Die Klausur hat keine Ankreuzaufgaben (Multiple Choice ausgeschlossen): Die Prüfungssimulation nimmt dann nur Aufgaben zum Schreiben und Rechnen,
   *  der Kurztest entfällt. (Dass Ankreuzfragen weniger Klausurpunkte tragen, regeln die Kursdaten über Frage.gewicht.) */
  ohneAnkreuzen?: boolean;
  quelle: string;        // Grundlage der Inhalte
  stand: string;         // Zeitpunkt der Fassung (neue Fassung → App lädt neu)
  /** Fachwörter zum Antippen in den Aufgaben (fachwort.ts) */
  glossar?: Fachwort[];
  /** Vokabular des Kurses: Begriff, Erklärung, Lektion (fehlt es, nimmt die App die Begriffslisten der Lektionen) */
  vokabeln?: { b: string; e: Md; l: string }[];
  /** Legende der Skript-Markierungen (fehlt, wenn das Skript nichts markiert) und ein Satz dazu, was im Skript zur Klausurrelevanz steht */
  marken?: Partial<Record<Marke, MarkenInfo>>;
  markenText?: Md;
  skripte?: { titel: string; datei: string }[];   // Originale im eigenen Speicher (organizer/<user>/skripte/<datei>); das erste ist das Hauptskript
  /** Aufbau der Klausur nach Punkten. teileQuelle: woher die Verteilung stammt; teileSicher = false: nur geschätzt (klausur.ts) */
  teile?: Klausurteil[];
  teileQuelle?: Md;
  teileSicher?: boolean;
  /** Zwischenziele vor der Klausur, die Punkte bringen (z. B. ein Bonustest): Tag, Punkte, betroffene Kapitel */
  ziele?: Zwischenziel[];
  kapitel: Kapitel[];
  /** Kernideen aus der Zusatzdatei (setzt zusatz.ts beim Einmischen): kapitel = ID des Kernideen-Kapitels, weitere = angehängte Kapitel (z. B. Übungsklausur) */
  kern?: { titel: string; text: Md; karte: KernKarte[]; kapitel: string; weitere: string[] };
};
/** Teil der Klausur mit seinem Gewicht in Punkten (alle Teile zusammen = die ganze Klausur) */
export type Klausurteil = { id: string; titel: string; punkte: number; text?: Md };
/** test: Format des Tests (für den Kurztest zur Vorbereitung) · mitbringen: was am Tag dabei sein muss */
export type Zwischenziel = { id: string; titel: string; wann: string; punkte: number; kapitel: string[]; text?: Md;
  test?: { fragen: number; minuten: number; punkteJe: number }; mitbringen?: Md[];
  /** Weg für Einsteiger: Etappen in der richtigen Reihenfolge. text = ganz einfache Erklärung der Etappe, schritte = Lektionen
   *  (kern = gehört zum kürzesten Weg, wenn die Zeit knapp ist), optional = „nur wenn noch Zeit ist“ */
  weg?: { titel: string; text?: Md; optional?: boolean; schritte: { l: string; kern?: boolean; warum?: Md }[] }[] };
export type KursId = "mathe" | "rewe" | "im" | "bwl";

export type KursKopf = Pick<Kurs, "id" | "titel" | "fach" | "farbe" | "klausur">;
export const KURSE: KursKopf[] = [
  { id: "im", titel: "Internationales Management", fach: ["Int. Management", "Internationales Management"], farbe: "#4FC7D4", klausur: "2026-12-15T14:30:00+01:00" },
  { id: "bwl", titel: "Allgemeine BWL", fach: ["BWL", "Betriebswirtschaftslehre"], farbe: "#E7B94A", klausur: "2026-12-16T14:00:00+01:00" },
  { id: "rewe", titel: "Externes Rechnungswesen", fach: ["Rechnungswesen", "Externes Rechnungswesen"], farbe: "#F2995A", klausur: "2026-12-18T11:30:00+01:00" },
  { id: "mathe", titel: "Wirtschaftsmathematik", fach: ["Mathe", "Wirtschaftsmathematik"], farbe: "#6FA8F0", klausur: "2026-12-21T11:30:00+01:00" },
];

/** Lernstand einer Frage (Leitner-Kasten 0–5) */
export type Stand = { schluessel: string; box: number; faellig: string | null; richtig: number; falsch: number; zuletzt: string | null };
