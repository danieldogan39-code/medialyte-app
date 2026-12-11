<script lang="ts">
  // Vokabeln: alle Fachbegriffe der Kurse – als Abfrage (Auswahl oder Karteikarte, in beide Richtungen) und als Liste zum Nachschlagen
  import Icon from "../../../components/Icon.svelte";
  import { inSicht } from "../../../lib/lernen/chips";
  import Ring from "../../../components/organizer/Ring.svelte";
  import FrageKarte from "../../../components/lernen/FrageKarte.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { router } from "../../../lib/router.svelte";
  import { lies, merk } from "../../../lib/speicher";
  import { untrack } from "svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { kursZiel } from "../../../lib/organizer/lernvorschlag";
  import { KURSE, type Frage, type KursId } from "../../../lib/lernen/typen";
  import { auswahlFrage, kartenFrage, runde, vokabelStand, vokabelnVon, type Richtung, type Vokabel } from "../../../lib/lernen/vokabeln";

  let { kurs: kid }: { kurs: KursId | null } = $props();
  const kopfVon = (id: KursId) => KURSE.find((k) => k.id === id)!;
  const geladen = $derived(KURSE.filter((k) => lernen.kurse[k.id]));
  const alle = $derived(geladen.flatMap((k) => vokabelnVon(lernen.kurse[k.id]!)));
  const meine = $derived(kid ? alle.filter((v) => v.kid === kid) : alle);
  const st = $derived(vokabelStand(meine, lernen.stand, lernen.heute()));
  const jeKurs = $derived(geladen.map((k) => ({ k, st: vokabelStand(alle.filter((v) => v.kid === k.id), lernen.stand, lernen.heute()) })));

  // Einstellungen der Abfrage (merkt sich das Gerät)
  let richtung = $state<Richtung>(lies("lern:vok-richtung", "mix")), form = $state<"auswahl" | "karte">(lies("lern:vok-form", "auswahl")), nurGelesen = $state<boolean>(lies("lern:vok-gelesen", false));
  const pool = $derived(nurGelesen ? meine.filter((v) => lernen.gelesen(v.kid, v.lektion)) : meine);

  // Runde
  type E = { v: Vokabel; frage: Frage; wieder?: boolean; probe?: boolean };
  let liste = $state<E[]>([]), pos = $state(0), laeuft = $state(false), richtig = $state(0), gezaehlt = $state(0), falsche = $state<Vokabel[]>([]);
  const bauen = (v: Vokabel, i: number): Frage => { const r = richtung === "mix" ? (i % 2 ? "erkl" : "begriff") : richtung; return form === "karte" ? kartenFrage(v, r) : auswahlFrage(v, alle, r); };
  function starten(auswahl?: Vokabel[], probe = false) {
    const v = auswahl ?? runde(pool, lernen.stand, lernen.heute(), 15);
    liste = v.map((x, i) => ({ v: x, frage: bauen(x, i), probe })); pos = 0; richtig = 0; gezaehlt = 0; falsche = []; laeuft = true; scrollTo({ top: 0 });
  }
  function fertig(anteil: number) {
    const e = liste[pos];
    if (!e.wieder) {
      gezaehlt++; if (anteil >= 1) richtig++; else falsche = [...falsche, e.v];
      if (e.probe) sitzung.frage(anteil); else lernen.antwort(kopfVon(e.v.kid), e.v.schluessel, anteil);
    }
    // Falsches kommt in derselben Runde nochmal (zählt dann nicht) – mit neuer Aufgabe in der anderen Richtung
    if (anteil < 1 && !e.wieder) { const l = [...liste]; l.splice(Math.min(l.length, pos + 4), 0, { v: e.v, frage: bauen(e.v, pos + 1), wieder: true }); liste = l; }
    pos++; scrollTo({ top: 0 });
  }
  const jetzt = $derived(laeuft ? liste[pos] ?? null : null), amEnde = $derived(laeuft && pos >= liste.length);
  // Lernzeit läuft mit, solange Vokabeln abgefragt werden
  let besuch = 0;
  $effect(() => { if (jetzt && !besuch) besuch = untrack(() => sitzung.betreten(kursZiel(kid, "abfrage", "Vokabeln", router.pfad))); else if (!jetzt && besuch) { const b = besuch; besuch = 0; untrack(() => sitzung.verlassen(b)); } });
  $effect(() => () => sitzung.verlassen(besuch));

  // Liste
  let suche = $state(""), offen = $state<string | null>(null), sicht = $state<"alle" | "wackelig" | "neu">("alle");
  const gefiltert = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    return meine.filter((v) => (!q || v.begriff.toLowerCase().includes(q) || v.erkl.toLowerCase().includes(q))
      && (sicht === "alle" || (sicht === "neu" ? !lernen.stand[v.schluessel] : (() => { const s = lernen.stand[v.schluessel]; return !!s && (s.box <= 1 || s.falsch > s.richtig); })())))
      .sort((a, b) => a.begriff.localeCompare(b.begriff, "de"));
  });
  let zeige = $state(60);
  $effect(() => { suche; sicht; kid; zeige = 60; });
  const box = (v: Vokabel) => lernen.stand[v.schluessel]?.box ?? -1;
