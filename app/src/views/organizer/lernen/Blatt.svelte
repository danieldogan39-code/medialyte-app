<script lang="ts">
  // Vorabend-Blatt: alle Kernideen eines Fachs auf einer Seite – Klausur-Bauplan, je Idee der Kern, woran man sie erkennt,
  // Merksätze und Formeln. Zum Durchgehen am Abend vor der Klausur: abhaken, was sitzt; „verdeckt“ fragt erst aus dem Kopf ab.
  // Druckbar (Knöpfe und Navigation verschwinden beim Drucken).
  import Icon from "../../../components/Icon.svelte";
  import Baustein from "../../../components/lernen/Baustein.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { kernStand } from "../../../lib/lernen/zusatz";
  import { pkt } from "../../../lib/lernen/klausur";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { fachwoerter } from "../../../lib/lernen/fachwort";
  import { lies, merk } from "../../../lib/speicher";
  import { daten } from "../../../lib/daten.svelte";
  import { KURSE, type KursId, type Lektion } from "../../../lib/lernen/typen";
  import { countdown, dm, tageBis, wt } from "../../../lib/organizer/zeit";

  let { kurs: kid }: { kurs: KursId } = $props();
  $effect(() => { lernen.zusatzLaden(); });
  const kopf = KURSE.find((k) => k.id === kid)!;
  const kurs = $derived(lernen.kurse[kid] ?? null);
  const st = $derived(kurs?.kern ? kernStand(kurs, lernen.stand) : null);

  // abgehakt: je Fach auf diesem Gerät
  const SCHL = `lern:blatt:${kid}`;
  let durch = $state<string[]>(lies<string[]>(SCHL, []));
  const haken = (id: string) => { durch = merk(SCHL, durch.includes(id) ? durch.filter((x) => x !== id) : [...durch, id]); };
  const zuruecksetzen = () => { durch = merk(SCHL, []); offen = []; };

  // verdeckt: erst selbst erinnern, dann aufdecken
  let verdeckt = $state(lies<boolean>("lern:blatt-verdeckt", false)), offen = $state<string[]>([]);
  const umschalten = () => { verdeckt = merk("lern:blatt-verdeckt", !verdeckt); offen = []; };
  const sichtbar = (id: string) => !verdeckt || offen.includes(id);

  // fertig gesetztes PDF (A4, zum Ausdrucken) aus dem eigenen Speicher; fehlt es, hilft „Drucken“ → „Als PDF sichern“
  const PDF_NAMEN: Record<KursId, string> = { im: "International-Management", bwl: "Allgemeine-BWL", rewe: "Externes-Rechnungswesen", mathe: "Wirtschaftsmathematik" };
  let pdfLaedt = $state(false);
  async function pdf() {
    pdfLaedt = true;
    try { if (!(await lernen.pdfOeffnen(`vorabend-${kid}`, `Vorabend-Blatt-${PDF_NAMEN[kid]}.pdf`))) daten.melden("Das PDF ist noch nicht da. Tipp: „Drucken“ und dann „Als PDF sichern“ wählen.", undefined, true); }
    finally { pdfLaedt = false; }
  }
  const formeln = (l: Lektion) => l.inhalt.filter((b) => b.t === "formel");
  const tage = $derived(tageBis(lernen.klausur(kopf)));
</script>

