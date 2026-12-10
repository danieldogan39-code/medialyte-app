"""Lerninhalte für die App verschlüsselt in den Eingang legen (das Repository ist öffentlich).

Aufruf (im Repository):  python3 tools/lernen/verschluesseln.py <datei.json> [name]
  name: kernideen (Standard) – Kernideen-Zusatz {stand, kurse: {im|bwl|rewe|mathe: {kern, kapitel?, glossar?, marken?}}}
        im | bwl | rewe | mathe – eine ganze Kursdatei (ersetzt den Kurs in der App)

Ergebnis: eingang-lernen/<name>.bin = gzip(JSON), verschlüsselt mit tools/creatives/schluessel.pub (Format MLC1, siehe
tools/creatives/schluessel.py). Entschlüsseln kann nur der Ablauf „Lerninhalte einspielen“ (.github/workflows/lerninhalte.yml):
Er legt die Datei nach dem Push auf main in den privaten Speicher jedes Kontos, das Lerninhalte hat
(organizer/<konto>/lernen/<name>.json). Ausgegeben werden nur Anzahlen, keine Inhalte.
"""
import gzip, json, os, sys

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(1, os.path.join(HIER, "..", "creatives"))
from schluessel import verschluesseln  # noqa: E402
from form import pruefen  # noqa: E402

WURZEL = os.path.normpath(os.path.join(HIER, "..", ".."))


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    quelle, name = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "kernideen")
    daten = json.load(open(quelle, encoding="utf-8"))
    zusammenfassung = pruefen(name, daten)   # bricht mit einer verständlichen Meldung ab, wenn die Form nicht passt
    roh = json.dumps(daten, ensure_ascii=False, separators=(",", ":")).encode()
    pub = open(os.path.join(WURZEL, "tools", "creatives", "schluessel.pub")).read()
    paket = verschluesseln(gzip.compress(roh, 9, mtime=0), pub)
    ziel = os.path.join(WURZEL, "eingang-lernen", f"{name}.bin")
    os.makedirs(os.path.dirname(ziel), exist_ok=True)
    open(ziel, "wb").write(paket)
    print(f"{os.path.relpath(ziel, WURZEL)}: {zusammenfassung} · {len(roh) // 1024} KB JSON → {len(paket) // 1024} KB verschlüsselt")


if __name__ == "__main__":
    main()
