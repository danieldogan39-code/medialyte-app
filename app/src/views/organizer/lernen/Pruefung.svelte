<script lang="ts">
  // Prüfungssimulation: gemischte Fragen aus dem ganzen Kurs, Zeitlimit, keine Hilfe – Auswertung mit Notenschätzung erst am Ende
  import Icon from "../../../components/Icon.svelte";
  import FrageKarte from "../../../components/lernen/FrageKarte.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { erzeuge } from "../../../lib/lernen/generator";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { loesungText, punkteVon, stufeVon, type Antwort } from "../../../lib/lernen/pruefen";
  import { KURSE, type Frage, type KursId, type Lektion } from "../../../lib/lernen/typen";
  import { note } from "./note";
  import { lies, merk } from "../../../lib/speicher";
  import { router } from "../../../lib/router.svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { kursZiel } from "../../../lib/organizer/lernvorschlag";

  // ziel: Kurztest zur Vorbereitung auf ein Zwischenziel (z. B. Bonustest) – Kapitel und Format kommen von dort
  let { kurs: kid, ziel: zid = null }: { kurs: KursId; ziel?: string | null } = $props();
  const kopf = KURSE.find((k) => k.id === kid)!;
  const kurs = $derived(lernen.kurse[kid] ?? null);
  // quelle: Lernstand-Schlüssel der Rechenaufgabe, aus der eine Auswahlfrage gebaut wurde (nur für die Reihenfolge – gewertet wird sie im Lernstand nicht)
  // teil: Klausurteil der Probeklausur nach Bauplan; seed: Zahlen einer erzeugten Rechenaufgabe (Schlüssel „gen:…“, fürs Fehlerheft)
  type E = { lektion: Lektion; frage: Frage; schluessel: string | null; punkte: number; erreicht?: number; quelle?: string; teil?: string; seed?: number };
  const zz = $derived(zid ? kurs?.ziele?.find((x) => x.id === zid) ?? null : null);

  let phase = $state<"start" | "laeuft" | "ende">("start");
  let liste = $state<E[]>([]), pos = $state(0), ende = $state(0), rest = $state(0), dauer = $state(0);
  let beginn = 0, uhr: number | undefined;

  // Klausur ohne Ankreuzaufgaben: nur Aufgaben zum Schreiben und Rechnen – keine Auswahl-, Wahr/Falsch-, Zuordnungs- und Reihenfolgefragen …
  const ohneAnkreuzen = $derived(!!kurs?.ohneAnkreuzen);
  // … und keine Tabellen, in die man nur Begriffe aus einem Vorrat einsetzt (Rechentabellen bleiben)
  const ankreuzen = (f: Frage) => f.typ === "mc" || f.typ === "wahr" || f.typ === "zuordnen" || f.typ === "reihe" || (f.typ === "tabelle" && !f.zeilen.some((z) => z.some((c) => typeof c === "object" && "z" in c)));
  function zusammenstellen(anzahl: number) {
    const k = kurs!; const pool: E[] = [];
    for (const c of k.kapitel) for (const l of c.lektionen) {
      if (l.art === "uebung") continue;   // die großen Original-Übungen sprengen die Zeit einer Simulation
      for (const f of l.fragen) if (!(ohneAnkreuzen && ankreuzen(f))) pool.push({ lektion: l, frage: f, schluessel: lernen.key(kid, l.id, f.id), punkte: punkteVon(f) });
      for (const g of l.generatoren ?? []) { const seed = Math.floor(Math.random() * 2 ** 31), f = { ...erzeuge(g, seed), id: `${g.id}-${seed}` }; pool.push({ lektion: l, frage: f, schluessel: `gen:${kid}/${l.id}/${g.id}`, seed, punkte: punkteVon(f) }); }
    }
    // je Kapitel anteilig ziehen, damit der ganze Stoff vorkommt
    const nachKap = k.kapitel.map((c) => { const ids = new Set(c.lektionen.map((l) => l.id)); return pool.filter((e) => ids.has(e.lektion.id)).sort(() => Math.random() - 0.5); });
    const out: E[] = []; let i = 0;
    while (out.length < Math.min(anzahl, pool.length)) { const t = nachKap[i % nachKap.length]; if (t.length) out.push(t.pop()!); i++; if (i > anzahl * 20) break; }
    return out.sort(() => Math.random() - 0.5);
  }
  // ---------- Probeklausur nach dem echten Bauplan: Die Klausurkarte der Kernideen sagt, welche Aufgabe wie viele Punkte hat und welche
  // Kernideen dazu gehören. Je Teil kommen passende Aufgaben (zum Schreiben und Rechnen zuerst, schwere zuerst, Rechenaufgaben mit neuen Zahlen),
  // die Punkte werden auf die echten Punkte des Teils umgerechnet, die Zeit ist die echte Klausurzeit. Falsches kommt wie immer ins Fehlerheft.
  const bauplan = $derived(kurs?.kern?.karte?.filter((e) => e.ideen.length) ?? []);
  const minutenIn = (t?: string) => { const m = /(\d{2,3})\s*Minuten/.exec(t ?? ""); return m ? Number(m[1]) : null; };
  const bauMin = $derived(minutenIn(kurs?.kern?.text) ?? minutenIn(kurs?.format) ?? 120);
  const bauPunkte = $derived(bauplan.reduce((n, e) => n + e.punkte, 0));
  let probe = $state(false);
  function probeZusammenstellen(): E[] {
    const k = kurs!, alleL = k.kapitel.flatMap((c) => c.lektionen), schon = new Set<string>(), out: E[] = [];
    for (const e of bauplan) {
      const pool: E[] = [];
      for (const l of e.ideen.map((i) => alleL.find((x) => x.id === i)).filter((x): x is Lektion => !!x)) {
        for (const f of l.fragen) pool.push({ lektion: l, frage: f, schluessel: lernen.key(kid, l.id, f.id), punkte: punkteVon(f), teil: e.titel });
        for (const g of l.generatoren ?? []) { const seed = Math.floor(Math.random() * 2 ** 31), f = { ...erzeuge(g, seed), id: `${g.id}-${seed}` }; pool.push({ lektion: l, frage: f, schluessel: `gen:${kid}/${l.id}/${g.id}`, seed, punkte: punkteVon(f), teil: e.titel }); }
      }
      const rang = (x: E) => (ankreuzen(x.frage) ? 20 : 0) + (3 - stufeVon(x.frage)) * 4 + (x.frage.typ === "karte" ? 3 : 0);
      const frei = pool.filter((x) => !schon.has(x.schluessel!)).sort(() => Math.random() - 0.5).sort((a, b) => rang(a) - rang(b));
      const wahl: E[] = []; let summe = 0;
      for (const x of frei) { if (wahl.length >= 3 || (wahl.length && summe >= e.punkte * 0.75)) break; if (wahl.some((y) => y.schluessel === x.schluessel)) continue; wahl.push(x); summe += x.punkte; }
      if (!wahl.length) continue;
      // auf die echten Punkte des Teils umrechnen (halbe Punkte), der letzte bekommt den Rest
      let vergeben = 0;
      wahl.forEach((x, i) => { const p = i === wahl.length - 1 ? e.punkte - vergeben : Math.max(0.5, Math.round((x.punkte / summe) * e.punkte * 2) / 2); vergeben += p; x.punkte = p; schon.add(x.schluessel!); out.push(x); });
    }
    return out;
  }
  // Kurztest: nur Single-Choice-Fragen aus gewählten Kapiteln, je 0,5 Punkte – wie die Bonus-Tests in der Vorlesung
  let kurz = $state(false), kapWahl = $state<string[]>([]);
  const kurzPunkte = $derived(zz?.test?.punkteJe ?? 0.5), kurzFragen = $derived(zz?.test?.fragen ?? 10), kurzMin = $derived(zz?.test?.minuten ?? 15);
  let vorbelegt = false;
  $effect(() => { if (zz && !vorbelegt) { vorbelegt = true; kapWahl = [...zz.kapitel]; } });
  const einfach = (f: Frage) => f.typ === "mc" && f.richtig.length === 1;   // genau eine richtige Antwort
  // Rechenaufgaben als Auswahl aus vier Ergebnissen – so stellen die Tests sie: erst rechnen, dann ankreuzen.
  // Falsche Ergebnisse liegen nah am richtigen (±10 %, halb, doppelt, Vorzeichen …), damit Schätzen nicht reicht.
  function alsAuswahl(f: Extract<Frage, { typ: "zahl" }>): Frage | null {
    const a = f.antwort;
    if (!Number.isFinite(a)) return null;
    const stellen = Math.min(4, (String(a).split(".")[1] ?? "").length), runde = (x: number) => Math.round(x * 10 ** stellen) / 10 ** stellen;
    const tol = Math.max(f.toleranz ?? 0, 10 ** -stellen / 2);
    const kandidaten = (a === 0 ? [1, -1, 2, 0.5, 10] : [a * 1.1, a * 0.9, a * 2, a / 2, -a, a + 1, a - 1, a * 1.5, a * 10, a / 10, a + 10 ** -stellen * 5]).map(runde).sort(() => Math.random() - 0.5);
    const falsch: number[] = [];
    for (const x of kandidaten) { if (falsch.length === 3) break; if (Math.abs(x - a) > tol * 2 && falsch.every((y) => Math.abs(y - x) > tol)) falsch.push(x); }
    if (falsch.length < 3) return null;
    const zeig = (x: number) => x.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen }) + (f.einheit ? (f.einheit === "%" ? " %" : " " + f.einheit) : "");
    const alle = [a, ...falsch].sort((x, y) => x - y);
    return { ...f, typ: "mc", stufe: stufeVon(f), optionen: alle.map(zeig), richtig: [alle.indexOf(a)] } as Frage;   // bleibt so schwer wie die Rechenaufgabe
  }
  const kurzPool = (ids: string[]) => kurs ? kurs.kapitel.filter((c) => ids.includes(c.id)).map((c) => c.lektionen.filter((l) => l.art !== "uebung").flatMap((l) => l.fragen.flatMap((f): E[] => {
    if (einfach(f)) return [{ lektion: l, frage: f, schluessel: lernen.key(kid, l.id, f.id), punkte: kurzPunkte }];
    if (f.typ === "zahl" && !f.material?.some((b) => b.t !== "text")) { const m = alsAuswahl(f); return m ? [{ lektion: l, frage: m, schluessel: null, quelle: lernen.key(kid, l.id, f.id), punkte: kurzPunkte }] : []; }
    return [];
  }))) : [];
  const kurzDa = $derived(kurzPool(kapWahl).reduce((n, t) => n + t.length, 0));
  function kurzZusammenstellen(anzahl: number) {
    // aus jedem gewählten Kapitel gleich viele; Unsicheres und Neues zuerst
    const rang = (e: E) => { const st = e.schluessel || e.quelle ? lernen.stand[(e.schluessel ?? e.quelle)!] : null; return !st ? 1 : st.box <= 1 || st.falsch > st.richtig ? 0 : 2 + st.box; };
    const t = kurzPool(kapWahl).map((x) => x.sort(() => Math.random() - 0.5).sort((a, b) => rang(a) - rang(b)).reverse());
    const out: E[] = []; let i = 0;
    while (out.length < anzahl && t.some((x) => x.length)) { const x = t[i % t.length]; if (x.length) out.push(x.pop()!); i++; }
    return out.sort(() => Math.random() - 0.5);
  }
  // Üben vor dem Kurztest: dieselbe Art Fragen, aber ohne Uhr, leichte zuerst, mit Rückmeldung, Hilfe und Erklärung nach jeder Frage.
  // Zuerst kommen Fragen aus Lektionen, die schon gelesen sind – in der Reihenfolge des Einsteiger-Wegs.
  let ueben = $state(false);
  function uebenZusammenstellen(anzahl: number) {
    const folge = (zz?.weg ?? []).flatMap((w) => w.schritte.map((x) => x.l)), platz = (e: E) => { const i = folge.indexOf(e.lektion.id); return i < 0 ? 999 : i; };
    const alle = kurzPool(kapWahl).flat(), gelesen = alle.filter((e) => lernen.gelesen(kid, e.lektion.id));
    const pool = (gelesen.length >= anzahl ? gelesen : alle).sort(() => Math.random() - 0.5);
    // je Lektion höchstens drei, die leichtesten zuerst – so bleibt es gemischt und fängt einfach an
    const jeLektion = new Map<string, number>();
    return pool.sort((a, b) => stufeVon(a.frage) - stufeVon(b.frage) || platz(a) - platz(b))
      .filter((e) => { const n = jeLektion.get(e.lektion.id) ?? 0; if (n >= 3) return false; jeLektion.set(e.lektion.id, n + 1); return true; })
      .slice(0, anzahl).sort((a, b) => platz(a) - platz(b) || stufeVon(a.frage) - stufeVon(b.frage));
  }
  function starten(anzahl: number, min: number, alsKurztest = false, alsUeben = false, alsProbe = false) {
    kurz = alsKurztest; ueben = alsUeben; probe = alsProbe;
    liste = alsProbe ? probeZusammenstellen() : alsUeben ? uebenZusammenstellen(anzahl) : alsKurztest ? kurzZusammenstellen(anzahl) : zusammenstellen(anzahl); pos = 0; phase = "laeuft"; beginn = Date.now(); ende = beginn + min * 60_000; rest = min * 60;
    besuch = sitzung.betreten(kursZiel(kid, "pruefung", alsKurztest ? "Kurztest" : alsProbe ? "Probeklausur" : "Prüfungssimulation", router.pfad));   // Lernzeit läuft mit, ohne Pausen-Unterbrechung
    if (!alsUeben) uhr = setInterval(() => { rest = Math.max(0, Math.round((ende - Date.now()) / 1000)); if (!rest) abschliessen(); }, 1000) as unknown as number;
  }
  let besuch = 0;
  $effect(() => () => { clearInterval(uhr); sitzung.verlassen(besuch); });

  function antwort(anteil: number, a?: Antwort) {
    const e = liste[pos]; liste[pos] = { ...e, erreicht: anteil * e.punkte };
    if (e.schluessel) lernen.antwort(kopf, e.schluessel, anteil >= 1 ? 1 : anteil > 0 ? 0.5 : 0, { antwort: a, seed: e.schluessel.startsWith("gen:") ? e.seed : undefined });
    pos++; scrollTo({ top: 0 });
    if (pos >= liste.length) abschliessen();
  }
  async function abschliessen() {
    if (phase !== "laeuft") return;
    clearInterval(uhr); phase = "ende"; dauer = Math.round((Date.now() - beginn) / 1000);
    sitzung.simulationEnde();
    if (kurz) {   // ein Kurztest ist keine ganze Simulation: keine Notenschätzung, die geplante Simulation bleibt offen
      // Ergebnis für die Vorbereitungsseite merken (auf diesem Gerät)
      if (zid && !ueben) merk(`lern:kurz:${kid}:${zid}`, [...lies<{ t: string; r: number; n: number; s: number }[]>(`lern:kurz:${kid}:${zid}`, []), { t: new Date().toISOString(), r: liste.filter((e) => (e.erreicht ?? 0) >= e.punkte).length, n: liste.length, s: dauer }].slice(-20));
      return;
    }
    await lernen.laufSpeichern({ kurs: kid, punkte: Math.round(summe() * 10) / 10, max: max(), dauer_s: dauer, fehler: liste.filter((e) => (e.erreicht ?? 0) < e.punkte).map((e) => e.lektion.id) });
  }
  const summe = () => liste.reduce((n, e) => n + (e.erreicht ?? 0), 0);
  const max = () => liste.reduce((n, e) => n + e.punkte, 0);
  // was jetzt im Fehlerheft steht (falsch oder nur teilweise richtig)
  const imHeft = () => liste.filter((e) => e.schluessel && e.erreicht != null && e.erreicht < e.punkte).length;
  const teile = () => { const m = new Map<string, { p: number; e: number }>(); for (const e of liste) if (e.teil) { const x = m.get(e.teil) ?? { p: 0, e: 0 }; x.p += e.punkte; x.e += e.erreicht ?? 0; m.set(e.teil, x); } return [...m]; };
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
</script>

