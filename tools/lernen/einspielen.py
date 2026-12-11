"""Läuft in GitHub Actions (.github/workflows/lerninhalte.yml): entschlüsselt die Lerninhalte aus eingang-lernen/*.bin
(erzeugt mit tools/lernen/verschluesseln.py) und legt sie in den privaten Speicher jedes Kontos, das schon Lerninhalte hat:
organizer/<konto>/lernen/<name>.json (vorhandene Datei wird ersetzt). Die App lädt sie beim nächsten Öffnen.

Das Repository ist öffentlich: Im Log stehen nur Anzahlen – keine Inhalte, keine Konten, keine Lektions-IDs.
Umgebung: SUPABASE_ACCESS_TOKEN, PROJECT_REF.
"""
import glob, gzip, importlib.util, json, os, re, sys

HIER = os.path.dirname(os.path.abspath(__file__))
CREATIVES = os.path.join(HIER, "..", "creatives")
sys.path.insert(1, CREATIVES)
from schluessel import entschluesseln, privat_aus_secret  # noqa: E402
from form import NAMEN, pruefen  # noqa: E402

# Zugänge wie beim Creatives-Eingang (gleichnamige Datei dort – deshalb über ihren Pfad geladen)
_spec = importlib.util.spec_from_file_location("creatives_einspielen", os.path.join(CREATIVES, "einspielen.py"))
_ce = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_ce)
BASIS, REF, TOKEN, anfrage, server_schluessel = _ce.BASIS, _ce.REF, _ce.TOKEN, _ce.anfrage, _ce.server_schluessel

UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def sql(q):
    code, body = anfrage(f"https://api.supabase.com/v1/projects/{REF}/database/query", "POST", json.dumps({"query": q}).encode(),
                         {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"})
    if code >= 300:
        sys.exit(f"Abfrage fehlgeschlagen (HTTP {code})")
    return json.loads(body)


def lesen(pfad, priv):
    """Eine Lieferung entschlüsseln, entpacken und prüfen: (name, JSON als Bytes)"""
    name = os.path.basename(pfad)[:-4]
    if name not in NAMEN:
        sys.exit(f"{os.path.basename(pfad)}: unbekannter Name (erlaubt: {', '.join(NAMEN)})")
    roh = entschluesseln(open(pfad, "rb").read(), priv)
    if roh[:2] == b"\x1f\x8b":
        roh = gzip.decompress(roh)
    daten = json.loads(roh)
    print(f"{name}: {pruefen(name, daten)}")
    return name, json.dumps(daten, ensure_ascii=False, separators=(",", ":")).encode()


PDF_NAME = re.compile(r"^vorabend-(im|bwl|rewe|mathe)$")


def pdf_lesen(pfad, priv):
    """Ein PDF entschlüsseln und prüfen: (name, Bytes)"""
    name = os.path.basename(pfad)[:-4]
    if not PDF_NAME.match(name):
        sys.exit(f"pdf/{os.path.basename(pfad)}: unbekannter Name")
    roh = entschluesseln(open(pfad, "rb").read(), priv)
    if roh[:2] == b"\x1f\x8b":
        roh = gzip.decompress(roh)
    if roh[:4] != b"%PDF":
        sys.exit(f"pdf/{name}: keine PDF-Datei")
    return name, roh


def main():
    dateien = sorted(glob.glob("eingang-lernen/*.bin"))
    pdfs = sorted(glob.glob("eingang-lernen/pdf/*.bin"))
    if not dateien and not pdfs:
        print("Nichts im Eingang.")
        return
    priv = privat_aus_secret(TOKEN)
    pakete = [lesen(pfad, priv) for pfad in dateien]
    pdf_pakete = [pdf_lesen(pfad, priv) for pfad in pdfs]

    # Konten mit Lerninhalten: wer schon Kursdateien im eigenen Speicher hat
    konten = sorted({z["konto"] for z in sql("select distinct split_part(name, '/', 1) as konto from storage.objects "
                                              "where bucket_id = 'organizer' and name like '%/lernen/%.json'") if UUID.match(z.get("konto") or "")})
    if not konten:
        sys.exit("Kein Konto mit Lerninhalten gefunden – nichts eingespielt.")
    key = server_schluessel()
    kopf = {"apikey": key, **({} if key.startswith("sb_secret_") else {"Authorization": f"Bearer {key}"})}
    for name, text in pakete:
        for konto in konten:
            code, _ = anfrage(f"{BASIS}/storage/v1/object/organizer/{konto}/lernen/{name}.json", "POST", text,
                              {**kopf, "Content-Type": "application/json", "x-upsert": "true", "cache-control": "no-cache"})
            if code >= 300:
                sys.exit(f"{name}: Hochladen fehlgeschlagen (HTTP {code})")
        print(f"✓ {name}: in {len(konten)} {'Konto' if len(konten) == 1 else 'Konten'} gelegt ({len(text) // 1024} KB)")
    for name, roh in pdf_pakete:
        for konto in konten:
            code, _ = anfrage(f"{BASIS}/storage/v1/object/organizer/{konto}/lernen/pdf/{name}.pdf", "POST", roh,
                              {**kopf, "Content-Type": "application/pdf", "x-upsert": "true", "cache-control": "no-cache"})
            if code >= 300:
                sys.exit(f"pdf/{name}: Hochladen fehlgeschlagen (HTTP {code})")
        print(f"✓ pdf/{name}: in {len(konten)} {'Konto' if len(konten) == 1 else 'Konten'} gelegt ({len(roh) // 1024} KB)")


if __name__ == "__main__":
    main()
