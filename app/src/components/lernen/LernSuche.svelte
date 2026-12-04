<script lang="ts">
  // Suchfeld für den Lernbereich: findet Lektionen über Titel, Fachbegriffe und Text – in allen Kursen oder in einem
  import Icon from "../Icon.svelte";
  import { lernen } from "../../lib/lernen/lernen.svelte";
  import { suchen } from "../../lib/lernen/suche";
  import { KURSE, type Kurs, type KursId } from "../../lib/lernen/typen";

  let { kurs = null, platz = "Lektion oder Begriff suchen …" }: { kurs?: KursId | null; platz?: string } = $props();
  let q = $state("");
  const kurse = $derived((kurs ? [lernen.kurse[kurs]] : KURSE.map((k) => lernen.kurse[k.id])).filter((k): k is Kurs => !!k));
  const treffer = $derived(q.trim().length >= 2 ? suchen(kurse, q.trim()) : []);
  const kopf = (id: KursId) => KURSE.find((k) => k.id === id)!;
</script>

<div class="su">
  <label class="feld"><Icon name="search" size={16} /><input class="input" type="search" bind:value={q} placeholder={platz} autocomplete="off" enterkeyhint="search" aria-label="Im Lernbereich suchen">{#if q}<button class="x" aria-label="Suche leeren" onclick={() => (q = "")}><Icon name="x" size={15} /></button>{/if}</label>
  {#if q.trim().length >= 2}
    <ul class="card">
      {#each treffer as t (t.kid + t.lektion.id)}
        <li style="--f: {kopf(t.kid).farbe}"><a href={`#/o/lernen/${t.kid}/${t.lektion.id}`}>
          <i></i>
          <span><b>{t.lektion.titel}</b><small>{kurs ? "" : kopf(t.kid).titel + " · "}{t.kapitel}{lernen.gelesen(t.kid, t.lektion.id) ? " · gelesen" : ""}</small>{#if t.rang >= 2 && t.auszug}<em>{t.auszug}</em>{/if}</span>
          <Icon name="right" size={14} />
        </a></li>
      {:else}
        <li class="leer">Nichts gefunden für „{q.trim()}“.</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .su { display: grid; gap: 8px; margin-bottom: 16px; }
  .feld { position: relative; display: flex; align-items: center; color: var(--steel); }
  .feld > :global(svg) { position: absolute; left: 14px; pointer-events: none; }
  .feld .input { width: 100%; padding-left: 40px; padding-right: 40px; border-radius: 14px; font-size: 16px; min-height: 44px; }
  .feld .input::-webkit-search-cancel-button { display: none; }
  .x { position: absolute; right: 6px; width: 34px; height: 34px; display: grid; place-items: center; border: 0; background: none; color: var(--steel); cursor: pointer; border-radius: 10px; }
  ul { list-style: none; margin: 0; padding: 4px 6px; display: grid; border-radius: 16px; }
  li a { display: grid; grid-template-columns: 4px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 10px 8px; border-radius: 10px; color: var(--text-2); text-decoration: none; }
  li + li { border-top: 1px solid var(--line); }
  li i { width: 4px; align-self: stretch; border-radius: 3px; background: var(--f); }
  li span { display: grid; gap: 1px; min-width: 0; line-height: 1.35; }
  li b { color: var(--text); font-weight: 500; }
  li small { color: var(--steel); font-size: .78rem; }
  li em { color: var(--text-2); font-style: normal; font-size: .82rem; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .leer { padding: 12px 10px; color: var(--steel); font-size: .9rem; }
  @media (hover: hover) and (pointer: fine) { li a:hover { background: var(--hover); } }
</style>