<div class="pr" style="--f: {kopf.farbe}">
  <a class="zurueck" href={zid ? `#/o/lernen/ziel/${kid}/${zid}` : "#/o/lernen/" + kid}><Icon name="left" size={15} />{zz ? zz.titel : kopf.titel}</a>

  {#if phase === "start"}
    <section class="start card">
      <span class="ic"><Icon name="target" size={26} /></span>
      {#if zz}
      <h1>Kurztest</h1>
      <p class="muted">Wie im Test: eine Frage nach der anderen, kein Tipp, die Uhr läuft. Die Auswertung mit allen Lösungen kommt am Ende.</p>
      {:else}
      <h1>Prüfungssimulation</h1>
      <p class="muted">Fragen aus allen Kapiteln, gemischt wie in der Klausur. Kein Tipp, keine Lösung zwischendurch – die Auswertung kommt am Ende, mit Notenschätzung und allen Lösungen.</p>
      {#if ohneAnkreuzen}<p class="muted"><b>Ohne Ankreuzaufgaben:</b> In dieser Klausur gibt es kein Multiple Choice. Die Simulation stellt deshalb nur Aufgaben zum Schreiben und Rechnen – Textantworten bewertest du am Ende selbst an der Musterlösung.</p>{/if}
      <div class="wahl">
        {#if ohneAnkreuzen}
          <button class="btn" disabled={!kurs} onclick={() => starten(8, 35)}><b>Kurz</b><small>8 Aufgaben · 35 Min.</small></button>
          <button class="btn btn--primary org-primary" disabled={!kurs} onclick={() => starten(20, 90)}><b>Voll</b><small>20 Aufgaben · 90 Min.</small></button>
        {:else}
          <button class="btn" disabled={!kurs} onclick={() => starten(20, 35)}><b>Kurz</b><small>20 Aufgaben · 35 Min.</small></button>
          <button class="btn btn--primary org-primary" disabled={!kurs} onclick={() => starten(40, 90)}><b>Voll</b><small>40 Aufgaben · 90 Min.</small></button>
        {/if}
      </div>
      {/if}
      {#if !zz && bauplan.length}
        <div class="kurz probe">
          <b>Probeklausur wie echt: {bauPunkte} Punkte in {bauMin} Minuten</b>
          <span class="muted">Genau nach dem Bauplan der echten Klausur ({bauplan.length} Aufgabenteile, gleiche Punkte, gleiche Reihenfolge). Keine Hilfe, die Uhr läuft. Rechenaufgaben kommen mit neuen Zahlen. Was du falsch oder nur halb hast, kommt danach automatisch ins Fehlerheft.</span>
          <button class="btn btn--primary org-primary" disabled={!kurs} onclick={() => starten(0, bauMin, false, false, true)}><Icon name="clock" size={14} />Probeklausur starten</button>
        </div>
      {/if}
      {#if kurs && !ohneAnkreuzen}
        <div class="kurz">
          <b>Kurztest: {kurzFragen} Single-Choice-Fragen in {kurzMin} Minuten</b>
          <span class="muted">{#if zz}Vorbereitung auf „{zz.titel}“: die Kapitel sind schon gewählt. {/if}Wie ein Bonus-Test in der Vorlesung: je richtige Antwort {kurzPunkte.toLocaleString("de-DE")} Punkte. Rechenaufgaben kommen als Auswahl aus vier Ergebnissen – rechne auf Papier, dann wähle.{#if !zz} Wähle die Kapitel, um die es geht.{/if}</span>
          <div class="chips">
            {#each kurs.kapitel as c (c.id)}{#if c.lektionen.some((l) => l.art !== "uebung" && l.fragen.some((f) => einfach(f) || f.typ === "zahl"))}
              <button class:on={kapWahl.includes(c.id)} aria-pressed={kapWahl.includes(c.id)} onclick={() => (kapWahl = kapWahl.includes(c.id) ? kapWahl.filter((x) => x !== c.id) : [...kapWahl, c.id])}>{c.titel}</button>
            {/if}{/each}
          </div>
          <button class="btn btn--primary org-primary" disabled={kurzDa < kurzFragen} onclick={() => starten(kurzFragen, kurzMin, true)}><Icon name="play" size={14} fill />{kapWahl.length ? (kurzDa < kurzFragen ? "Zu wenige Fragen in dieser Auswahl" : "Kurztest starten") : "Erst Kapitel wählen"}</button>
          <button class="btn" disabled={kurzDa < kurzFragen} onclick={() => starten(kurzFragen, kurzMin, true, true)} title="Dieselbe Art Fragen wie im Test – aber ohne Uhr, leichte zuerst, mit Hilfe und Erklärung nach jeder Frage"><Icon name="sparkles" size={14} />Erst üben: ohne Uhr, mit Erklärung</button>
        </div>
      {/if}
      {#if kurs}<details class="format" open={typeof innerWidth === "number" && innerWidth > 700}><summary>So läuft die echte Klausur</summary><div class="md">{@html md(kurs.format)}</div></details>{/if}
    </section>
  {:else if phase === "laeuft" && liste[pos]}
    <div class="leiste">
      <span class="num zahl">Aufgabe {pos + 1} von {liste.length} · {liste[pos].punkte.toLocaleString("de-DE")} P.{#if liste[pos].teil} · {liste[pos].teil}{/if}</span>
      {#if ueben}<span class="uhr num">ohne Uhr</span>{:else}<span class="uhr num" class:knapp={rest < 300}><Icon name="clock" size={15} />{mmss(rest)}</span>{/if}
      <button class="btn btn--s" onclick={abschliessen}>{ueben ? "Beenden" : "Abgeben"}</button>
    </div>
    <div class="fort"><i style="width:{(pos / liste.length) * 100}%"></i></div>
    <div class="karte card">{#key pos}{#if ueben}<FrageKarte frage={liste[pos].frage} seed={pos + 3} lektion={liste[pos].lektion} kurs={kid} onfertig={antwort} />{:else}<FrageKarte frage={liste[pos].frage} modus="pruefung" seed={pos + 3} onfertig={antwort} />{/if}{/key}</div>
  {:else if phase === "ende"}
    {@const q = summe() / max()}
    <section class="erg card">
      <span class="gross num">{Math.round(q * 100)} %</span>
      {#if kurz && ueben}
        <b>Übungsrunde: {liste.filter((e) => (e.erreicht ?? 0) >= e.punkte).length} von {liste.length} richtig</b>
        <p class="muted">Sitzen die meisten? Dann mach den Kurztest mit Uhr. Wenn nicht: Lies die Lektionen zu den Fehlern unten und übe noch eine Runde – es kommen andere Fragen.</p>
        <button class="btn" onclick={() => { phase = "start"; }}><Icon name="refresh" size={15} />Zurück zur Auswahl</button>
      {:else if kurz}
        <b>{liste.filter((e) => (e.erreicht ?? 0) >= e.punkte).length} von {liste.length} richtig · {summe().toLocaleString("de-DE")} von {max().toLocaleString("de-DE")} Punkten · {mmss(dauer)} Min.</b>
        <p class="muted">{liste.some((e) => e.erreicht == null) ? "Nicht alle Fragen beantwortet: Im echten Test lieber raten als leer lassen – von einem Abzug für falsche Antworten steht in der Ankündigung nichts. " : ""}Arbeite die Fehler unten nach und mach den Kurztest danach noch einmal – es kommen andere Fragen.</p>
        <button class="btn" onclick={() => { phase = "start"; }}><Icon name="refresh" size={15} />Noch ein Kurztest</button>
      {:else}
      <b>{Math.round(summe() * 10) / 10} von {max()} Punkten · Note ≈ {note(q)} · {mmss(dauer)} Min.</b>
      <p class="muted">{q >= 0.5 ? "Bestanden – jetzt die Fehler unten nacharbeiten." : "Noch nicht bestanden. Arbeite die Lektionen mit Fehlern nach und wiederhole die Simulation in ein paar Tagen."} Die Note ist nur eine Schätzung nach der üblichen Skala (50 % = 4,0).</p>
      {#if probe && teile().length}
        <table class="teile">
          <thead><tr><th>Aufgabenteil</th><th>Punkte</th></tr></thead>
          <tbody>{#each teile() as [t, x] (t)}<tr class:schwach={x.e < x.p * 0.5}><td>{t}</td><td class="num">{(Math.round(x.e * 10) / 10).toLocaleString("de-DE")} / {x.p.toLocaleString("de-DE")}</td></tr>{/each}</tbody>
        </table>
      {/if}
      {#if imHeft()}<p class="muted"><b>{imHeft()} {imHeft() === 1 ? "Aufgabe steht" : "Aufgaben stehen"} jetzt im Fehlerheft.</b> Dort kannst du sie gezielt wiederholen; Rechenaufgaben kommen mit neuen Zahlen.</p>
        <a class="btn btn--primary org-primary" href={"#/o/lernen/abfrage/fehler/" + kid}><Icon name="heft" size={15} />Fehler jetzt wiederholen</a>{/if}
      {/if}
    </section>
    <h2>Auswertung</h2>
    <ol class="liste">
      {#each liste as e, i}
        {@const ok = (e.erreicht ?? 0) >= e.punkte}
        <li class:ok class:offen={e.erreicht == null}>
          <div class="z"><span class="nr num">{i + 1}</span><span class="md fr">{@html md(e.frage.frage)}</span><span class="p num">{(Math.round((e.erreicht ?? 0) * 10) / 10).toLocaleString("de-DE")}/{e.punkte.toLocaleString("de-DE")}</span></div>
          {#if !ok}
            <div class="loes"><span class="muted">Lösung:</span> <span class="md">{@html e.frage.typ === "frei" || e.frage.typ === "karte" ? md(loesungText(e.frage)) : mdZeile(loesungText(e.frage))}</span></div>
            {#if e.frage.erkl}<div class="md erkl">{@html md(e.frage.erkl)}</div>{/if}
            <a href={`#/o/lernen/${kid}/${e.lektion.id}`}>Lektion: {e.lektion.titel}</a>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</div>

<style>
  .pr { max-width: 820px; margin: 0 auto; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 12px; }
  .start { display: grid; justify-items: center; gap: 10px; padding: 28px 22px; border-radius: 22px; text-align: center; }
  .ic { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); }
  h1 { margin: 0; }
  .start p { margin: 0; max-width: 520px; }
  .format { text-align: left; width: 100%; max-width: 560px; padding: 12px 14px; border-radius: 14px; background: var(--bg-2); color: var(--text-2); font-size: .9rem; line-height: 1.55; }
  .format :global(b) { color: var(--text); }
  .format :global(ul) { padding-left: 1.2em; margin: .3em 0; }
  .format :global(p) { margin: 0 0 .4em; }
  .format summary { cursor: pointer; font-weight: 600; color: var(--text); list-style: none; display: flex; align-items: center; justify-content: space-between; min-height: 32px; }
  .format summary::-webkit-details-marker { display: none; }
  .format summary::after { content: ""; width: 8px; height: 8px; border-right: 2px solid var(--steel); border-bottom: 2px solid var(--steel); transform: rotate(45deg); margin: 0 4px 4px 0; transition: transform .25s ease; }
  .format[open] summary::after { transform: rotate(225deg); margin-bottom: -4px; }
  .format[open] summary { margin-bottom: 8px; }
  .kurz { display: grid; justify-items: center; gap: 8px; width: 100%; max-width: 560px; padding: 14px; border-radius: 16px; border: 1px dashed var(--line-2); margin-bottom: 6px; }
  .kurz > b { color: var(--text); }
  .kurz > span { font-size: .88rem; }
  .probe { border-style: solid; border-color: color-mix(in srgb, var(--f) 50%, var(--line)); background: color-mix(in srgb, var(--f) 7%, transparent); }
  .teile { width: 100%; max-width: 520px; border-collapse: collapse; font-size: .88rem; margin-top: 6px; text-align: left; }
  .teile th, .teile td { padding: 6px 8px; border-bottom: 1px solid var(--line); }
  .teile th { color: var(--steel); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  .teile td.num { text-align: right; white-space: nowrap; }
  .teile tr.schwach td { color: #F27A6A; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 2px 0; }
  .chips button { min-height: 34px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; font-size: .84rem; cursor: pointer; }
  .chips button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--text); }
  .wahl { display: flex; gap: 10px; margin: 6px 0 8px; flex-wrap: wrap; justify-content: center; }
  @media (max-width: 700px) { .wahl { width: 100%; } .wahl .btn { flex: 1; padding: 0 10px; } .start { padding: 24px 16px; } }
  .wahl .btn { flex-direction: column; gap: 0; min-height: 58px; padding: 0 26px; border-radius: 16px; }
  .wahl small { font-weight: 400; font-size: .78rem; opacity: .85; }
  .leiste { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  .zahl { color: var(--steel); font-size: .88rem; flex: 1; }
  .uhr { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 1.05rem; }
  .uhr.knapp { color: #F27A6A; }
  .fort { height: 6px; border-radius: 3px; background: rgba(203, 215, 235, .1); overflow: hidden; margin-bottom: 16px; }
  .fort i { display: block; height: 100%; background: var(--f); transition: width .4s var(--ease); }
  .karte { padding: 20px; border-radius: 20px; }
  .erg { display: grid; justify-items: center; gap: 6px; padding: 26px; border-radius: 22px; text-align: center; }
  .erg p { margin: 0; max-width: 520px; }
  .gross { font-size: 3rem; font-weight: 700; color: var(--f); line-height: 1; }
  h2 { font-size: 1.05rem; margin: 24px 0 10px; }
  .liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .liste li { display: grid; gap: 8px; padding: 12px 14px; border-radius: 14px; background: var(--panel); border: 1px solid rgba(242, 122, 106, .3); }
  .liste li.ok { border-color: rgba(76, 195, 138, .3); }
  .z { display: flex; gap: 10px; align-items: flex-start; }
  .nr { width: 24px; height: 24px; flex: none; border-radius: 8px; display: grid; place-items: center; background: var(--bg-2); color: var(--steel); font-size: .76rem; font-weight: 700; }
  .fr { flex: 1; min-width: 0; font-size: .92rem; }
  .p { font-weight: 700; font-size: .86rem; color: #F27A6A; }
  .ok .p { color: var(--ok); }
  .md { color: var(--text-2); line-height: 1.55; }
  .md :global(p) { margin: 0 0 .4em; } .md :global(p:last-child) { margin: 0; }
  .md :global(b) { color: var(--text); }
  .loes { font-size: .9rem; padding: 8px 10px; border-radius: 10px; background: rgba(76, 195, 138, .08); }
  .erkl { font-size: .88rem; }
  .liste a { font-size: .84rem; color: var(--f); text-decoration: none; }
</style>
