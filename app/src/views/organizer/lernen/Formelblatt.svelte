<script lang="ts">
  // Formelblatt: alle Formeln und Merksätze eines Kurses auf einer Seite – zum Nachschlagen und als Abfrage
  // „Welche Formel brauche ich hier?“ (zu einer Rechenaufgabe das passende Werkzeug finden, ohne zu rechnen).
  import Icon from "../../../components/Icon.svelte";
  import FrageKarte from "../../../components/lernen/FrageKarte.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { formelblatt, formelFrage, formelRunde, formelZahl, merkeZahl, werkzeuge, type BlattLektion, type Werkzeug } from "../../../lib/lernen/formeln";
  import { md, mdZeile, tex } from "../../../lib/lernen/md";
  import { router } from "../../../lib/router.svelte";
  import { lies, merk } from "../../../lib/speicher";
  import { inSicht } from "../../../lib/lernen/chips";
  import { untrack } from "svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { kursZiel } from "../../../lib/organizer/lernvorschlag";
  import { KURSE, type Frage, type KursId } from "../../../lib/lernen/typen";

  let { kurs: kid }: { kurs: KursId } = $props();
  const kopf = $derived(KURSE.find((k) => k.id === kid)!);
  $effect(() => { merk("lern:formel-kurs", kid); });
  const kurs = $derived(lernen.kurse[kid] ?? null);
  const blatt = $derived(kurs ? formelblatt(kurs) : []);
  const tools = $derived(kurs ? werkzeuge(kurs) : []);
  const hatFs = $derived(blatt.some((b) => b.drin || b.nicht));

  // Blatt: Suche und Filter
  type Sicht = "alles" | "formeln" | "selbst";
  let suche = $state(""), sicht = $state<Sicht>(lies<Sicht>("lern:formel-sicht", "alles"));
  const glatt = (t: string) => t.toLowerCase().replace(/[*$\\{}_^]/g, "");
  const passt = (b: BlattLektion) => {
    if (sicht === "formeln" && !b.formeln.length) return false;
    if (sicht === "selbst" && !b.nicht && !b.formeln.some((f) => f.fs === false)) return false;
    const q = glatt(suche.trim()); if (!q) return true;
    return glatt(b.l.titel).includes(q) || b.formeln.some((f) => glatt(f.name).includes(q) || glatt(f.tex).includes(q)) || b.merke.some((m) => glatt(m.md).includes(q));
  };
  const kapitel = $derived(kurs ? kurs.kapitel.map((c) => ({ c, lek: blatt.filter((b) => b.kapitel.id === c.id && passt(b)) })).filter((x) => x.lek.length) : []);
  const kapTitel = (t: string) => t.replace(/\s*\((Einheit|Einheiten)[^)]*\)/, "");

  // Abfrage „Welche Formel brauche ich hier?“
  type E = { w: Werkzeug; frage: Frage; wieder?: boolean };
  let liste = $state<E[]>([]), pos = $state(0), laeuft = $state(false), richtig = $state(0), gezaehlt = $state(0), falsche = $state<Werkzeug[]>([]);
  let nurGelesen = $state<boolean>(lies("lern:formel-gelesen", false));
  const pool = $derived(nurGelesen ? tools.filter((w) => lernen.gelesen(kid, w.l.id)) : tools);
  function starten(auswahl?: Werkzeug[]) {
    if (!kurs) return;
    liste = auswahl ? auswahl.map((w) => ({ w, frage: formelFrage(w, tools) })).filter((x): x is E => !!x.frage) : formelRunde([kurs], lernen.stand, lernen.heute(), 10, nurGelesen);
    pos = 0; richtig = 0; gezaehlt = 0; falsche = []; laeuft = liste.length > 0; scrollTo({ top: 0 });
  }
  function fertig(anteil: number) {
    const e = liste[pos];
    if (!e.wieder) { gezaehlt++; if (anteil >= 1) richtig++; else falsche = [...falsche, e.w]; lernen.antwort(kopf, e.w.schluessel, anteil); }
    // Falsches kommt in derselben Runde noch einmal – mit einer neuen Aufgabe zum selben Werkzeug
    if (anteil < 1 && !e.wieder) { const neu = formelFrage(e.w, tools); if (neu) { const l = [...liste]; l.splice(Math.min(l.length, pos + 4), 0, { w: e.w, frage: neu, wieder: true }); liste = l; } }
    pos++; scrollTo({ top: 0 });
  }
  const jetzt = $derived(laeuft ? liste[pos] ?? null : null), amEnde = $derived(laeuft && pos >= liste.length);
  let besuch = 0;
  $effect(() => { if (jetzt && !besuch) besuch = untrack(() => sitzung.betreten(kursZiel(kid, "abfrage", "Welche Formel?", router.pfad))); else if (!jetzt && besuch) { const b = besuch; besuch = 0; untrack(() => sitzung.verlassen(b)); } });
  $effect(() => () => sitzung.verlassen(besuch));
  const sicher = $derived(tools.filter((w) => (lernen.stand[w.schluessel]?.box ?? 0) >= 3).length);