<div class="bl" style="--f: {kopf.farbe}" use:fachwoerter={kurs?.glossar} data-fw="block">
  <a class="zurueck nodruck" href={"#/o/lernen/kernideen/" + kid}><Icon name="left" size={15} />Kernideen {kopf.titel}</a>

  {#if !kurs}
    <div class="empty"><b>Lädt …</b></div>
  {:else if !st || !kurs.kern || !st.ideen.length}
    <div class="empty"><b>Für {kopf.titel} sind noch keine Kernideen da</b><a class="btn" href="#/o/lernen/kernideen">Zu allen Kernideen</a></div>
  {:else}
    <header class="kopf card">
      <div class="kt">
        <small>Vorabend-Blatt · Klausur {countdown(tage)} · {wt(lernen.klausur(kopf))}, {dm(lernen.klausur(kopf))}</small>
        <h1>{kopf.titel}: alles auf einen Blick</h1>
        <p class="muted">Geh jede Kernidee einmal durch. Sag dir laut, worum es geht und woran du die Aufgabe erkennst. Dann hake sie ab. <b>{durch.filter((x) => st.ideen.some((s) => s.l.id === x)).length} von {st.ideen.length}</b> durchgegangen.</p>
        <p class="muted klein">Tipp: Schalte „Verdeckt“ ein. Dann siehst du nur die Überschrift und erinnerst dich zuerst selbst. Erst danach deckst du auf. So merkst du dir viel mehr als beim reinen Lesen.</p>
      </div>
      <div class="knoepfe nodruck">
        <button class="btn" class:an={verdeckt} aria-pressed={verdeckt} onclick={umschalten}><Icon name="eye" size={15} />{verdeckt ? "Verdeckt: an" : "Verdeckt: aus"}</button>
        <button class="btn btn--primary org-primary" disabled={pdfLaedt} onclick={pdf}><Icon name="download" size={15} />{pdfLaedt ? "Öffnet …" : "Als PDF"}</button>
        <button class="btn" onclick={() => print()}><Icon name="liste" size={15} />Drucken</button>
        {#if durch.length}<button class="btn btn--quiet" onclick={zuruecksetzen}><Icon name="refresh" size={15} />Häkchen löschen</button>{/if}
      </div>
    </header>

    {#if st.karte.length}
      <section class="plan card">
        <h2><Icon name="target" size={16} />So ist die Klausur gebaut</h2>
        <ul>
          {#each st.karte as x, i (i)}
            <li>
              <span class="p num">{pkt(x.e.punkte)} P.</span>
              <span class="t"><b>{@html mdZeile(x.e.titel)}</b>{#if x.ideen.length}<small>Kernidee {x.ideen.map((s) => s.nr).join(", ")}</small>{/if}{#if x.e.muster}<small class="md">{@html mdZeile(x.e.muster)}</small>{/if}</span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <ol class="ideen">
      {#each st.ideen as s (s.l.id)}
        {@const l = s.l}
        {@const lw = l.kern?.lernweg}
        {@const fo = formeln(l)}
        {@const ok = durch.includes(l.id)}
        <li class="idee card" class:ok>
          <div class="i-kopf">
            <span class="nr num">{#if ok}<Icon name="check" size={15} />{:else}{s.nr}{/if}</span>
            <b class="ti">{@html mdZeile(l.titel)}</b>
            {#if l.kern?.punkte}<span class="pk num">≈ {pkt(l.kern.punkte)} P.</span>{/if}
          </div>
          {#if sichtbar(l.id)}
            {#if l.kern?.kurz}<p class="kurz md">{@html mdZeile(l.kern.kurz)}</p>{/if}
            {#if lw?.erkennen?.length}
              <div class="teil"><small>Daran erkennst du die Aufgabe</small><ul>{#each lw.erkennen as x}<li class="md">{@html mdZeile(x)}</li>{/each}</ul></div>
            {/if}
            {#if lw?.merken?.length}
              <div class="teil merk"><small>Merken</small><ul>{#each lw.merken as x}<li class="md">{@html mdZeile(x)}</li>{/each}</ul></div>
            {/if}
            {#if fo.length}
              <div class="teil fo"><small>Formeln</small>{#each fo as b}<Baustein {b} farbe={kopf.farbe} />{/each}</div>
            {/if}
          {:else}
            <button class="btn aufdecken nodruck" onclick={() => (offen = [...offen, l.id])}><Icon name="eye" size={15} />Erst selbst erinnern, dann aufdecken</button>
          {/if}
          <div class="i-fuss nodruck">
            <a class="btn btn--s btn--quiet" href={`#/o/lernen/${kid}/${l.id}`}>Ganze Kernidee</a>
            <a class="btn btn--s btn--quiet" href={`#/o/lernen/abfrage/lektion/${kid}/${l.id}`}>Abfragen</a>
            <button class="btn btn--s" class:btn--primary={!ok} class:org-primary={!ok} onclick={() => haken(l.id)}><Icon name="check" size={14} />{ok ? "Durchgegangen" : "Abhaken"}</button>
          </div>
        </li>
      {/each}
    </ol>

    <section class="danach card nodruck">
      <b>Danach</b>
      <p class="muted">Wenn alles abgehakt ist: eine Probeklausur unter echter Zeit schreiben oder nur die Fehler aus dem Fehlerheft wiederholen. Und dann früh schlafen. Schlaf hilft dem Kopf, das Gelernte festzuhalten.</p>
      <div class="knoepfe">
        <a class="btn" href={"#/o/lernen/pruefung/" + kid}><Icon name="clock" size={15} />Probeklausur</a>
        <a class="btn" href={"#/o/lernen/fehler/" + kid}><Icon name="heft" size={15} />Fehlerheft</a>
      </div>
    </section>
  {/if}
</div>

<style>
  .bl { max-width: 900px; margin: 0 auto; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; gap: 14px; flex-wrap: wrap; align-items: flex-start; padding: 18px; border-radius: 22px; border-color: color-mix(in srgb, var(--f) 35%, var(--line)); background: linear-gradient(140deg, color-mix(in srgb, var(--f) 13%, var(--panel)), var(--panel) 65%); }
  .kt { display: grid; gap: 6px; flex: 1 1 320px; min-width: 0; }
  .kt small { color: color-mix(in srgb, var(--f) 75%, var(--text-2)); font-weight: 700; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
  h1 { margin: 0; font-size: 1.45rem; line-height: 1.2; }
  .muted { margin: 0; font-size: .9rem; line-height: 1.5; }
  .muted b { color: var(--text); }
  .klein { font-size: .84rem; }
  .knoepfe { display: flex; gap: 8px; flex-wrap: wrap; }
  .btn.an { border-color: var(--f); color: var(--text); background: color-mix(in srgb, var(--f) 16%, transparent); }

  .plan { margin-top: 12px; padding: 14px 16px; border-radius: 18px; }
  .plan h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 1rem; }
  .plan ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .plan li { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 10px; padding: 6px 0; border-top: 1px solid var(--line); }
  .plan li:first-child { border-top: 0; }
  .plan .p { font-weight: 700; color: var(--f); }
  .plan .t { display: grid; gap: 2px; }
  .plan .t small { color: var(--text-2); font-size: .8rem; line-height: 1.45; }

  .ideen { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 10px; }
  .idee { padding: 14px 16px; border-radius: 18px; display: grid; gap: 10px; break-inside: avoid; }
  .idee.ok { border-color: color-mix(in srgb, #4CC38A 45%, var(--line)); }
  .i-kopf { display: flex; align-items: center; gap: 10px; }
  .nr { width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--text); font-weight: 700; font-size: .86rem; }
  .ok .nr { background: #4CC38A; color: #08140E; }
  .ti { flex: 1; font-size: 1rem; line-height: 1.35; color: var(--text); }
  .pk { color: var(--text-2); font-size: .82rem; white-space: nowrap; }
  .kurz { margin: 0; font-weight: 600; line-height: 1.5; }
  .teil { display: grid; gap: 4px; }
  .teil small { color: var(--steel); font-size: .74rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
  .teil ul { margin: 0; padding-left: 18px; display: grid; gap: 3px; font-size: .9rem; line-height: 1.5; }
  .merk ul { color: var(--text); }
  .fo { gap: 8px; }
  .aufdecken { justify-self: start; }
  .i-fuss { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  .danach { margin-top: 12px; padding: 14px 16px; border-radius: 18px; display: grid; gap: 8px; }
  .empty { display: grid; gap: 10px; justify-items: center; padding: 40px 0; color: var(--text-2); }

  /* Drucken: nur das Blatt, hell, ohne App-Rahmen (Seitenleiste, Leisten, Hintergrund) */
  @media print {
    :global(body) { background: #fff !important; }
    :global(body *) { visibility: hidden; }
    .bl, .bl :global(*) { visibility: visible; color: #111 !important; background: transparent !important; box-shadow: none !important; }
    .bl .card { border: 1px solid #bbb !important; }
    .bl .idee { break-inside: avoid; }
    .bl { position: absolute; left: 0; top: 0; width: 100%; color: #000; }
    .bl :global(.md), .bl :global(li), .bl :global(small), .bl :global(b) { color: #000 !important; }
    .bl :global(.fw) { text-decoration: none !important; border: 0 !important; }
    .nodruck { display: none !important; }
    .bl { max-width: none; }
    .card { box-shadow: none; background: #fff; color: #000; border: 1px solid #bbb; }
    .kopf { background: #fff; }
    .ti, .muted b, .merk ul, .kurz { color: #000; }
  }
</style>
