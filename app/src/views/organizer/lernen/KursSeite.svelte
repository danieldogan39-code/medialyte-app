<script lang="ts">
  // Kurs: Klausuraufbau, Stand je Klausurteil, Lernpfad (Kapitel → Lektionen mit Stand und Plantermin), Abfragen, Prüfungsläufe
  import Icon from "../../../components/Icon.svelte";
  import Ring from "../../../components/organizer/Ring.svelte";
  import Marke from "../../../components/lernen/Marke.svelte";
  import { MARKEN, WICHTIG, markenZahlen, wichtigIn } from "../../../lib/lernen/marken";
  import { istPraxis } from "../../../lib/lernen/pruefen";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { md } from "../../../lib/lernen/md";
  import { KURSE, type KursId } from "../../../lib/lernen/typen";
  import { countdown, tageBis, tagKurz, tagLang, uhr } from "../../../lib/organizer/zeit";
  import { note } from "./note";
  import LernSuche from "../../../components/lernen/LernSuche.svelte";
  import { vokabelnVon } from "../../../lib/lernen/vokabeln";
  import KlausurTeile from "../../../components/lernen/KlausurTeile.svelte";
  import { istMuendlich } from "../../../lib/lernen/muendlich";
  import { formelZahl, merkeZahl } from "../../../lib/lernen/formeln";
  import { lies, merk } from "../../../lib/speicher";
  import { kernStand } from "../../../lib/lernen/zusatz";

  let { kurs: id }: { kurs: KursId } = $props();
  const kopf = KURSE.find((k) => k.id === id)!;
  const kurs = $derived(lernen.kurse[id] ?? null);
  const st = $derived(kurs ? lernen.kursStand(kurs) : null);
  const plan = $derived(lernen.plan(id));
  const laeufe = $derived(lernen.laeufe.filter((l) => l.kurs === id).slice(0, 6));
  const n = $derived(tageBis(lernen.klausur(kopf)));
  // Werkzeuge des Kurses: Fehlerheft (offene Fehler), mündliche Fragen, Formeln
  const fehler = $derived(lernen.fehlerOffen.filter((f) => f.schluessel.replace(/^gen:/, "").startsWith(id + "/")).length);
  const mdl = $derived(kurs ? kurs.kapitel.reduce((n, c) => n + c.lektionen.reduce((m, l) => m + l.fragen.filter(istMuendlich).length, 0), 0) : 0);
  const formeln = $derived(kurs ? { f: formelZahl(kurs), m: merkeZahl(kurs) } : null);
  const vokZahl = $derived(kurs ? vokabelnVon(kurs).length : 0);
  let format = $state(false);
  // „3 · Funktionen …“ → Nummer ins Kästchen, Rest als Titel; Kapitel ohne Nummer (z. B. die Übungsklausur) bekommen einen Stern
  const kapNr = (t: string) => /^(\d+)\s*[·.:–-]?\s+(.+)$/.exec(t);
  // Kapitel auf- und zuklappen: offen ist zunächst nur das Kapitel, in dem es weitergeht (die Wahl merkt sich das Gerät)
  const nx = $derived(kurs ? lernen.naechste(kurs) : null);
  let auf = $state<string[] | null>(lies<string[] | null>(`lern:kap:${id}`, null));
  const offen = $derived(auf ?? (kurs ? [(kurs.kapitel.find((c) => c.lektionen.some((l) => l.id === nx?.id)) ?? kurs.kapitel[0])?.id ?? ""] : []));
  const klapp = (cid: string) => (auf = merk(`lern:kap:${id}`, offen.includes(cid) ? offen.filter((x) => x !== cid) : [...offen, cid]));
  const alleAuf = $derived(!!kurs && kurs.kapitel.every((c) => offen.includes(c.id)));
  const alle = () => (auf = merk(`lern:kap:${id}`, alleAuf ? [] : kurs!.kapitel.map((c) => c.id)));
  const mz = $derived(kurs ? markenZahlen(kurs) : null);
  const praxis = $derived(kurs ? kurs.kapitel.reduce((n, c) => n + c.lektionen.reduce((m, l) => m + l.fragen.filter(istPraxis).length, 0), 0) : 0);
  // Kernideen (80/20) aus der Zusatzdatei: stehen als erstes Kapitel im Lernpfad und haben eine eigene Seite
  const kern = $derived(kurs?.kern ? kernStand(kurs, lernen.stand) : null);
