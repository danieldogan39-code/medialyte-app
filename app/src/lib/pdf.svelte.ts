// PDF-Ansicht in der App: jedes PDF (Vorabend-Blätter, Skripte, Hausarbeits-Material, Rechnungen, Briefe) öffnet
// in einem eigenen Fenster innerhalb der App statt extern im Browser oder in einem anderen Programm.
// Gezeichnet wird mit pdf.js – das läuft gleich im Browser, im Mac-/Windows-Programm und in der Android-App
// (dort kann die eingebaute Webansicht PDFs sonst gar nicht anzeigen).
import { sb } from "./supabase";

export type PdfQuelle = {
  /** Dateiname beim Herunterladen und Titel oben im Fenster */
  name: string;
  /** entweder schon geladen … */
  blob?: Blob;
  /** … oder eine (signierte) Adresse; große Dateien wie Skripte lädt pdf.js dann stückweise */
  url?: string;
  /** auf dieser Seite öffnen (1 = erste) */
  seite?: number;
};

class PdfAnsicht {
  offen = $state.raw<PdfQuelle | null>(null);
  zeigen(q: PdfQuelle) { this.offen = { ...q, name: q.name.toLowerCase().endsWith(".pdf") ? q.name : q.name + ".pdf" }; }
  zu() { this.offen = null; }
}
export const pdfAnsicht = new PdfAnsicht();

/** PDF aus einem Speicher-Bucket in der App zeigen. false, wenn es die Datei nicht gibt. */
export async function pdfAusSpeicher(bucket: string, pfad: string, name?: string, seite?: number) {
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(pfad, 3600);
  if (error || !data?.signedUrl) return false;
  pdfAnsicht.zeigen({ url: data.signedUrl, name: name ?? pfad.split("/").pop() ?? "Dokument.pdf", seite });
  return true;
}

/** Ist das (nach Typ oder Dateiname) ein PDF? */
export const istPdf = (name?: string | null, typ?: string | null) => typ === "application/pdf" || /\.pdf$/i.test(name ?? "");
