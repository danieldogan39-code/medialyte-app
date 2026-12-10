"""Form der Lerninhalte prüfen, bevor sie verschlüsselt oder eingespielt werden (grob – die genaue Prüfung macht
app/scripts/lernen-pruefen.ts, beim Einspielen in der App zusatzLesen in app/src/lib/lernen/zusatz.ts).
Meldungen nennen nur Felder und Anzahlen, keine Inhalte."""
import re

KURSE = ("im", "bwl", "rewe", "mathe")
NAMEN = ("kernideen",) + KURSE
ID = re.compile(r"^[a-z0-9-]{1,40}$")


def _lektionen(o, ls):
    if not isinstance(ls, list):
        raise SystemExit(f"{o}: Lektionen fehlen")
    ids = set()
    for i, l in enumerate(ls):
        if not isinstance(l, dict) or not isinstance(l.get("id"), str) or not ID.match(l["id"]):
            raise SystemExit(f"{o}: Lektion {i + 1} ohne gültige ID")
        if l["id"] in ids:
            raise SystemExit(f"{o}: Lektions-ID doppelt (Lektion {i + 1})")
        ids.add(l["id"])
        if not isinstance(l.get("titel"), str) or not isinstance(l.get("inhalt"), list) or not isinstance(l.get("fragen"), list):
            raise SystemExit(f"{o}: Lektion {i + 1} ohne Titel, Inhalt oder Fragen")
        if not isinstance(l.get("dauer_min"), (int, float)) or l["dauer_min"] <= 0:
            raise SystemExit(f"{o}: Lektion {i + 1} ohne Lernzeit (dauer_min)")
    return len(ls)


def pruefen(name, d):
    """Prüft die Form und gibt eine Zusammenfassung mit Anzahlen zurück."""
    if name not in NAMEN:
        raise SystemExit(f"Unbekannter Name „{name}“ (erlaubt: {', '.join(NAMEN)})")
    if not isinstance(d, dict) or not isinstance(d.get("stand"), str) or not d["stand"].strip():
        raise SystemExit(f"{name}: Fassung (stand) fehlt")
    if name == "kernideen":
        kurse = d.get("kurse")
        if not isinstance(kurse, dict) or not kurse:
            raise SystemExit("kernideen: keine Fächer (kurse)")
        ideen = 0
        for kid, z in kurse.items():
            if kid not in KURSE:
                raise SystemExit(f"kernideen: unbekanntes Fach (erlaubt: {', '.join(KURSE)})")
            if not isinstance(z, dict):
                raise SystemExit(f"kernideen/{kid}: kein gültiger Eintrag")
            if "kern" in z:
                if not isinstance(z["kern"], dict):
                    raise SystemExit(f"kernideen/{kid}/kern: kein gültiger Eintrag")
                ideen += _lektionen(f"kernideen/{kid}/kern", z["kern"].get("lektionen"))
            for c in z.get("kapitel", []) or []:
                if not isinstance(c, dict) or not isinstance(c.get("id"), str) or not isinstance(c.get("titel"), str):
                    raise SystemExit(f"kernideen/{kid}/kapitel: Kapitel ohne ID oder Titel")
                _lektionen(f"kernideen/{kid}/kapitel", c.get("lektionen"))
        return f"{len(kurse)} {'Fach' if len(kurse) == 1 else 'Fächer'}, {ideen} Kernideen"
    if d.get("id") != name or not isinstance(d.get("kapitel"), list) or not d["kapitel"]:
        raise SystemExit(f"{name}: keine Kursdatei dieses Fachs (id, kapitel)")
    n = sum(_lektionen(f"{name}/kapitel", c.get("lektionen") if isinstance(c, dict) else None) for c in d["kapitel"])
    return f"{len(d['kapitel'])} Kapitel, {n} Lektionen"
