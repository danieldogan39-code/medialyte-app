<script lang="ts">
  // Lektion: Lernziel, Erklärung mit Grafiken und Beispielen, danach Abfrage und Rechentraining
  import Icon from "../../../components/Icon.svelte";
  import Baustein from "../../../components/lernen/Baustein.svelte";
  import Marke from "../../../components/lernen/Marke.svelte";
  import { MARKEN, wichtigIn } from "../../../lib/lernen/marken";
  import { istPraxis } from "../../../lib/lernen/pruefen";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { fachwoerter } from "../../../lib/lernen/fachwort";
  import { router } from "../../../lib/router.svelte";
  import { untrack } from "svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { lektionsZiel } from "../../../lib/organizer/lernvorschlag";
  import { KURSE, type KursId } from "../../../lib/lernen/typen";
  import { ertrag, pkt, teileVon } from "../../../lib/lernen/klausur";
  import { istMuendlich } from "../../../lib/lernen/muendlich";
  import { kernideen, vertiefung } from "../../../lib/lernen/zusatz";

  let { kurs: kid, id }: { kurs: KursId; id: string } = $props();
  const kopf = KURSE.find((k) => k.id === kid)!;
  // Mathe, BWL und Rechnungswesen zählen Folien, das IM-Skript Seiten
  const wort = kid === "im" ? "S." : "Folie";
  const kurs = $derived(lernen.kurse[kid] ?? null);
  const x = $derived(kurs ? lernen.finde(kurs, id) : null);
  const gelesen = $derived(lernen.gelesen(kid, id));
  const w = $derived(kurs && x ? lernen.lektionStand(kurs, x.lektion) : 0);

  // Lernzeit läuft mit, solange die Lektion offen ist
  let besuch = 0;
  $effect(() => { if (x && !besuch) { const l = x.lektion; besuch = untrack(() => sitzung.betreten(lektionsZiel(kid, l))); } });
  $effect(() => () => sitzung.verlassen(besuch));

  // Inhaltsverzeichnis der Lektion: Abschnitte mit eigener Überschrift, Beispiele, Rechner, Tabellen
  const rein = (t: string) => t.replace(/\$[^$]*\$/g, "").replace(/[*_`]/g, "").replace(/\s*\((Folien?|S\.|Aufgabensammlung)[^)]*\)/g, "").replace(/[:.]\s*$/, "").replace(/\s+/g, " ").trim();
  const inhaltsListe = $derived.by(() => {
    if (!x) return [];
    const out: { i: number; titel: string; art: string }[] = [];
    x.lektion.inhalt.forEach((b, i) => {
      let titel = "", art = "";
      if (b.t === "text") { const m = /^\*\*([^*]{3,70})\*\*/.exec(b.md.trim()); if (m) { titel = m[1]; art = "Abschnitt"; } }
      else if (b.t === "beispiel") { titel = b.titel; art = "Beispiel"; }
      else if (b.t === "regler") { titel = b.titel; art = "Zum Ausprobieren"; }
      else if (b.t === "tabelle" && b.titel) { titel = b.titel; art = "Tabelle"; }
      else if (b.t === "aufdecken") { titel = b.frage.length > 72 ? b.frage.slice(0, 72).replace(/\s+\S*$/, "") + " …" : b.frage; art = "Erst selbst überlegen"; }
      titel = rein(titel);
      if (titel && titel !== "Alltagsbild") out.push({ i, titel, art });
    });
    return out;
  });
  function springe(i: number) { document.getElementById("lb" + i)?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  // Lesefortschritt: wie weit die Erklärung schon durchgescrollt ist
  let artikel = $state<HTMLElement | null>(null), fort = $state(0);
  $effect(() => {
    if (!artikel) return;
    const el = artikel, f = () => { const r = el.getBoundingClientRect(), weg = r.height - innerHeight * 0.6; fort = weg <= 0 ? 1 : Math.max(0, Math.min(1, (innerHeight * 0.4 - r.top) / weg)); };
    f(); addEventListener("scroll", f, { passive: true }); addEventListener("resize", f);
    return () => { removeEventListener("scroll", f); removeEventListener("resize", f); };
  });
  const praxisZahl = $derived(x ? x.lektion.fragen.filter(istPraxis).length : 0);
  const mdlZahl = $derived(x ? x.lektion.fragen.filter(istMuendlich).length : 0);
  // wofür die Lektion in der Klausur zählt
  const wert = $derived.by(() => { if (!kurs || !x) return null; const e = ertrag(kurs, lernen.stand).get(id); const info = teileVon(kurs); return e && e.gesamt >= 0.05 ? { e, sicher: info.sicher, summe: info.summe } : null; });
  // Kernidee (80/20): Nummer unter den Kernideen, Nachbarn nur unter den Kernideen, Lektionen zum Vertiefen
  let erklaerung = $state<"einfach" | "fach">("einfach");
  const kern = $derived.by(() => {
    if (!kurs || !x || x.lektion.art !== "kern") return null;
    const alle = kernideen(kurs), i = alle.findIndex((l) => l.id === id);
    return i < 0 ? null : { nr: i + 1, gesamt: alle.length, vor: alle[i - 1] ?? null, nach: alle[i + 1] ?? null, tiefer: vertiefung(kurs, x.lektion) };
  });

  async function abfragen() { await lernen.alsGelesen(kid, id); router.geh(`/o/lernen/abfrage/lektion/${kid}/${id}`); }
</script>

<div class="lesebalken" style="--f: {kopf.farbe}" aria-hidden="true"><i style="transform: scaleX({fort})"></i></div>
<!-- Fachwörter (auch Alltagswörter wie „Einlage“) überall in der Lektion antippbar: sehr einfache Erklärung, Einordnung, Beispiel -->
<div class="lek" style="--f: {kopf.farbe}" use:fachwoerter={kurs?.glossar} data-fw="block">
  <nav class="brot"><a href="#/o/lernen">Lernen</a><Icon name="right" size={12} /><a href={"#/o/lernen/" + kid}>{kopf.titel}</a>{#if kern}<Icon name="right" size={12} /><a href={"#/o/lernen/kernideen/" + kid}>{x?.kapitel.titel}</a>{:else if x}<Icon name="right" size={12} /><span>{x.kapitel.titel}</span>{/if}</nav>

  {#if !kurs}
    <div class="empty"><b>Lädt …</b></div>
  {:else if !x}
    <div class="empty"><b>Lektion nicht gefunden</b><a class="btn" href={"#/o/lernen/" + kid}>Zum Kurs</a></div>
  {:else}
    {@const l = x.lektion}
    <header>
      <small>{kern ? `Kernidee ${kern.nr} von ${kern.gesamt}` : `Lektion ${x.nr} von ${x.gesamt}`} · {l.dauer_min} Min.{gelesen ? ` · ${Math.round(w * 100)} % sicher` : ""}</small>
      <h1>{l.titel}</h1>
      {#if kern && l.kern}
        <div class="kern">
          <span class="k-l"><Icon name="key" size={14} />Die Idee in einem Satz</span>
          <p class="k-kurz">{@html mdZeile(l.kern.kurz)}</p>
          <p class="k-auf"><b>Schließt auf</b>{@html mdZeile(l.kern.schliesst)}{#if l.kern.punkte} <em class="num">≈ {pkt(l.kern.punkte)} von 100 Klausurpunkten</em>{/if}</p>
        </div>
        {#if l.kern.lernweg}
          {@const lw = l.kern.lernweg}
          <section class="lw">
            <div class="lw-tabs" role="tablist">
              <button role="tab" aria-selected={erklaerung === "einfach"} class:on={erklaerung === "einfach"} onclick={() => (erklaerung = "einfach")}>Ganz einfach</button>
              <button role="tab" aria-selected={erklaerung === "fach"} class:on={erklaerung === "fach"} onclick={() => (erklaerung = "fach")}>In Klausursprache</button>
            </div>
            <div class="md lw-erkl">{@html md(erklaerung === "einfach" ? lw.einfach : lw.fach)}</div>
            <div class="lw-grid">
              <div><b><Icon name="search" size={13} />Woran du sie in der Klausur erkennst</b><ul>{#each lw.erkennen as t, i (i)}<li>{@html mdZeile(t)}</li>{/each}</ul></div>
              <div><b><Icon name="key" size={13} />So merkst du sie dir</b><ul>{#each lw.merken as t, i (i)}<li>{@html mdZeile(t)}</li>{/each}</ul></div>
            </div>
            <div class="lw-weg"><b><Icon name="check" size={13} />So eignest du sie dir an</b><ol>{#each lw.aneignen as t, i (i)}<li>{@html mdZeile(t.replace(/^\s*\d+[.)]\s+/, ""))}</li>{/each}</ol></div>
            <p class="lw-hilft"><b>Was sie dir bringt</b>{@html mdZeile(lw.hilft)}</p>
          </section>
        {/if}
      {/if}
      {#if wert}<p class="kp" title="Gewichtet nach den Punkten der Klausur – Einzelheiten unter „Stand je Klausurteil“ auf der Fachseite"><Icon name="target" size={13} />Zählt für: {wert.e.teile.map((t) => t.titel).join(" und ")} · {wert.sicher ? "etwa" : "geschätzt"} {pkt(wert.e.gesamt)} von {wert.summe} Klausurpunkten{wert.e.offen < wert.e.gesamt - 0.05 ? `, ${pkt(wert.e.offen)} davon noch offen` : ""}</p>{/if}
      <div class="ziel"><b>Danach kannst du</b><div class="md">{@html md(l.ziel)}</div></div>
      {#if kurs.marken && wichtigIn(l).length}
        {@const wm = wichtigIn(l)}
        {@const n = l.fragen.filter((f) => f.marke?.some((m) => wm.includes(m))).length}
        <a class="mks wichtig" href={`#/o/lernen/${kid}`} title="Was die Marken bedeuten, steht auf der Kursseite">
          <b>Besonders wichtig</b>
          <Marke marke={wm} legende={kurs.marken} />
          <small>{n === l.fragen.length ? "alle Fragen dieser Lektion" : `${n} von ${l.fragen.length} Fragen`}</small>
        </a>
      {/if}
      {#if l.marken && kurs.marken}
        <a class="mks" href={`#/o/lernen/${kid}`} title="Was die Markierungen bedeuten, steht auf der Kursseite">
          <b>Im Skript markiert</b>
          {#each MARKEN.filter((m) => l.marken![m]?.length && kurs.marken![m]) as m (m)}<Marke marke={[m]} legende={kurs.marken} folien={l.marken[m]} {wort} />{/each}
        </a>
      {/if}
      <div class="oben-a">
        <button class="btn btn--primary org-primary" onclick={abfragen} title="Erst probieren, dann nur nachlesen, was nicht sitzt"><Icon name="check" size={15} />{gelesen ? "Abfragen" : "Direkt abfragen"} ({l.fragen.length})</button>
        {#if praxisZahl}<a class="btn" href={`#/o/lernen/abfrage/praxis/${kid}/${id}`}><Icon name="stift" size={15} />Praxis ({praxisZahl})</a>{/if}
        {#if mdlZahl}<a class="btn" href={`#/o/lernen/muendlich/${kid}/${id}`} title="Frage lesen, laut erklären, mit der Musterlösung abgleichen"><Icon name="mikro" size={15} />Mündlich ({mdlZahl})</a>{/if}
        {#if l.generatoren?.length}<a class="btn" href="#uebungen" onclick={(e) => { e.preventDefault(); document.getElementById("uebungen")?.scrollIntoView({ behavior: "smooth" }); }}><Icon name="refresh" size={15} />Rechentraining ({l.generatoren.length})</a>{/if}
      </div>
      {#if inhaltsListe.length >= 3}
        <details class="toc">
          <summary><Icon name="liste" size={15} />In dieser Lektion<span class="num">{inhaltsListe.length}</span><Icon name="down" size={14} /></summary>
          <ol>{#each inhaltsListe as e (e.i)}<li><button onclick={() => springe(e.i)}><small>{e.art}</small>{e.titel}</button></li>{/each}</ol>
        </details>
      {/if}
    </header>

    <article class="inhalt" bind:this={artikel}>
      {#each l.inhalt as b, i (i)}
        {@const v = l.inhalt[i - 1]}
        {#if !(b.t === "grafik" && v?.t === "beispiel" && v.aufgabe)}
          {@const n = l.inhalt[i + 1]}
          <span class="anker" id={"lb" + i}></span>
          {#if b.marke && kurs.marken}<div class="mkz"><Marke marke={b.marke} legende={kurs.marken} folien={b.folien} {wort} /></div>{/if}
          <Baustein {b} farbe={kopf.farbe} loesung={b.t === "beispiel" && b.aufgabe && n?.t === "grafik" ? n : undefined} />
        {/if}
      {/each}
      {#if l.quelle}<p class="quelle">Grundlage: {@html mdZeile(l.quelle)}{#if kurs.skripte?.length}
        {@const s = lernen.folie(l.quelle)}
        · <button class="skript" onclick={() => lernen.skriptOeffnen(kurs.skripte![0].datei, s)}><Icon name="external" size={13} />{s ? `Im Skript ansehen (Folie ${s})` : "Skript öffnen"}</button>{/if}</p>{/if}
    </article>

    <section class="ende card" id="uebungen">
      <div><b>Jetzt prüfen, ob es sitzt</b><span class="muted">{l.fragen.length} Fragen zu dieser Lektion. Falsche kommen in der Abfrage gleich nochmal und danach öfter, bis sie sitzen.</span></div>
      <div class="ende__a">
        <button class="btn btn--primary org-primary" onclick={abfragen}><Icon name="check" size={15} />{gelesen ? "Nochmal abfragen" : "Gelesen – jetzt abfragen"}</button>
        {#if l.fragen.some(istPraxis)}{@const praxis = l.fragen.filter(istPraxis).length}<a class="btn" href={`#/o/lernen/abfrage/praxis/${kid}/${id}`} title="Nur Aufgaben zum Selbermachen: rechnen, buchen, Tabellen ausfüllen"><Icon name="stift" size={15} />Praxis ({praxis})</a>{/if}
        {#if mdlZahl}<a class="btn" href={`#/o/lernen/muendlich/${kid}/${id}`} title="Frage lesen, laut erklären, mit der Musterlösung abgleichen"><Icon name="mikro" size={15} />Mündlich ({mdlZahl})</a>{/if}
        {#each l.generatoren ?? [] as g (g.id)}<a class="btn" href={`#/o/lernen/abfrage/training/${kid}/${id}/${g.id}`}><Icon name="refresh" size={15} />{g.titel}</a>{/each}
      </div>
    </section>

    {#if kern?.tiefer.length}
      <section class="tiefer">
        <b>Ausführlich im Kurs</b><small>Dieselben Skriptseiten, mit allen Einzelheiten – für Schritt 2, wenn die Kernideen sitzen.</small>
        <ul>{#each kern.tiefer as t (t.id)}<li><a href={`#/o/lernen/${kid}/${t.id}`}><Icon name="buch" size={14} /><span>{@html mdZeile(t.titel)}</span><small>{t.dauer_min} Min.</small></a></li>{/each}</ul>
      </section>
    {/if}

    {#if kern}
      <nav class="nachbar">
        {#if kern.vor}<a href={`#/o/lernen/${kid}/${kern.vor.id}`}><Icon name="left" size={15} /><span><small>Kernidee {kern.nr - 1}</small>{kern.vor.titel}</span></a>{:else}<span></span>{/if}
        {#if kern.nach}<a class="r" href={`#/o/lernen/${kid}/${kern.nach.id}`}><span><small>Kernidee {kern.nr + 1}</small>{kern.nach.titel}</span><Icon name="right" size={15} /></a>
        {:else}<a class="r" href={`#/o/lernen/kernideen/${kid}`}><span><small>Alle Kernideen</small>Klausurkarte und Stand</span><Icon name="right" size={15} /></a>{/if}
      </nav>
    {:else}
    <nav class="nachbar">
      {#if x.vor}<a href={`#/o/lernen/${kid}/${x.vor.id}`}><Icon name="left" size={15} /><span><small>Vorherige</small>{x.vor.titel}</span></a>{:else}<span></span>{/if}
      {#if x.nach}<a class="r" href={`#/o/lernen/${kid}/${x.nach.id}`}><span><small>Nächste</small>{x.nach.titel}</span><Icon name="right" size={15} /></a>{/if}
    </nav>
    {/if}
  {/if}
</div>

<style>
  .kp { display: flex; align-items: flex-start; gap: 6px; margin: -2px 0 0; color: var(--steel); font-size: .84rem; line-height: 1.4; }
  .kern { --k: #FF86B5; display: grid; gap: 6px; padding: 12px 14px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--k) 40%, transparent); background: linear-gradient(135deg, color-mix(in srgb, var(--k) 10%, var(--panel)), var(--panel) 75%); }
  .k-l { display: inline-flex; align-items: center; gap: 6px; color: var(--k); font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
  .k-kurz { margin: 0; color: var(--text); font-size: 1.04rem; font-weight: 500; line-height: 1.5; }
  .k-auf { margin: 0; color: var(--text-2); font-size: .88rem; line-height: 1.5; }
  .k-auf b { margin-right: 6px; color: var(--k); font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
  .k-auf em { font-style: normal; color: var(--steel); white-space: nowrap; }
  .tiefer { display: grid; gap: 4px; margin-top: 18px; padding: 14px 16px; border-radius: 16px; border: 1px dashed var(--line-2); }
  .tiefer > b { color: var(--text); font-size: .95rem; }
  .tiefer > small { color: var(--steel); font-size: .82rem; }
  .tiefer ul { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 4px; }
  .tiefer a { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 6px 10px; border-radius: 12px; background: var(--bg-2); color: var(--text-2); text-decoration: none; }
  .tiefer a :global(svg) { flex: none; color: var(--f); }
  .tiefer a span { flex: 1; min-width: 0; }
  .tiefer a small { flex: none; color: var(--steel); font-size: .76rem; }
  .kp :global(svg) { flex: none; margin-top: 2px; color: var(--f); }
  .lek { max-width: 820px; margin: 0 auto; }
  .brot { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: .84rem; color: var(--steel); margin-bottom: 14px; }
  .brot a { color: var(--steel); text-decoration: none; }
  @media (hover: hover) and (pointer: fine) { .brot a:hover { color: var(--text); } }
  header { display: grid; gap: 8px; margin-bottom: 22px; }
  header small { color: var(--f); font-weight: 700; font-size: .76rem; text-transform: uppercase; letter-spacing: .05em; }
  h1 { margin: 0; font-size: clamp(1.5rem, 3vw, 2rem); line-height: 1.2; }
  .ziel { display: grid; gap: 4px; padding: 12px 14px; border-radius: 14px; background: color-mix(in srgb, var(--f) 8%, var(--panel)); border: 1px solid color-mix(in srgb, var(--f) 30%, transparent); }
  .mks { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; margin-top: 10px; padding: 9px 14px; border-radius: 14px; background: rgba(203, 215, 235, .04); border: 1px solid var(--line); }
  .mks b { font-size: .74rem; text-transform: uppercase; letter-spacing: .06em; color: var(--steel); }
  .mks.wichtig { border-color: color-mix(in srgb, #FF7A6B 40%, var(--line)); background: color-mix(in srgb, #FF7A6B 6%, transparent); text-decoration: none; }
  .mks.wichtig b { color: #FF9A8D; }
  .mks.wichtig small { color: var(--steel); font-size: .78rem; }
  /* Markierung sitzt rechts über dem Baustein – wie der Stern oben rechts auf der Folie */
  .mkz { display: flex; justify-content: flex-end; margin: 14px 0 -8px; }
  .ziel b { font-size: .74rem; text-transform: uppercase; letter-spacing: .06em; color: var(--f); }
  .ziel .md { color: var(--text-2); line-height: 1.55; }
  .ziel .md :global(ul) { margin: 0; padding-left: 1.2em; }
  .ziel .md :global(p) { margin: 0; }
  .inhalt { display: grid; gap: 18px; }
  .anker { display: block; height: 0; margin-bottom: -18px; scroll-margin-top: calc(70px + env(safe-area-inset-top)); }
  .lesebalken { position: fixed; z-index: 40; left: 0; right: 0; top: 0; height: 3px; pointer-events: none; }
  .lesebalken i { display: block; height: 100%; background: var(--f); transform-origin: left; transition: transform .15s linear; }
  @media (min-width: 901px) { .lesebalken { left: 248px; } }
  @media (max-width: 900px) { .lesebalken { top: calc(50px + env(safe-area-inset-top)); } }
  .oben-a { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
  @media (max-width: 560px) { .oben-a > :global(*) { flex: 1 1 auto; justify-content: center; } }
  .toc { border-radius: 14px; border: 1px solid var(--line); background: rgba(203, 215, 235, .03); padding: 0 12px; }
  .toc summary { display: flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; list-style: none; color: var(--text); font-weight: 500; }
  .toc summary::-webkit-details-marker { display: none; }
  .toc summary .num { color: var(--steel); font-weight: 400; font-size: .84rem; }
  .toc summary > :global(svg:last-child) { margin-left: auto; color: var(--steel); transition: transform .25s ease; }
  .toc[open] summary > :global(svg:last-child) { transform: rotate(180deg); }
  .toc ol { list-style: none; margin: 0; padding: 0 0 8px; display: grid; }
  .toc li + li { border-top: 1px solid var(--line); }
  .toc button { width: 100%; display: grid; gap: 1px; padding: 9px 2px; border: 0; background: none; color: var(--text-2); font: inherit; font-size: .92rem; text-align: left; cursor: pointer; }
  .toc button small { color: var(--steel); font-size: .7rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  @media (hover: hover) and (pointer: fine) { .toc button:hover { color: var(--text); } }
  .quelle { font-size: .8rem; color: var(--steel); margin: 0; }
  .skript { display: inline-flex; align-items: center; gap: 5px; padding: 0; border: 0; background: none; color: var(--f); font: inherit; cursor: pointer; text-decoration: underline; }
  .ende { display: grid; gap: 12px; margin-top: 30px; padding: 18px; border-radius: 18px; border-color: color-mix(in srgb, var(--f) 40%, transparent); background: color-mix(in srgb, var(--f) 7%, var(--panel)); }
  .ende > div:first-child { display: grid; gap: 3px; }
  .ende .muted { font-size: .9rem; }
  .ende__a { display: flex; flex-wrap: wrap; gap: 8px; }
  .nachbar { display: flex; justify-content: space-between; gap: 12px; margin: 18px 0 30px; }
  .nachbar a { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); text-decoration: none; color: var(--text); max-width: 48%; }
  .nachbar a span { display: grid; min-width: 0; }
  .nachbar small { color: var(--steel); font-size: .74rem; }
  .nachbar .r { text-align: right; margin-left: auto; }
  @media (max-width: 560px) { .nachbar { flex-direction: column; } .nachbar a { max-width: none; } .nachbar .r { justify-content: space-between; } }
  .lw { --k: #FF86B5; display: grid; gap: 10px; margin-top: 10px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); }
  .lw-tabs { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; background: color-mix(in srgb, var(--k) 8%, transparent); justify-self: start; }
  .lw-tabs button { border: 0; background: none; color: inherit; font: inherit; font-size: 13px; padding: 5px 12px; border-radius: 999px; cursor: pointer; opacity: .75; }
  .lw-tabs button.on { background: color-mix(in srgb, var(--k) 28%, var(--panel)); opacity: 1; font-weight: 600; }
  .lw-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
  .lw b { display: flex; align-items: center; gap: 6px; font-size: 13px; color: color-mix(in srgb, var(--k) 70%, var(--text, #fff)); }
  .lw ul, .lw ol { margin: 6px 0 0; padding-left: 20px; display: grid; gap: 4px; font-size: 14px; }
  .lw-hilft { margin: 0; font-size: 14px; } .lw-hilft b { display: inline-flex; margin-right: 6px; }
</style>
