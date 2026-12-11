<script lang="ts">
  // Abfrage: fällige Wiederholungen, neue Fragen, ein Kurs, Schwachstellen, eine Lektion, Rechentraining,
  // die offenen Einträge aus dem Fehlerheft (art „fehler“), ein Klausurteil (art „teil“) oder die Kernideen (art „kern“, ein Fach oder alle).
  // Kernideen gemischt mit „Methode erkennen“ (art „kern“, lektion „methode“): Vor jeder Aufgabe zuerst wählen, welche Kernidee gefragt ist –
  // in der Klausur steht nicht dabei, welches Schema man braucht. Aufgaben aus derselben Kernidee kommen nie direkt hintereinander.
  // Falsche Antworten kommen in derselben Runde nochmal (ohne zu zählen) und danach öfter, bis sie sitzen.
  import Icon from "../../../components/Icon.svelte";
  import FrageKarte from "../../../components/lernen/FrageKarte.svelte";
  import Marke from "../../../components/lernen/Marke.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { erzeuge } from "../../../lib/lernen/generator";
  import { istPraxis, STUFE, stufeVon, type Antwort } from "../../../lib/lernen/pruefen";
  import { gewichte, teileVon } from "../../../lib/lernen/klausur";
  import { router } from "../../../lib/router.svelte";
  import { untrack } from "svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { kursZiel } from "../../../lib/organizer/lernvorschlag";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import Baustein from "../../../components/lernen/Baustein.svelte";
  import { KURSE, type Frage, type Kurs, type KursId, type Lektion, type Marke as MarkeT } from "../../../lib/lernen/typen";

  let { art, kurs: kid, lektion: lid, gen }: { art: string; kurs: KursId | null; lektion: string | null; gen: string | null } = $props();
  type E = { kurs: Kurs; lektion: Lektion; frage: Frage; schluessel: string; seed: number; wieder?: boolean; probe?: boolean };   // probe: Nachrunde mit den falschen – zählt in der Anzeige, ändert den Lernstand nicht

  let liste = $state<E[]>([]), pos = $state(0), gebaut = $state(false);
  let richtig = $state(0), gezaehlt = $state(0);
  let falsche = $state<E[]>([]);
  const start = Date.now();

  const kurseDa = $derived(KURSE.every((k) => lernen.kurse[k.id]));
  // Kernideen über alle Fächer: es reicht, wenn jedes Fach geladen ist oder fest fehlt
  const bereit = $derived(kid ? !!lernen.kurse[kid] : art === "kern" ? KURSE.every((k) => lernen.kurse[k.id] || lernen.fehlt.includes(k.id)) : kurseDa);
  // art „marke“: nur Fragen zu einer Skript-Markierung, z. B. alle Sternfolien (lektion = Name der Markierung)
  const markeInfo = $derived(art === "marke" && kid && lid ? lernen.kurse[kid]?.marken?.[lid as MarkeT] ?? null : null);
  const teilTitel = $derived(art === "teil" && kid && lid && lernen.kurse[kid] ? teileVon(lernen.kurse[kid]!).teile.find((t) => t.id === lid)?.titel ?? null : null);
  const titel = $derived(art === "kern" && lid === "methode" ? "Kernideen gemischt" : art === "fehler" ? "Fehlerheft" : art === "teil" ? (teilTitel ? `Klausurteil: ${teilTitel}` : "Abfrage") : art === "praxis" ? "Praxis: selbst rechnen, buchen, ausfüllen" : art === "marke" ? (markeInfo ? `Nur: ${markeInfo.name}` : "Abfrage") : art === "faellig" ? "Fällige Wiederholungen" : art === "neu" ? "Neue Fragen" : art === "schwach" ? "Schwachstellen" : art === "training" ? "Rechentraining" : art === "lektion" ? "Abfrage zur Lektion" : art === "kern" ? "Kernideen" : "Abfrage");
  const kopf = $derived(kid ? KURSE.find((k) => k.id === kid)! : null);

  function mische<T>(a: T[]) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
  function alle(k: Kurs): E[] { return k.kapitel.flatMap((c) => c.lektionen.flatMap((l) => l.fragen.map((f) => ({ kurs: k, lektion: l, frage: f, schluessel: lernen.key(k.id, l.id, f.id), seed: 1 })))); }

  function bauen() {
    const kurse = (kid ? [lernen.kurse[kid]!] : KURSE.map((k) => lernen.kurse[k.id]!)).filter((k) => !!k).sort((a, b) => lernen.klausur(a).localeCompare(lernen.klausur(b)));
    const neu = (k: Kurs) => alle(k).filter((e) => !lernen.stand[e.schluessel] && lernen.gelesen(k.id, e.lektion.id));
    let l: E[] = [];
    if (art === "lektion" && kid && lid) {
      const x = lernen.finde(lernen.kurse[kid]!, lid);
      // von leicht nach schwer
      if (x) l = x.lektion.fragen.map((f) => ({ kurs: lernen.kurse[kid]!, lektion: x.lektion, frage: f, schluessel: lernen.key(kid, lid, f.id), seed: 1 })).sort((a, b) => stufeVon(a.frage) - stufeVon(b.frage));
    } else if (art === "praxis" && kid) {
      // Learning by Doing: nur Aufgaben zum Selbermachen. Mit Lektion: alle davon, leicht → schwer.
      // Für den ganzen Kurs: 20 je Runde – Unsicheres und Neues zuerst, Tabellen bevorzugt, innerhalb davon leicht → schwer.
      const pool = alle(lernen.kurse[kid]!).filter((e) => istPraxis(e.frage) && (!lid || e.lektion.id === lid));
      const rang = (e: E) => { const s = lernen.stand[e.schluessel]; return (!s ? 1 : s.box <= 1 || s.falsch > s.richtig ? 0 : 2 + s.box) * 2 + (e.frage.typ === "tabelle" ? 0 : 1); };
      l = lid ? pool.sort((a, b) => stufeVon(a.frage) - stufeVon(b.frage)) : mische(pool).sort((a, b) => rang(a) - rang(b)).slice(0, 20).sort((a, b) => stufeVon(a.frage) - stufeVon(b.frage));
    } else if (art === "training" && kid && lid && gen) {
      const x = lernen.finde(lernen.kurse[kid]!, lid), g = x?.lektion.generatoren?.find((y) => y.id === gen);
      if (x && g) l = Array.from({ length: 10 }, () => { const seed = Math.floor(Math.random() * 2 ** 31); const f = erzeuge(g, seed); return { kurs: lernen.kurse[kid]!, lektion: x.lektion, frage: { ...f, id: `${g.id}-${seed}` }, schluessel: `gen:${kid}/${lid}/${g.id}`, seed }; });
    } else if (art === "marke" && kid && lid) {
      // unsichere und neue Fragen zuerst, sichere zuletzt – 40 je Runde
      const rang = (e: E) => { const s = lernen.stand[e.schluessel]; return !s ? 1 : s.box <= 1 || s.falsch > s.richtig ? 0 : 2 + s.box; };
      // Fragen mit eigenem Gewicht (z. B. die Wissensfragen der Altklausur selbst) vor den kurzen Kontrollfragen dazu
      const schwer = (e: E) => (e.frage.gewicht && e.frage.gewicht > 1 ? 0 : 1);
      l = mische(alle(lernen.kurse[kid]!).filter((e) => e.frage.marke?.includes(lid as MarkeT))).sort((a, b) => schwer(a) - schwer(b) || rang(a) - rang(b)).slice(0, 40);
    } else if (art === "fehler") {
      // offene Einträge aus dem Fehlerheft: gestern (letzter Lerntag), die letzten 7 Tage, eine Lektion („l-…“) oder alle – die häufigsten Fehler zuerst.
      // Erzeugte Rechenaufgaben kommen mit neuen Zahlen wieder.
      const letzter = lernen.fehlerVomLetztenTag, woche = new Date(Date.now() - 7 * 864e5).toISOString();
      const passt = (f: (typeof lernen.fehlerOffen)[number]) => (lid === "gestern" ? !!letzter?.liste.some((x) => x.schluessel === f.schluessel) : lid === "woche" ? f.zuletzt >= woche : lid?.startsWith("l-") ? f.schluessel.replace(/^gen:/, "").split("/")[1] === lid.slice(2) : true);
      l = lernen.fehlerOffen.filter((f) => (!kid || f.schluessel.replace(/^gen:/, "").startsWith(kid + "/")) && passt(f)).sort((a, b) => b.anzahl - a.anzahl || b.zuletzt.localeCompare(a.zuletzt)).slice(0, 40)
        .map((f) => { const seed = f.schluessel.startsWith("gen:") ? Math.floor(Math.random() * 2 ** 31) : 1, x = lernen.frageZu(f.schluessel, seed); return x ? { kurs: x.kurs, lektion: x.lektion, frage: x.frage, schluessel: f.schluessel, seed } : null; })
        .filter((e): e is E => !!e);
    } else if (art === "teil" && kid && lid) {
      // ein Klausurteil: Unsicheres und Neues zuerst, 20 je Runde, darin leicht → schwer
      const k = lernen.kurse[kid]!, rang = (e: E) => { const s = lernen.stand[e.schluessel]; return !s ? 1 : s.box <= 1 || s.falsch > s.richtig ? 0 : 2 + s.box; };
      const pool = [...new Map(gewichte(k).filter((g) => g.teil === lid).sort((a, b) => b.w - a.w).map((g) => [g.schluessel, { kurs: k, lektion: g.l, frage: g.f, schluessel: g.schluessel, seed: 1 } as E])).values()];
      l = mische(pool).sort((a, b) => rang(a) - rang(b)).slice(0, 20).sort((a, b) => stufeVon(a.frage) - stufeVon(b.frage));
    } else if (art === "kern" && methode) {
      // gemischt: je Kernidee höchstens drei, Unsicheres zuerst, alle Stufen durcheinander; nie zweimal dieselbe Kernidee hintereinander
      const rang = (e: E) => { const s = lernen.stand[e.schluessel]; return !s ? 1 : s.box <= 1 || s.falsch > s.richtig ? 0 : 2 + s.box; };
      const pool = mische(kurse.flatMap((k) => alle(k).filter((e) => e.lektion.art === "kern" && kernVon(e.kurs).length >= 4))).sort((a, b) => rang(a) - rang(b));
      const je = new Map<string, number>(), wahl = pool.filter((e) => { const n = je.get(e.lektion.id) ?? 0; if (n >= 3) return false; je.set(e.lektion.id, n + 1); return true; }).slice(0, kid ? 20 : 30);
      l = streuen(mische(wahl));
    } else if (art === "kern") {
      // Kernideen (80/20): alle Fragen der Kernideen eines Fachs oder aller Fächer. Unsicheres und Neues aus gelesenen Ideen zuerst,
      // dann Neues aus noch ungelesenen, Sicheres zuletzt – 30 je Runde (alle Fächer: 40), darin von leicht nach schwer, gemischt.
      const pool = kurse.flatMap((k) => alle(k).filter((e) => e.lektion.art === "kern"));
      const rang = (e: E) => { const s = lernen.stand[e.schluessel]; return !s ? (lernen.gelesen(e.kurs.id, e.lektion.id) ? 1 : 2) : s.box <= 1 || s.falsch > s.richtig ? 0 : 3 + s.box; };
      l = mische(pool).sort((a, b) => rang(a) - rang(b)).slice(0, kid ? 30 : 40).sort((a, b) => stufeVon(a.frage) - stufeVon(b.frage));
    } else if (art === "schwach") {
      l = mische(kurse.flatMap((k) => alle(k).filter((e) => { const s = lernen.stand[e.schluessel]; return s && (s.box <= 1 || s.falsch > s.richtig); }))).slice(0, 30);
    } else if (art === "neu") {
      l = kurse.flatMap((k) => neu(k).slice(0, 10)).slice(0, 25);
    } else {
      // fällig zuerst (wackelige vorn), dann neue aus gelesenen Lektionen
      const f = kurse.flatMap((k) => lernen.faellig(k).map((e) => ({ ...e, seed: 1 }))).sort((a, b) => (lernen.stand[a.schluessel]?.box ?? 0) - (lernen.stand[b.schluessel]?.box ?? 0));
      l = [...mische(f).sort((a, b) => (lernen.stand[a.schluessel]?.box ?? 0) - (lernen.stand[b.schluessel]?.box ?? 0)), ...(art === "kurs" ? kurse.flatMap((k) => neu(k).slice(0, 15)) : [])].slice(0, 40);
    }
    liste = l; gebaut = true;
  }
  $effect(() => { if (!gebaut && bereit) bauen(); });

  // ---------- Methode erkennen
  const methode = $derived(art === "kern" && lid === "methode");
  const kernVon = (k: Kurs) => k.kapitel.flatMap((c) => c.lektionen.filter((l) => l.art === "kern"));
  /** Reihenfolge so ändern, dass nie zwei Aufgaben derselben Kernidee direkt aufeinander folgen (wenn es irgendwie geht) */
  function streuen(a: E[]): E[] {
    const rest = [...a], out: E[] = [];
    while (rest.length) {
      const vorher = out[out.length - 1]?.lektion.id;
      const i = rest.findIndex((e) => e.lektion.id !== vorher);
      out.push(rest.splice(i < 0 ? 0 : i, 1)[0]);
    }
    return out;
  }
  // je Aufgabe: die richtige Kernidee und drei andere aus demselben Fach, stabil gemischt
  let erkannt = $state<string | null>(null), erkanntRichtig = $state(0), erkanntGesamt = $state(0);
  const wahlen = $derived.by(() => {
    const e = liste[pos]; if (!methode || !e) return [];
    const andere = mische(kernVon(e.kurs).filter((l) => l.id !== e.lektion.id)).slice(0, 3);
    return mische([e.lektion, ...andere]);
  });
  const erkennenStufe = $derived(methode && !!liste[pos] && !liste[pos].wieder && !liste[pos].probe);
  $effect(() => { pos; erkannt = null; });
  function erkennen(l: Lektion) {
    if (erkannt) return;
    erkannt = l.id; erkanntGesamt++; if (l.id === liste[pos].lektion.id) erkanntRichtig++;
  }
  let loesen = $state(false);
  $effect(() => { pos; loesen = false; });

  // Lernzeit läuft mit, solange Fragen offen sind; auf der Auswertung nicht mehr
  let besuch = 0;
  $effect(() => {
    if (!gebaut || !liste.length) return;
    if (pos >= liste.length) { untrack(() => sitzung.verlassen(besuch)); return; }
    if (!besuch) { const t = titel, mitLektion = (art === "lektion" || art === "praxis" || art === "training") && lid && /^[a-z0-9-]{1,40}$/.test(lid) ? lid : null; besuch = untrack(() => sitzung.betreten(kursZiel(kid, "abfrage", t, router.pfad, mitLektion))); }
  });
  $effect(() => () => sitzung.verlassen(besuch));

  const jetzt = $derived(liste[pos] ?? null);
  async function fertig(anteil: number, a?: Antwort, hilfe = 0) {
    const e = liste[pos];
    if (!e.wieder) {
      gezaehlt++; if (anteil >= 1) richtig++; else falsche = [...falsche, e];
      // ins Fehlerheft gehört auch, was geantwortet wurde und ob Hilfe nötig war (bei erzeugten Aufgaben deren Zahlen)
      if (e.probe) sitzung.frage(anteil); else lernen.antwort(e.kurs, e.schluessel, anteil, { antwort: a, hilfe, seed: e.schluessel.startsWith("gen:") ? e.seed : undefined });
    }
    if (anteil < 1 && !e.wieder && art !== "training") { const l = [...liste]; l.splice(Math.min(l.length, pos + 4), 0, { ...e, wieder: true, seed: e.seed + 1 }); liste = l; }
    pos++;
    scrollTo({ top: 0 });
  }
  function neueRunde() { gebaut = false; pos = 0; richtig = 0; gezaehlt = 0; falsche = []; besuch = 0; erkanntRichtig = 0; erkanntGesamt = 0; }
  function falscheNochmal() {
    const l = [...new Map(falsche.map((e) => [e.schluessel + e.frage.id, e])).values()].map((e) => ({ ...e, wieder: false, probe: true, seed: e.seed + 7 }));
    liste = l; pos = 0; richtig = 0; gezaehlt = 0; falsche = []; besuch = 0; scrollTo({ top: 0 });
  }
  // nach einer Lektion die nächste – nach einer Kernidee nur die nächste Kernidee (danach geht es zurück zur Übersicht der Kernideen)
  const hier = $derived(art === "lektion" && kid && lid && lernen.kurse[kid] ? lernen.finde(lernen.kurse[kid]!, lid) : null);
  const istKern = $derived(art === "kern" || hier?.lektion.art === "kern");
  const danach = $derived(hier && (hier.lektion.art !== "kern" || hier.nach?.art === "kern") ? hier.nach : null);
  const zurueckZu = $derived(istKern ? "#/o/lernen/kernideen" + (kid ? "/" + kid : "") : kid ? "#/o/lernen/" + kid : "#/o/lernen");
  const minuten = () => Math.max(1, Math.round((Date.now() - start) / 60000));
