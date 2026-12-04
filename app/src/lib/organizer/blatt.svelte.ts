// Offene Fenster des Organizers (Aufgabe, Termin, Gewohnheit, Schnelleingabe) – immer höchstens eins
import type { Aufgabe, Gewohnheit, Termin } from "./typen";

type Offen =
  | { art: "aufgabe"; a?: Partial<Aufgabe> }
  | { art: "termin"; t?: Partial<Termin> }
  | { art: "gewohnheit"; g?: Partial<Gewohnheit> }
  | { art: "schnell"; text?: string };

class Blatt {
  offen = $state<Offen | null>(null);
  nr = $state(0);
  auf(o: Offen) { this.offen = o; this.nr++; }
  zu() { this.offen = null; }
}
export const blatt = new Blatt();