</script>

<div class="vk" style="--f: {kid ? kopfVon(kid).farbe : '#B48CFF'}">
  {#if jetzt}
    <div class="leiste">
      <button class="btn btn--quiet btn--icon" aria-label="Runde beenden" onclick={() => (laeuft = false)}><Icon name="x" size={18} /></button>
      <div class="fort"><i style="width:{(pos / liste.length) * 100}%"></i></div>
      <span class="num zahl">{Math.min(pos + 1, liste.length)}/{liste.length}</span>
    </div>
    <div class="rk"><small>Vokabeln{jetzt.wieder ? " · nochmal" : ""}</small><a href={`#/o/lernen/${jetzt.v.kid}/${jetzt.v.lektion}`}>{kopfVon(jetzt.v.kid).titel} · {jetzt.v.lektionTitel}</a></div>
    <div class="karte card">{#key pos}<FrageKarte frage={jetzt.frage} seed={pos + 11} onfertig={fertig} />{/key}</div>
  {:else if amEnde}
    {@const q = gezaehlt ? richtig / gezaehlt : 0}
    <div class="ende card">
      <span class="gross num">{Math.round(q * 100)} %</span>
      <b>{richtig} von {gezaehlt} Vokabeln gewusst</b>
      <p class="muted">{q >= 0.9 ? "Sehr stark. Diese Begriffe kommen erst in ein paar Tagen wieder." : q >= 0.6 ? "Gut. Die falschen kommen morgen wieder, bis sie sitzen." : "Genau dafür ist die Abfrage da – die falschen kommen so lange wieder, bis sie sitzen."}</p>
      <div class="ende__a">
        {#if falsche.length}<button class="btn btn--primary org-primary" onclick={() => starten([...new Map(falsche.map((v) => [v.schluessel, v])).values()], true)}><Icon name="refresh" size={15} />Die falschen nochmal</button>{/if}
        <button class="btn" class:btn--primary={!falsche.length} class:org-primary={!falsche.length} onclick={() => starten()}>Nächste Runde</button>
        <button class="btn btn--quiet" onclick={() => (laeuft = false)}>Fertig</button>
      </div>
      {#if falsche.length}
        <ul class="nach">{#each [...new Map(falsche.map((v) => [v.schluessel, v])).values()] as v (v.schluessel)}<li><b>{@html mdZeile(v.begriff)}</b><span class="md">{@html mdZeile(v.erkl)}</span></li>{/each}</ul>
      {/if}
    </div>
  {:else}
    <a class="zurueck" href={kid ? "#/o/lernen/" + kid : "#/o/lernen"}><Icon name="left" size={15} />{kid ? kopfVon(kid).titel : "Lernen"}</a>
    <header class="kopf card">
      <Ring wert={st.alle ? st.sicher / st.alle : 0} size={72} dicke={7} farbe={kid ? kopfVon(kid).farbe : "#B48CFF"}><span class="num">{st.alle ? Math.round((st.sicher / st.alle) * 100) : 0}%</span></Ring>
      <div class="kt">
        <small>Vokabeln{kid ? " · " + kopfVon(kid).titel : " · alle Fächer"}</small>
        <h1>{st.alle} Fachbegriffe</h1>
        <p class="muted">{st.sicher} sicher · {st.faellig} heute fällig · {st.neu} noch nie abgefragt</p>
      </div>
    </header>

    <div class="chips" role="group" aria-label="Fach">
      <a class:on={!kid} href="#/o/lernen/vokabeln">Alle</a>
      {#each jeKurs as x (x.k.id)}<a class:on={kid === x.k.id} use:inSicht={kid === x.k.id} style="--f: {x.k.farbe}" href={"#/o/lernen/vokabeln/" + x.k.id}>{x.k.titel}<span class="num">{x.st.alle}</span></a>{/each}
    </div>

    <section class="start card">
      <div class="wahl">
        <div class="seg" role="group" aria-label="Art der Abfrage">
          <button class:on={form === "auswahl"} onclick={() => (form = merk("lern:vok-form", "auswahl"))}><b>Auswahl</b><small>vier Antworten, eine stimmt</small></button>
          <button class:on={form === "karte"} onclick={() => (form = merk("lern:vok-form", "karte"))}><b>Karteikarte</b><small>selbst überlegen, aufdecken</small></button>
        </div>
        <div class="seg drei" role="group" aria-label="Richtung">
          <button class:on={richtung === "mix"} onclick={() => (richtung = merk("lern:vok-richtung", "mix"))}><b>Gemischt</b></button>
          <button class:on={richtung === "begriff"} onclick={() => (richtung = merk("lern:vok-richtung", "begriff"))}><b>Begriff → Erklärung</b></button>
          <button class:on={richtung === "erkl"} onclick={() => (richtung = merk("lern:vok-richtung", "erkl"))}><b>Erklärung → Begriff</b></button>
        </div>
        <label class="haken"><input type="checkbox" checked={nurGelesen} onchange={(e) => (nurGelesen = merk("lern:vok-gelesen", (e.currentTarget as HTMLInputElement).checked))}> Nur Begriffe aus Lektionen, die ich schon gelesen habe{nurGelesen ? ` (${pool.length})` : ""}</label>
      </div>
      <button class="btn btn--primary org-primary gross-btn" disabled={pool.length < 4} onclick={() => starten()}><Icon name="play" size={15} fill />{pool.length < 4 ? "Noch zu wenige Begriffe" : st.faellig ? `Abfragen – ${st.faellig} fällig` : "15 Vokabeln abfragen"}</button>
      <p class="muted klein">Eine Runde hat 15 Begriffe: Fälliges und Wackeliges zuerst, dann Neues. Was sitzt, kommt in immer größeren Abständen wieder.</p>
    </section>

    <section class="liste">
      <div class="l-kopf">
        <label class="feld"><Icon name="search" size={16} /><input class="input" type="search" bind:value={suche} placeholder="Begriff nachschlagen …" autocomplete="off" aria-label="Vokabeln durchsuchen"></label>
        <div class="filter" role="group" aria-label="Anzeigen">
          <button class:on={sicht === "alle"} onclick={() => (sicht = "alle")}>Alle</button>
          <button class:on={sicht === "wackelig"} onclick={() => (sicht = "wackelig")}>Wackelig{st.wackelig ? ` (${st.wackelig})` : ""}</button>
          <button class:on={sicht === "neu"} onclick={() => (sicht = "neu")}>Neu ({st.neu})</button>
        </div>
      </div>
      {#if !geladen.length}<div class="empty"><b>Lädt …</b></div>
      {:else if !gefiltert.length}<p class="muted leer">{suche.trim() ? `Kein Begriff gefunden für „${suche.trim()}“.` : "Hier steht gerade nichts."}</p>
      {:else}
        <ul class="card">
          {#each gefiltert.slice(0, zeige) as v (v.schluessel)}
            {@const b = box(v)}
            <li class:auf={offen === v.schluessel} style="--f: {kopfVon(v.kid).farbe}">
              <button aria-expanded={offen === v.schluessel} onclick={() => (offen = offen === v.schluessel ? null : v.schluessel)}>
                <span class="st" class:neu={b < 0} class:gut={b >= 4} title={b < 0 ? "noch nie abgefragt" : `Kasten ${b} von 5`}>{#if b >= 4}<Icon name="check" size={11} />{/if}</span>
                <b>{@html mdZeile(v.begriff)}</b>{#if !kid}<small>{kopfVon(v.kid).titel}</small>{/if}<Icon name="down" size={14} />
              </button>
              {#if offen === v.schluessel}
                <div class="erkl"><div class="md">{@html md(v.erkl)}</div><a href={`#/o/lernen/${v.kid}/${v.lektion}`}>{v.kapitel} · {v.lektionTitel}<Icon name="right" size={13} /></a></div>
              {/if}
            </li>
          {/each}
        </ul>
        {#if gefiltert.length > zeige}<button class="btn mehr" onclick={() => (zeige += 120)}>Weitere {Math.min(120, gefiltert.length - zeige)} von {gefiltert.length} zeigen</button>{/if}
      {/if}
    </section>
  {/if}
</div>

<style>
  .vk { max-width: 860px; margin: 0 auto; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; align-items: center; gap: 18px; padding: 18px; border-radius: 22px; background: linear-gradient(140deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 65%); }
  .kt { display: grid; gap: 3px; min-width: 0; }
  .kt small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  h1 { margin: 0; font-size: 1.5rem; }
  .kt .muted { margin: 0; font-size: .88rem; }
  .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 12px -16px 0; padding: 2px 16px; }
  .chips a { flex: none; display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 13px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--text-2); text-decoration: none; font-size: .88rem; white-space: nowrap; }
  .chips a .num { color: var(--steel); font-size: .78rem; }
  .chips a.on { border-color: var(--f, #B48CFF); background: color-mix(in srgb, var(--f, #B48CFF) 20%, transparent); color: var(--text); }
  .start { display: grid; gap: 12px; padding: 16px; border-radius: 20px; margin-top: 12px; }
  .wahl { display: grid; gap: 8px; }
  .seg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .seg.drei { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .seg button { display: grid; gap: 1px; padding: 9px 8px; border-radius: 13px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; cursor: pointer; min-height: 44px; }
  .seg button b { color: var(--text); font-weight: 500; font-size: .92rem; }
  .seg button small { color: var(--steel); font-size: .74rem; }
  .seg button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 16%, transparent); }
  .haken { display: flex; align-items: center; gap: 10px; color: var(--text-2); font-size: .9rem; min-height: 36px; cursor: pointer; }
  .haken input { width: 18px; height: 18px; accent-color: var(--org); flex: none; }
  .gross-btn { justify-content: center; min-height: 48px; font-size: 1rem; }
  .klein { font-size: .84rem; margin: 0; }
  .liste { margin-top: 22px; display: grid; gap: 10px; }
  .l-kopf { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; }
  .feld { position: relative; display: flex; align-items: center; color: var(--steel); }
  .feld > :global(svg) { position: absolute; left: 14px; pointer-events: none; }
  .feld .input { width: 100%; padding-left: 40px; border-radius: 14px; font-size: 16px; min-height: 44px; }
  .filter { display: inline-flex; border: 1px solid var(--line-2); border-radius: 12px; overflow: hidden; }
  .filter button { min-height: 42px; padding: 0 12px; border: 0; background: none; color: var(--text-2); font: inherit; font-size: .86rem; cursor: pointer; white-space: nowrap; }
  .filter button + button { border-left: 1px solid var(--line-2); }
  .filter button.on { background: color-mix(in srgb, var(--f) 18%, transparent); color: var(--text); }
  .liste ul { list-style: none; margin: 0; padding: 2px 12px; border-radius: 18px; display: grid; }
  .liste li + li { border-top: 1px solid var(--line); }
  .liste li > button { width: 100%; display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 6px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .liste li > button b { flex: 1; min-width: 0; color: var(--text); font-weight: 500; }
  .liste li > button small { color: var(--steel); font-size: .74rem; white-space: nowrap; }
  .liste li > button > :global(svg:last-child) { color: var(--steel); flex: none; transition: transform .25s ease; }
  .liste li.auf > button > :global(svg:last-child) { transform: rotate(180deg); }
  .st { width: 16px; height: 16px; border-radius: 50%; flex: none; display: grid; place-items: center; border: 2px solid var(--f); color: #0A1220; }
  .st.neu { border-color: var(--line-2); }
  .st.gut { background: var(--f); }
  .erkl { display: grid; gap: 8px; padding: 0 0 12px 26px; }
  .erkl .md { color: var(--text-2); line-height: 1.55; }
  .erkl .md :global(p) { margin: 0 0 .4em; } .erkl .md :global(p:last-child) { margin: 0; } .erkl .md :global(b), .erkl .md :global(strong) { color: var(--text); }
  .erkl a { display: inline-flex; align-items: center; gap: 4px; color: var(--f); text-decoration: none; font-size: .82rem; }
  .leer { padding: 10px 2px; }
  .mehr { justify-self: center; }
  /* Runde */
  .leiste { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .fort { flex: 1; height: 8px; border-radius: 4px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .fort i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #8E7CFF, var(--f)); transition: width .5s var(--ease); }
  .zahl { color: var(--steel); font-size: .86rem; }
  .rk { display: grid; gap: 2px; margin-bottom: 10px; }
  .rk small { color: var(--f); font-weight: 700; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
  .rk a { color: var(--steel); text-decoration: none; font-size: .86rem; }
  .karte { padding: 20px; border-radius: 20px; }
  .ende { display: grid; justify-items: center; gap: 8px; padding: 26px 18px; border-radius: 22px; text-align: center; }
  .gross { font-size: 3rem; font-weight: 700; color: var(--f); line-height: 1; }
  .ende p { margin: 0; max-width: 460px; }
  .nach { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 8px; width: 100%; max-width: 560px; text-align: left; }
  .nach li { display: grid; gap: 2px; padding: 10px 12px; border-radius: 12px; background: var(--bg-2); border: 1px solid rgba(242, 122, 106, .3); }
  .nach b { color: var(--text); }
  .nach .md { color: var(--text-2); font-size: .9rem; line-height: 1.5; }
  .ende__a { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 10px; }
  @media (max-width: 640px) { .l-kopf { grid-template-columns: minmax(0, 1fr); } .filter { justify-self: start; } .seg.drei { grid-template-columns: minmax(0, 1fr); } .kopf { gap: 14px; padding: 16px; } h1 { font-size: 1.3rem; } }
  @media (min-width: 901px) { .chips { margin-inline: 0; padding-inline: 0; flex-wrap: wrap; overflow: visible; } }
</style>