</script>

<div class="ab" style="--f: {kopf?.farbe ?? '#8E7CFF'}">
  <div class="leiste">
    <button class="btn btn--quiet btn--icon" aria-label="Beenden" onclick={() => history.length > 1 ? history.back() : router.geh("/o/lernen")}><Icon name="x" size={18} /></button>
    <div class="fort"><i style="width:{liste.length ? (pos / liste.length) * 100 : 0}%"></i></div>
    <span class="num zahl">{Math.min(pos + 1, liste.length)}/{liste.length}</span>
  </div>

  {#if !gebaut}
    <div class="empty"><b>Fragen werden geladen …</b></div>
  {:else if !liste.length}
    <div class="empty">
      <Icon name="check" size={28} />
      {#if art === "fehler"}<b>Keine offenen Fehler</b><span>{lid === "gestern" ? "Vom letzten Lerntag ist nichts mehr offen." : "Hier ist gerade nichts offen. Was du falsch beantwortest, landet im Fehlerheft."}</span>
      {:else if art === "faellig"}<b>Nichts fällig</b><span>Alles, was du schon geübt hast, sitzt für heute. Lies eine neue Lektion oder übe neue Fragen.</span>
      {:else if art === "schwach"}<b>Keine Schwachstellen</b><span>Keine Frage ist gerade wackelig. Stark!</span>
      {:else if art === "kern"}<b>Noch keine Kernideen</b><span>Sobald die Kernideen eingespielt sind, kommen ihre Fragen hier dran – von leicht nach schwer.</span>
      {:else}<b>Noch keine Fragen offen</b><span>Lies zuerst eine Lektion – danach kommen ihre Fragen hier dran.</span>{/if}
      <a class="btn" href={art === "fehler" ? "#/o/lernen/fehler" + (kid ? "/" + kid : "") : zurueckZu}>{art === "fehler" ? "Zum Fehlerheft" : art === "kern" ? "Zu den Kernideen" : kid ? "Zum Kurs" : "Zur Übersicht"}</a>
    </div>
  {:else if jetzt && erkennenStufe && !loesen}
    <div class="kopf">
      <small>Methode erkennen · {STUFE[stufeVon(jetzt.frage)]}</small>
      <span class="muted">{jetzt.kurs.titel} · Welche Kernidee steckt dahinter?</span>
    </div>
    <div class="karte card erk">
      <div class="md frage">{@html md(jetzt.frage.frage)}</div>
      {#if jetzt.frage.material?.length}<div class="material">{#each jetzt.frage.material as b}<Baustein {b} farbe={jetzt.kurs.farbe} />{/each}</div>{/if}
      <p class="hinweis"><b>Noch nicht lösen.</b> Überleg zuerst: Welches Schema, welche Kernidee brauchst du hier? Woran erkennst du das?</p>
      <div class="opts">
        {#each wahlen as l (l.id)}
          {@const richtigeIdee = l.id === jetzt.lektion.id}
          <button class="opt" class:r={erkannt && richtigeIdee} class:f={erkannt === l.id && !richtigeIdee} disabled={!!erkannt} onclick={() => erkennen(l)}>{@html mdZeile(l.titel)}</button>
        {/each}
      </div>
      {#if erkannt}
        {@const lw = jetzt.lektion.kern?.lernweg}
        <div class="rueck" class:gut={erkannt === jetzt.lektion.id}>
          <b>{erkannt === jetzt.lektion.id ? "Richtig erkannt!" : "Nicht ganz."} Gefragt ist: {@html mdZeile(jetzt.lektion.titel)}</b>
          {#if lw?.erkennen?.length}<small>Daran erkennst du es:</small><ul>{#each lw.erkennen.slice(0, 3) as x}<li class="md">{@html mdZeile(x)}</li>{/each}</ul>{/if}
          <button class="btn btn--primary org-primary" onclick={() => (loesen = true)}>Jetzt die Aufgabe lösen <Icon name="right" size={15} /></button>
        </div>
      {/if}
    </div>
  {:else if jetzt}
    <div class="kopf">
      <small>{titel}{methode ? " · Methode erkennen" : ""}{jetzt.wieder ? " · nochmal" : ""} · {STUFE[stufeVon(jetzt.frage)]} <Marke marke={jetzt.frage.marke} legende={jetzt.kurs.marken} /></small>
      <a href={`#/o/lernen/${jetzt.kurs.id}/${jetzt.lektion.id}`}>{jetzt.kurs.titel} · {jetzt.lektion.titel}</a>
    </div>
    <div class="karte card">
      {#key pos}<FrageKarte frage={jetzt.frage} seed={pos + jetzt.seed} lektion={jetzt.lektion} kurs={jetzt.kurs.id} onfertig={fertig} />{/key}
    </div>
  {:else}
    {@const q = gezaehlt ? richtig / gezaehlt : 0}
    <div class="ende card">
      <span class="gross num">{Math.round(q * 100)} %</span>
      <b>{richtig} von {gezaehlt} richtig · {minuten()} Min.</b>
      {#if methode && erkanntGesamt}<b class="erk-erg">Methode erkannt: {erkanntRichtig} von {erkanntGesamt}</b><p class="muted">{erkanntRichtig / erkanntGesamt >= 0.8 ? "Sehr gut: Du erkennst schon meistens, welches Schema gefragt ist. Genau das brauchst du in der Klausur." : "Das Erkennen ist am Anfang schwer. Schau dir bei den Kernideen die Liste „Daran erkennst du es“ an und mach noch eine Runde."}</p>{/if}
      <p class="muted">{art === "fehler" ? (q >= 0.9 ? "Stark – diese Fehler sind behoben. Im Fehlerheft stehen sie jetzt unter „Behoben“." : "Was jetzt richtig war, gilt als behoben. Der Rest bleibt im Fehlerheft und kommt morgen wieder.") : q >= 0.9 ? "Sehr stark. Die Fragen kommen erst in ein paar Tagen wieder." : q >= 0.6 ? "Gut. Die falschen kommen morgen wieder, bis sie sitzen." : "Kein Problem – genau dafür ist die Abfrage da. Lies die markierten Lektionen nochmal kurz nach."}</p>
      {#if falsche.length}
        <div class="falsch">
          <small>Nochmal anschauen</small>
          {#each [...new Map(falsche.map((e) => [e.kurs.id + e.lektion.id, e])).values()] as e}<a href={`#/o/lernen/${e.kurs.id}/${e.lektion.id}`}><Icon name="note" size={14} />{e.kurs.titel}: {@html mdZeile(e.lektion.titel)}</a>{/each}
        </div>
      {/if}
      <div class="ende__a">
        {#if falsche.length && art !== "training"}<button class="btn btn--primary org-primary" onclick={falscheNochmal} title="Gleich nochmal probieren – ändert deinen Lernstand nicht"><Icon name="refresh" size={15} />{falsche.length === 1 ? "Die falsche nochmal" : `Die ${new Set(falsche.map((e) => e.schluessel + e.frage.id)).size} falschen nochmal`}</button>{/if}
        {#if art === "training"}<button class="btn btn--primary org-primary" onclick={neueRunde}>Noch 10 Aufgaben</button>
        {:else if art !== "lektion" && art !== "faellig" && art !== "fehler"}<button class="btn" onclick={neueRunde}>Noch eine Runde</button>{/if}
        {#if danach && kid}<a class="btn" class:btn--primary={!falsche.length} class:org-primary={!falsche.length} href={`#/o/lernen/${kid}/${danach.id}`}>{danach.art === "kern" ? "Nächste Kernidee" : "Nächste Lektion"}<Icon name="right" size={15} /></a>
        {:else if istKern && art === "lektion"}<a class="btn" class:btn--primary={!falsche.length} class:org-primary={!falsche.length} href={zurueckZu}><Icon name="key" size={15} />Alle Kernideen</a>{/if}
        {#if art === "fehler"}<a class="btn" href={"#/o/lernen/fehler" + (kid ? "/" + kid : "")}><Icon name="heft" size={15} />Zum Fehlerheft</a>{/if}
        <a class="btn btn--quiet" href={zurueckZu}>Fertig</a>
      </div>
    </div>
  {/if}
</div>

<style>
  .ab { max-width: 760px; margin: 0 auto; }
  .leiste { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
  .fort { flex: 1; height: 8px; border-radius: 4px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .fort i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #8E7CFF, var(--f)); transition: width .5s var(--ease); }
  .zahl { color: var(--steel); font-size: .86rem; }
  .kopf { display: grid; gap: 2px; margin-bottom: 10px; }
  .kopf small { color: var(--f); font-weight: 700; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
  .kopf a { color: var(--steel); text-decoration: none; font-size: .86rem; }
  .karte { padding: 20px; border-radius: 20px; }
  .kopf .muted { color: var(--steel); font-size: .86rem; }
  .erk { display: grid; gap: 12px; }
  .erk .frage { font-size: 1.02rem; line-height: 1.55; }
  .erk .material { display: grid; gap: 10px; font-size: .92em; }
  .erk .hinweis { margin: 0; font-size: .88rem; color: var(--text-2); }
  .opts { display: grid; gap: 8px; }
  .opt { text-align: left; padding: 11px 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--bg-2); color: var(--text); font: inherit; cursor: pointer; line-height: 1.4; }
  .opt:hover:not(:disabled) { border-color: var(--f); }
  .opt:disabled { cursor: default; }
  .opt.r { border-color: #4CC38A; background: color-mix(in srgb, #4CC38A 14%, var(--bg-2)); }
  .opt.f { border-color: #F27A6A; background: color-mix(in srgb, #F27A6A 14%, var(--bg-2)); }
  .rueck { display: grid; gap: 6px; padding: 12px 14px; border-radius: 14px; border: 1px solid color-mix(in srgb, #F0A93B 45%, var(--line)); }
  .rueck.gut { border-color: color-mix(in srgb, #4CC38A 50%, var(--line)); }
  .rueck small { color: var(--steel); font-size: .76rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
  .rueck ul { margin: 0; padding-left: 18px; display: grid; gap: 3px; font-size: .9rem; line-height: 1.5; }
  .rueck .btn { justify-self: start; margin-top: 4px; }
  .erk-erg { color: var(--text); }
  .ende { display: grid; justify-items: center; gap: 8px; padding: 28px 20px; border-radius: 22px; text-align: center; }
  .gross { font-size: 3rem; font-weight: 700; color: var(--f); line-height: 1; }
  .ende p { margin: 0; max-width: 460px; }
  .falsch { display: grid; gap: 6px; width: 100%; max-width: 520px; margin-top: 10px; text-align: left; }
  .falsch small { color: var(--steel); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .05em; }
  .falsch a { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 12px; background: var(--bg-2); text-decoration: none; color: var(--text); font-size: .9rem; }
  .ende__a { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 10px; }
  @media (max-width: 560px) { .karte { padding: 16px; } }
</style>