</script>

<a class="zurueck" href="#/o/lernen"><Icon name="left" size={15} />Lernen</a>
<header class="kh card" style="--f: {kopf.farbe}">
  <Ring wert={st?.wert ?? 0} size={84} dicke={7} farbe={kopf.farbe}><span class="num gross">{Math.round((st?.wert ?? 0) * 100)}%</span></Ring>
  <div class="kh__t">
    <small>Klausur {countdown(n)} · {tagLang(lernen.klausur(kopf))}, {uhr(lernen.klausur(kopf))} Uhr</small>
    <h1>{kopf.titel}</h1>
    {#if st}<p class="muted">{st.gelesen} von {st.lektionen} Lektionen gelesen · {st.sicher} von {st.fragen} Fragen sicher · {st.neu} noch nie beantwortet</p>{/if}
    <div class="kh__a">
      <a class="btn btn--primary org-primary" href={`#/o/lernen/abfrage/kurs/${id}`}><Icon name="check" size={15} />Abfragen</a>
      <a class="btn" href={`#/o/lernen/pruefung/${id}`} title={kurs?.ohneAnkreuzen ? "Prüfungssimulation mit Aufgaben zum Schreiben und Rechnen" : "Ganze Simulation oder Kurztest mit 10 Single-Choice-Fragen"}><Icon name="target" size={15} />{kurs?.ohneAnkreuzen ? "Simulation" : "Simulation · Kurztest"}</a>
      {#if kurs}<button class="btn btn--quiet" onclick={() => (format = !format)}><Icon name="note" size={15} />Klausuraufbau</button>{/if}
      {#if kurs?.skripte?.length}
        <details class="unterlagen"><summary class="btn btn--quiet"><Icon name="external" size={15} />Unterlagen ({kurs.skripte.length})</summary>
          <div class="ul-liste">{#each kurs.skripte as s (s.datei)}<button onclick={() => lernen.skriptOeffnen(s.datei)}><Icon name="note" size={14} />{s.titel}</button>{/each}</div>
        </details>
      {/if}
    </div>
  </div>
</header>

{#if kurs && format}<div class="format card md">{@html md(kurs.format)}<p class="quelle">{kurs.quelle}</p></div>{/if}

{#if kurs}
  <nav class="werkzeuge" style="--f: {kopf.farbe}" aria-label="Üben in diesem Fach">
    {#if kern?.ideen.length}<a class="kern" href={`#/o/lernen/kernideen/${id}`} title="Die etwa 20 % des Stoffs, die etwa 80 % der Klausurpunkte aufschließen – mit Klausurkarte"><Icon name="key" size={17} /><span><b>Kernideen (80/20)</b><small>{kern.sitzen} von {kern.ideen.length} sitzen</small></span></a>{/if}
    {#if praxis}<a href={`#/o/lernen/abfrage/praxis/${id}`} title="Nur Aufgaben zum Selbermachen: rechnen, buchen, Tabellen ausfüllen"><Icon name="stift" size={17} /><span><b>Praxis</b><small>{praxis} Aufgaben zum Selbermachen</small></span></a>{/if}
    {#if mdl}<a href={`#/o/lernen/muendlich/${id}`} title="Frage lesen, laut erklären, mit der Musterlösung abgleichen"><Icon name="mikro" size={17} /><span><b>Mündlich</b><small>{mdl} Fragen laut erklären</small></span></a>{/if}
    <a class:an={fehler > 0} href={`#/o/lernen/fehler/${id}`} title="Alles, was du falsch oder nur mit Hilfe beantwortet hast – mit Lösung und Erklärung"><Icon name="heft" size={17} /><span><b>Fehlerheft</b><small>{fehler ? `${fehler} offen` : "keine offenen Fehler"}</small></span></a>
    {#if formeln && formeln.f + formeln.m}<a href={`#/o/lernen/formeln/${id}`} title="Alle Formeln und Merksätze auf einer Seite – und üben, welche Formel zu welcher Aufgabe gehört"><Icon name="sigma" size={17} /><span><b>Formelblatt</b><small>{formeln.f} Formeln · {formeln.m} Merksätze</small></span></a>{/if}
    {#if vokZahl}<a href={`#/o/lernen/vokabeln/${id}`} title="Nur die Fachbegriffe abfragen oder nachschlagen"><Icon name="note" size={17} /><span><b>Vokabeln</b><small>{vokZahl} Fachbegriffe</small></span></a>{/if}
  </nav>
{/if}

{#if kurs && nx}
  <section class="weiter card" style="--f: {kopf.farbe}">
    <span class="w-ic"><Icon name="play" size={15} fill /></span>
    <span class="w-t"><small>{lernen.gelesen(id, nx.id) ? "Festigen" : "Hier geht es weiter"}</small><b>{nx.titel}</b><em>{nx.dauer_min} Min. lesen · {nx.fragen.length} Fragen</em></span>
    <span class="w-a">
      <a class="btn btn--primary org-primary" href={`#/o/lernen/${id}/${nx.id}`}>Lesen</a>
      <a class="btn" href={`#/o/lernen/abfrage/lektion/${id}/${nx.id}`} title="Erst probieren, dann nur nachlesen, was nicht sitzt">Direkt abfragen</a>
    </span>
  </section>
{/if}

{#if kurs}<KlausurTeile {kurs} {kopf} />{/if}

{#if kurs?.marken && mz && WICHTIG.some((m) => kurs.marken![m])}
  <section class="wichtig card">
    <h2><Icon name="blitz" size={16} />Besonders wichtig</h2>
    <p class="muted">Belege dafür, was in der Klausur drankommt. Diese Fragen wiegen im Stand je Klausurteil und im Notfallplan mehrfach – lern sie zuerst.</p>
    <ul>
      {#each WICHTIG.filter((m) => kurs.marken![m]) as m (m)}
        {@const i = kurs.marken[m]!}
        {@const z = mz.get(m)}
        <li>
          <span class="mk"><Marke marke={[m]} legende={kurs.marken} /></span>
          <span class="mt"><span class="md">{@html md(i.text)}</span>{#if z}<small>{z.fragen} {z.fragen === 1 ? "Frage" : "Fragen"} hier im Kurs</small>{/if}</span>
          {#if z && z.fragen}<a class="btn btn--s btn--primary org-primary" href={`#/o/lernen/abfrage/marke/${id}/${m}`}><Icon name="check" size={14} />Abfragen</a>{/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if kurs?.markenText}
  <details class="marken card" style="--f: {kopf.farbe}">
    <summary><h2>Was das Skript als klausurrelevant markiert</h2>{#if kurs.marken}<span class="mk-kurz">{#each MARKEN.filter((m) => kurs.marken![m]) as m (m)}<Marke marke={[m]} legende={kurs.marken} />{/each}</span>{/if}<Icon name="down" size={15} /></summary>
    <div class="md">{@html md(kurs.markenText)}</div>
    {#if kurs.marken && mz}
      <ul>
        {#each MARKEN.filter((m) => kurs.marken![m]) as m (m)}
          {@const i = kurs.marken[m]!}
          {@const z = mz.get(m)}
          <li>
            <span class="mk"><Marke marke={[m]} legende={kurs.marken} /></span>
            <span class="mt"><span class="md">{@html md(i.text)}</span>{#if z}<small>{z.folien} {z.folien === 1 ? "Folie" : "Folien"} im Skript · {z.fragen} {z.fragen === 1 ? "Frage" : "Fragen"} hier im Kurs</small>{/if}</span>
            {#if z && z.fragen >= 5}<a class="btn btn--s" href={`#/o/lernen/abfrage/marke/${id}/${m}`}><Icon name="check" size={14} />Abfragen</a>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </details>
{/if}

{#if laeufe.length}
  <div class="laeufe">
    {#each laeufe as l (l.id)}{@const p = l.punkte / l.max}<span class="lauf" class:gut={p >= 0.5}><b class="num">{Math.round(p * 100)} %</b><small>Note ≈ {note(p)} · {tagKurz(l.erstellt)}</small></span>{/each}
  </div>
{/if}

{#if !kurs}
  <div class="empty"><b>Lädt …</b></div>
{:else}
  <div class="pfad-kopf"><LernSuche kurs={id} platz="Im Kurs suchen …" /><button class="btn btn--quiet btn--s" onclick={alle}>{alleAuf ? "Alle zuklappen" : "Alle aufklappen"}</button></div>
  <div class="pfad" style="--f: {kopf.farbe}">
    {#each kurs.kapitel as c, ci (c.id)}
      {@const cw = c.lektionen.reduce((s, l) => s + lernen.lektionStand(kurs, l), 0) / c.lektionen.length}
      {@const gel = c.lektionen.filter((l) => lernen.gelesen(id, l.id)).length}
      {@const da = offen.includes(c.id)}
      <section class="kap" class:zu={!da}>
        <button class="kap__k" aria-expanded={da} onclick={() => klapp(c.id)}>
          <span class="kap__nr num" class:kern={c.id === kurs.kern?.kapitel}>{#if c.id === kurs.kern?.kapitel}<Icon name="key" size={15} />{:else if kapNr(c.titel)}{kapNr(c.titel)![1]}{:else}<Icon name="star" size={15} />{/if}</span>
          <span class="kap__t"><h2>{kapNr(c.titel)?.[2] ?? c.titel}</h2><small>{gel} von {c.lektionen.length} gelesen · {c.lektionen.reduce((n, l) => n + l.dauer_min, 0)} Min.{c.lektionen.some((l) => l.id === nx?.id) ? " · hier geht es weiter" : ""}</small></span>
          <span class="kap__w num">{Math.round(cw * 100)} %</span><Icon name="down" size={15} />
        </button>
        {#if da}
        <ol>
          {#each c.lektionen as l (l.id)}
            {@const w = lernen.lektionStand(kurs, l)}
            {@const g = lernen.gelesen(id, l.id)}
            {@const p = plan.get(l.id)}
            <li class:fertig={g && w >= 0.75} class:halb={g && w < 0.75} class:dran={l.id === nx?.id}>
              <a href={`#/o/lernen/${id}/${l.id}`}>
                <span class="knoten">{#if g && w >= 0.75}<Icon name="check" size={14} />{:else if g}<i style="--w:{w}"></i>{/if}</span>
                <span class="lt"><b>{#if l.art === "lerncheck"}<em class="lc">Lerncheck</em>{:else if l.art === "uebung"}<em class="lc">Übung</em>{:else if l.art === "kern"}<em class="lc kern">Kernidee</em>{/if}{l.titel}</b><small>{l.dauer_min} Min. · {l.fragen.length} Fragen{l.generatoren?.length ? " · Rechentraining" : ""}{p?.geplant && !g ? ` · geplant ${tagKurz(p.geplant)}, ${uhr(p.geplant)}` : p?.spaeter && !g ? " · wenn Zeit bleibt" : ""}{#if l.marken?.stern?.length && kurs.marken?.stern} · <em class="st" title="Sternfolien in dieser Lektion">★ {l.marken.stern.length}</em>{/if}{#if kurs.marken && wichtigIn(l).length}<span class="lw-m"><Marke marke={wichtigIn(l)} legende={kurs.marken} /></span>{/if}</small></span>
                <span class="lw num">{g ? Math.round(w * 100) + " %" : "neu"}</span>
              </a>
            </li>
          {/each}
        </ol>
        {/if}
      </section>
    {/each}
  </div>
{/if}

<style>
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kh { display: flex; gap: 18px; align-items: center; padding: 18px; border-radius: 22px; background: linear-gradient(140deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 65%); }
  .gross { font-size: 1.1rem; }
  .kh__t { display: grid; gap: 4px; min-width: 0; }
  .kh__t small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  h1 { margin: 0; font-size: 1.6rem; }
  .kh__t .muted { margin: 0; font-size: .88rem; }
  .kh__a { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  /* Werkzeuge: auf dem Handy eine Reihe zum Wischen, sonst nebeneinander */
  .werkzeuge { display: flex; gap: 8px; margin: 12px -16px 0; padding: 2px 16px; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity; scroll-padding-inline: 16px; }
  .werkzeuge::-webkit-scrollbar { display: none; }
  .werkzeuge a { flex: 1 0 auto; display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 9px 13px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); color: var(--text-2); text-decoration: none; scroll-snap-align: start; }
  .werkzeuge a > :global(svg) { flex: none; color: var(--f); }
  .werkzeuge span { display: grid; line-height: 1.25; min-width: 0; }
  .werkzeuge b { color: var(--text); font-weight: 500; font-size: .92rem; white-space: nowrap; }
  .werkzeuge small { color: var(--steel); font-size: .74rem; white-space: nowrap; }
  .werkzeuge a.an { border-color: rgba(242, 122, 106, .5); background: rgba(242, 122, 106, .08); }
  .werkzeuge a.an > :global(svg) { color: #F49A8C; }
  .werkzeuge a.kern { border-color: rgba(255, 134, 181, .45); background: rgba(255, 134, 181, .08); }
  .werkzeuge a.kern > :global(svg) { color: #FF86B5; }
  @media (hover: hover) and (pointer: fine) { .werkzeuge a:hover { border-color: var(--line-2); } }
  @media (min-width: 901px) { .werkzeuge { margin-inline: 0; padding-inline: 0; flex-wrap: wrap; overflow: visible; } }
  .unterlagen { position: relative; }
  .unterlagen summary { list-style: none; cursor: pointer; }
  .unterlagen summary::-webkit-details-marker { display: none; }
  .ul-liste { position: absolute; z-index: 5; top: calc(100% + 6px); left: 0; min-width: 240px; display: grid; gap: 2px; padding: 6px; border-radius: 14px; background: var(--panel-2); border: 1px solid var(--line-2); box-shadow: 0 12px 30px rgba(0, 0, 0, .4); }
  .ul-liste button { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border: 0; border-radius: 10px; background: none; color: var(--text); font: inherit; font-size: .9rem; text-align: left; cursor: pointer; }
  @media (hover: hover) and (pointer: fine) { .ul-liste button:hover { background: var(--hover); } }
  .weiter { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 12px; padding: 14px 16px; border-radius: 18px; border-color: color-mix(in srgb, var(--f) 45%, transparent); background: linear-gradient(120deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 70%); }
  .w-ic { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--f); color: #0A1220; flex: none; }
  .w-t { flex: 1 1 220px; display: grid; gap: 1px; min-width: 0; line-height: 1.3; }
  .w-t small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); font-size: .74rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  .w-t b { color: var(--text); font-size: 1.04rem; }
  .w-t em { color: var(--steel); font-style: normal; font-size: .82rem; }
  .w-a { display: flex; gap: 8px; flex-wrap: wrap; }
  @media (max-width: 560px) { .w-a { width: 100%; } .w-a > :global(*) { flex: 1 1 0; justify-content: center; } }
  .wichtig { margin-top: 12px; padding: 14px 16px; border-color: color-mix(in srgb, #FF7A6B 38%, var(--line)); }
  .wichtig h2 { margin: 0; font-size: 1rem; letter-spacing: -.01em; display: flex; align-items: center; gap: 7px; }
  .wichtig h2 :global(svg) { color: #FF7A6B; }
  .wichtig > p { margin: 4px 0 0; font-size: .88rem; line-height: 1.5; }
  .wichtig ul { list-style: none; margin: 10px 0 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .wichtig li { display: grid; grid-template-columns: 118px minmax(0, 1fr) auto; align-items: start; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  .wichtig .mt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; }
  .wichtig .mt .md { color: var(--text-2); font-size: .9rem; line-height: 1.5; }
  .wichtig .mt .md :global(p) { margin: 0; }
  .wichtig .mt small { color: var(--steel); font-size: .78rem; }
  @media (max-width: 700px) { .wichtig li { grid-template-columns: minmax(0, 1fr); gap: 8px; } .wichtig li .btn { justify-self: start; } }
  .lw-m { display: inline-flex; margin-left: 8px; vertical-align: middle; }
  .marken { margin-top: 12px; padding: 4px 16px; }
  .marken[open] { padding-bottom: 14px; }
  .marken summary { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-height: 44px; cursor: pointer; list-style: none; }
  .marken summary::-webkit-details-marker { display: none; }
  .marken summary > :global(svg) { margin-left: auto; color: var(--steel); transition: transform .25s ease; }
  .marken[open] summary > :global(svg) { transform: rotate(180deg); }
  .mk-kurz { display: inline-flex; gap: 6px; flex-wrap: wrap; }
  .marken h2 { margin: 0; font-size: 1rem; letter-spacing: -.01em; flex: 0 1 auto; }
  .marken > .md { color: var(--text-2); line-height: 1.55; font-size: .92rem; }
  .marken > .md :global(p) { margin: 0; }
  .marken ul { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 2px; }
  .marken li { display: grid; grid-template-columns: 118px minmax(0, 1fr) auto; align-items: start; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  .marken .mt { display: grid; gap: 3px; }
  .marken .mt .md { color: var(--text-2); font-size: .9rem; line-height: 1.5; }
  .marken .mt .md :global(p) { margin: 0; }
  .marken .mt small { color: var(--steel); font-size: .78rem; }
  .st { font-style: normal; color: #4FD67C; font-weight: 600; white-space: nowrap; }
  @media (max-width: 700px) { .marken li { grid-template-columns: minmax(0, 1fr); gap: 8px; } .marken li .btn { justify-self: start; } }
  .format { margin-top: 12px; padding: 16px; color: var(--text-2); line-height: 1.6; }
  .format :global(b) { color: var(--text); }
  .format :global(ul) { padding-left: 1.2em; }
  .quelle { font-size: .78rem; color: var(--steel); margin: 8px 0 0; }
  .laeufe { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .lauf { display: grid; padding: 8px 12px; border-radius: 12px; background: var(--panel); border: 1px solid rgba(242, 122, 106, .35); }
  .lauf.gut { border-color: rgba(76, 195, 138, .4); }
  .lauf small { color: var(--steel); font-size: .74rem; }
  .pfad-kopf { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: start; margin-top: 22px; }
  .pfad-kopf :global(.su) { margin-bottom: 0; }
  .pfad-kopf > .btn { min-height: 44px; }
  .pfad { display: grid; gap: 10px; margin-top: 12px; }
  .kap { border-radius: 16px; border: 1px solid var(--line); background: color-mix(in srgb, var(--panel) 55%, transparent); padding: 4px 12px 10px; transition: background-color .25s ease; }
  .kap.zu { padding-bottom: 4px; background: var(--panel); }
  .kap__k { width: 100%; display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 6px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .kap__k > :global(svg) { color: var(--steel); flex: none; transition: transform .25s ease; }
  .kap__k[aria-expanded="true"] > :global(svg) { transform: rotate(180deg); }
  .kap__t { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .kap__t small { color: var(--steel); font-size: .78rem; }
  .kap ol { margin: 4px 0 0 15px; }
  .dran a { background: color-mix(in srgb, var(--f) 9%, transparent); }
  .dran .knoten { border-color: var(--f); box-shadow: 0 0 0 3px color-mix(in srgb, var(--f) 22%, transparent); }
  .kap__nr { flex: none; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); font-weight: 700; }
  h2 { margin: 0; font-size: 1.08rem; flex: 1; }
  .kap__w { color: var(--steel); font-size: .86rem; }
  ol { list-style: none; margin: 0; padding: 0 0 0 15px; border-left: 2px solid var(--line-2); display: grid; gap: 4px; }
  li a { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 0; text-decoration: none; color: inherit; border-radius: 12px; }
  @media (hover: hover) and (pointer: fine) { li a:hover { background: var(--hover); } }
  .knoten { width: 22px; height: 22px; margin-left: -27px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--bg); border: 2px solid var(--line-2); color: #fff; overflow: hidden; }
  .knoten i { width: 100%; height: 100%; background: conic-gradient(var(--f) calc(var(--w) * 360deg), transparent 0); }
  .fertig .knoten { background: var(--f); border-color: var(--f); }
  .halb .knoten { border-color: var(--f); }
  .lt { display: grid; flex: 1; min-width: 0; gap: 1px; }
  .lt b { font-weight: 600; }
  .lt small { color: var(--steel); font-size: .8rem; }
  .lw { color: var(--text-2); font-size: .84rem; }
  .fertig .lw { color: var(--f); }
  @media (max-width: 560px) { .kh { flex-direction: column; align-items: flex-start; } h1 { font-size: 1.35rem; } }
  .lc { display: inline-block; margin-right: 8px; padding: 2px 8px; border-radius: 999px; font-style: normal; font-size: .68rem; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; vertical-align: 2px;
    color: #9BE7C4; background: rgba(76, 195, 138, .14); border: 1px solid rgba(76, 195, 138, .35); }
  .lc.kern { color: #FFB3D1; background: rgba(255, 134, 181, .13); border-color: rgba(255, 134, 181, .38); }
  .kap__nr.kern { background: rgba(255, 134, 181, .2); color: #FF86B5; }
</style>