</script>

<div class="fbl" style="--f: {kopf.farbe}">
  {#if jetzt}
    <div class="leiste">
      <button class="btn btn--quiet btn--icon" aria-label="Runde beenden" onclick={() => (laeuft = false)}><Icon name="x" size={18} /></button>
      <div class="fort"><i style="width:{(pos / liste.length) * 100}%"></i></div>
      <span class="num zahl">{Math.min(pos + 1, liste.length)}/{liste.length}</span>
    </div>
    <div class="rk"><small>Welche Formel?{jetzt.wieder ? " · nochmal" : ""}</small><span>{kopf.titel} · {kapTitel(jetzt.w.kapitel.titel)}</span></div>
    <div class="karte card">{#key pos}<FrageKarte frage={jetzt.frage} seed={pos + 5} onfertig={fertig} />{/key}</div>
  {:else if amEnde}
    {@const q = gezaehlt ? richtig / gezaehlt : 0}
    <div class="ende card">
      <span class="gross num">{Math.round(q * 100)} %</span>
      <b>{richtig} von {gezaehlt} Aufgaben richtig zugeordnet</b>
      <p class="muted">{q >= 0.9 ? "Stark – du erkennst, womit eine Aufgabe zu lösen ist." : "Bei den Themen unten hast du noch gesucht. Schau dir dort die Formel und ein Beispiel an."}</p>
      {#if falsche.length}
        <div class="nach"><small>Nochmal ansehen</small>
          {#each [...new Map(falsche.map((w) => [w.schluessel, w])).values()] as w (w.schluessel)}<a href={`#/o/lernen/${kid}/${w.l.id}`}><Icon name="note" size={14} />{@html mdZeile(w.l.titel)}</a>{/each}
        </div>
      {/if}
      <div class="ende__a">
        {#if falsche.length}<button class="btn btn--primary org-primary" onclick={() => starten([...new Map(falsche.map((w) => [w.schluessel, w])).values()])}><Icon name="refresh" size={15} />Die falschen nochmal</button>{/if}
        <button class="btn" class:btn--primary={!falsche.length} class:org-primary={!falsche.length} onclick={() => starten()}>Nächste Runde</button>
        <button class="btn btn--quiet" onclick={() => (laeuft = false)}>Zum Formelblatt</button>
      </div>
    </div>
  {:else}
    <a class="zurueck" href={"#/o/lernen/" + kid}><Icon name="left" size={15} />{kopf.titel}</a>
    <header class="kopf card">
      <span class="ic"><Icon name="sigma" size={26} /></span>
      <div class="kt">
        <small>Formelblatt · {kopf.titel}</small>
        <h1>{kurs ? `${formelZahl(kurs)} Formeln · ${merkeZahl(kurs)} Merksätze` : "Lädt …"}</h1>
        <p class="muted">{hatFs ? "In der Klausur hast du die Formelsammlung. Üb deshalb nicht das Auswendiglernen, sondern das Finden: Welche Formel passt zu welcher Aufgabe – und was steht nicht drin?" : "Alles Wichtige zum Nachschlagen auf einer Seite. Die Abfrage übt, zu einer Aufgabe die passende Formel oder das passende Verfahren zu finden."}</p>
      </div>
    </header>

    <div class="chips" role="group" aria-label="Fach">
      {#each KURSE.filter((k) => lernen.kurse[k.id]) as k (k.id)}<a class:on={kid === k.id} use:inSicht={kid === k.id} style="--f: {k.farbe}" href={"#/o/lernen/formeln/" + k.id}>{k.titel}<span class="num">{formelZahl(lernen.kurse[k.id]!)}</span></a>{/each}
    </div>

    {#if tools.length >= 4}
      <section class="start card">
        <div class="s-t"><b>Welche Formel brauche ich hier?</b><span class="muted">Du siehst eine Rechenaufgabe und wählst, womit du sie löst. Rechnen musst du nicht. {tools.length} Themen, {sicher} davon sitzen.</span></div>
        <label class="wz"><input type="checkbox" checked={nurGelesen} onchange={(e) => (nurGelesen = merk("lern:formel-gelesen", (e.currentTarget as HTMLInputElement).checked))}> Nur aus Lektionen, die ich schon gelesen habe{nurGelesen ? ` (${pool.length})` : ""}</label>
        <button class="btn btn--primary org-primary gross-btn" disabled={pool.length < 4} onclick={() => starten()}><Icon name="play" size={15} fill />{pool.length < 4 ? "Noch zu wenige gelesene Lektionen" : "10 Aufgaben zuordnen"}</button>
      </section>
    {/if}

    <div class="filter-z">
      <label class="feld"><Icon name="search" size={16} /><input class="input" type="search" bind:value={suche} placeholder="Formel oder Stichwort suchen …" autocomplete="off" aria-label="Formelblatt durchsuchen"></label>
      <div class="filter" role="group" aria-label="Anzeigen">
        <button class:on={sicht === "alles"} onclick={() => (sicht = merk("lern:formel-sicht", "alles"))}>Alles</button>
        <button class:on={sicht === "formeln"} onclick={() => (sicht = merk("lern:formel-sicht", "formeln"))}>Nur Formeln</button>
        {#if hatFs}<button class:on={sicht === "selbst"} onclick={() => (sicht = merk("lern:formel-sicht", "selbst"))} title="Was nicht in der Formelsammlung steht">Selbst können</button>{/if}
      </div>
    </div>

    {#if !kurs}<div class="empty"><b>Lädt …</b></div>
    {:else if !kapitel.length}<p class="muted leer">{suche.trim() ? `Nichts gefunden für „${suche.trim()}“.` : "Hier steht gerade nichts."}</p>
    {:else}
      {#each kapitel as { c, lek } (c.id)}
        <section class="kap">
          <h2>{kapTitel(c.titel)}</h2>
          <div class="blatt">
            {#each lek as b (b.l.id)}
              <article class="card">
                <a class="lt" href={`#/o/lernen/${kid}/${b.l.id}`}>{@html mdZeile(b.l.titel)}<Icon name="right" size={13} /></a>
                {#each b.formeln as f, i (i)}
                  <div class="formel">
                    {#if f.name}<span class="fn">{@html mdZeile(f.name)}</span>{/if}
                    <div class="ft">{@html tex(f.tex, true)}</div>
                    {#if f.legende?.length}<details><summary>Zeichen</summary><dl>{#each f.legende as [z, e]}<dt>{@html mdZeile(z)}</dt><dd>{@html mdZeile(e)}</dd>{/each}</dl></details>{/if}
                  </div>
                {/each}
                {#if sicht !== "formeln"}{#each sicht === "selbst" ? [] : b.merke as m, i (i)}<div class="merke md">{#if m.titel}<b class="mt">{@html mdZeile(m.titel)}</b>{/if}{@html md(m.md)}</div>{/each}{/if}
                {#if b.drin && sicht !== "selbst"}<div class="fs drin md"><small>In der Formelsammlung</small>{@html md(b.drin)}</div>{/if}
                {#if b.nicht}<div class="fs nicht md"><small>Nicht in der Formelsammlung – selbst können</small>{@html md(b.nicht)}</div>{/if}
              </article>
            {/each}
          </div>
        </section>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .fbl { max-width: 1040px; margin: 0 auto; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; align-items: center; gap: 16px; padding: 18px; border-radius: 22px; background: linear-gradient(140deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 65%); }
  .ic { width: 56px; height: 56px; flex: none; border-radius: 18px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); }
  .kt { display: grid; gap: 3px; min-width: 0; }
  .kt small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  h1 { margin: 0; font-size: 1.45rem; }
  .kt .muted { margin: 0; font-size: .88rem; }
  .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 12px -16px 0; padding: 2px 16px; }
  .chips a { flex: none; display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 13px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--text-2); text-decoration: none; font-size: .88rem; white-space: nowrap; }
  .chips a .num { color: var(--steel); font-size: .78rem; }
  .chips a.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--text); }
  .start { display: grid; gap: 10px; padding: 16px; border-radius: 20px; margin-top: 12px; border-color: color-mix(in srgb, var(--f) 40%, transparent); background: color-mix(in srgb, var(--f) 6%, var(--panel)); }
  .s-t { display: grid; gap: 3px; }
  .s-t b { color: var(--text); font-size: 1.04rem; }
  .s-t .muted { font-size: .88rem; }
  .wz { display: flex; align-items: center; gap: 10px; color: var(--text-2); font-size: .9rem; min-height: 36px; cursor: pointer; }
  .wz input { width: 18px; height: 18px; accent-color: var(--org); flex: none; }
  .gross-btn { justify-content: center; min-height: 48px; font-size: 1rem; }
  .filter-z { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; margin-top: 18px; }
  .feld { position: relative; display: flex; align-items: center; color: var(--steel); }
  .feld > :global(svg) { position: absolute; left: 14px; pointer-events: none; }
  .feld .input { width: 100%; padding-left: 40px; border-radius: 14px; font-size: 16px; min-height: 44px; }
  .filter { display: inline-flex; border: 1px solid var(--line-2); border-radius: 12px; overflow: hidden; }
  .filter button { min-height: 42px; padding: 0 12px; border: 0; background: none; color: var(--text-2); font: inherit; font-size: .86rem; cursor: pointer; white-space: nowrap; }
  .filter button + button { border-left: 1px solid var(--line-2); }
  .filter button.on { background: color-mix(in srgb, var(--f) 18%, transparent); color: var(--text); }
  .kap { margin-top: 22px; }
  h2 { margin: 0 0 10px; font-size: 1rem; color: var(--text-2); font-weight: 600; position: sticky; top: calc(54px + env(safe-area-inset-top)); z-index: 2; padding: 6px 0; background: linear-gradient(var(--bg) 70%, transparent); }
  @media (min-width: 901px) { h2 { top: 0; } }
  /* zwei Spalten wie ein gedrucktes Blatt; eine Lektion bleibt zusammen */
  .blatt { columns: 2 400px; column-gap: 12px; }
  article { display: grid; gap: 10px; padding: 14px; border-radius: 16px; margin: 0 0 12px; break-inside: avoid; min-width: 0; }
  .lt { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; margin: -6px 0; color: var(--text); font-weight: 600; text-decoration: none; line-height: 1.3; }
  .lt :global(svg) { color: var(--steel); flex: none; }
  .formel { display: grid; gap: 6px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--f) 7%, var(--bg-2)); border: 1px solid color-mix(in srgb, var(--f) 26%, transparent); min-width: 0; }
  .fn { color: color-mix(in srgb, var(--f) 75%, var(--text)); font-size: .76rem; font-weight: 600; line-height: 1.35; }
  .ft { overflow-x: auto; overflow-y: hidden; padding: 2px 0; color: var(--text); }
  .ft :global(.katex-display) { margin: 0; text-align: left; }
  .formel details { font-size: .84rem; color: var(--text-2); }
  .formel summary { cursor: pointer; color: var(--steel); font-size: .78rem; }
  .formel dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 10px; margin: 6px 0 0; }
  .formel dt { color: var(--text); } .formel dd { margin: 0; }
  .md { color: var(--text-2); line-height: 1.55; font-size: .92rem; overflow-wrap: anywhere; }
  .md :global(p) { margin: 0 0 .5em; } .md :global(p:last-child) { margin: 0; } .md :global(b) { color: var(--text); } .md :global(ul), .md :global(ol) { margin: .2em 0 .5em; padding-left: 1.25em; }
  .md :global(.katex) { font-size: 1.04em; }
  .merke { overflow-x: auto; }
  .mt { display: block; margin-bottom: 3px; font-size: .8rem; }
  .fs { padding: 8px 11px; border-radius: 11px; border: 1px solid; font-size: .86rem; overflow-x: auto; }
  .fs small { display: block; font-size: .68rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; margin-bottom: 2px; }
  .fs.drin { border-color: rgba(76, 195, 138, .35); background: rgba(76, 195, 138, .06); } .fs.drin small { color: var(--ok); }
  .fs.nicht { border-color: rgba(231, 185, 74, .4); background: rgba(231, 185, 74, .07); } .fs.nicht small { color: #F0CC74; }
  .leer { padding: 16px 2px; }
  /* Abfrage */
  .leiste { display: flex; align-items: center; gap: 12px; margin: 0 auto 14px; max-width: 760px; }
  .fort { flex: 1; height: 8px; border-radius: 4px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .fort i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #8E7CFF, var(--f)); transition: width .5s var(--ease); }
  .zahl { color: var(--steel); font-size: .86rem; }
  .rk { display: grid; gap: 2px; margin: 0 auto 10px; max-width: 760px; }
  .rk small { color: var(--f); font-weight: 700; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
  .rk span { color: var(--steel); font-size: .86rem; }
  .karte { padding: 20px; border-radius: 20px; max-width: 760px; margin: 0 auto; }
  .ende { display: grid; justify-items: center; gap: 8px; padding: 26px 18px; border-radius: 22px; text-align: center; max-width: 760px; margin: 0 auto; }
  .gross { font-size: 3rem; font-weight: 700; color: var(--f); line-height: 1; }
  .ende p { margin: 0; max-width: 460px; }
  .nach { display: grid; gap: 6px; width: 100%; max-width: 520px; margin-top: 10px; text-align: left; }
  .nach small { color: var(--steel); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .05em; }
  .nach a { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 12px; background: var(--bg-2); text-decoration: none; color: var(--text); font-size: .9rem; }
  .ende__a { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 10px; }
  @media (max-width: 640px) { .filter-z { grid-template-columns: minmax(0, 1fr); } .filter { justify-self: start; } .kopf { padding: 16px; gap: 12px; } h1 { font-size: 1.25rem; } .karte { padding: 16px; } }
  @media (min-width: 901px) { .chips { margin-inline: 0; padding-inline: 0; flex-wrap: wrap; overflow: visible; } }
</style>
