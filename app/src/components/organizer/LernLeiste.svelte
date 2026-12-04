<script lang="ts">
  // Lerntimer in der Navigation: oben am Handy (kompakt) und in der Seitenleiste am Computer.
  // Läuft keine Sitzung, ist es der Startknopf; sonst zeigt es Phase und Restzeit und öffnet das Sitzungsfenster.
  import Icon from "../Icon.svelte";
  import Ring from "./Ring.svelte";
  import { sitzung } from "../../lib/organizer/sitzung.svelte";
  import { dauer } from "../../lib/organizer/zeit";

  let { form = "seite" }: { form?: "seite" | "leiste" } = $props();
  const l = $derived(sitzung.lauf);
  const farbe = $derived(!l || l.phase === "fokus" ? "#8E7CFF" : "#4FC7D4");
  const wort = $derived(!l ? "" : l.phase === "pause" ? "Pause" : l.phase === "bereit" ? "Weiter?" : l.halt ? "Angehalten" : l.ziel.ohnePause ? "Simulation" : "Fokus");
  const zeit = $derived(!l ? "" : l.ziel.ohnePause && l.phase === "fokus" ? sitzung.uhr(sitzung.abschnittMs) : (l.phase === "bereit" ? "+" : "") + sitzung.uhr());
</script>

{#if form === "leiste"}
  {#if l}
    <button class="chip" class:ruhe={l.phase !== "fokus" || !!l.halt} style="--f: {farbe}" onclick={() => (sitzung.offen = true)} aria-label="Lerntimer: {wort} {zeit}">
      <Ring wert={l.phase === "bereit" ? 1 : 1 - sitzung.anteil} size={20} dicke={3} farbe={farbe} />
      <b class="num">{zeit}</b><small>{wort}</small>
    </button>
  {/if}
{:else}
  <div class="karte" class:an={!!l} style="--f: {farbe}">
    {#if l}
      <button class="haupt" onclick={() => (sitzung.offen = true)} aria-label="Lernsitzung öffnen">
        <Ring wert={l.phase === "bereit" ? 1 : 1 - sitzung.anteil} size={38} dicke={4} farbe={farbe}><Icon name={l.phase === "fokus" ? "buch" : "clock"} size={15} /></Ring>
        <span><b class="num">{zeit}</b><small>{wort} · {l.ziel.titel}</small></span>
      </button>
      {#if l.phase === "fokus"}<button class="btn btn--quiet btn--icon" aria-label={l.halt ? "Weiter" : "Anhalten"} onclick={() => sitzung.umschalten()}><Icon name={l.halt ? "play" : "pause"} size={16} /></button>
      {:else}<button class="btn btn--quiet btn--icon" aria-label="Weiter lernen" onclick={() => sitzung.weiter()}><Icon name="play" size={16} /></button>{/if}
    {:else}
      <button class="haupt" onclick={() => (sitzung.offen = true)}>
        <span class="ic"><Icon name="play" size={15} fill /></span>
        <span><b>Lernen starten</b><small>{sitzung.heuteMin >= 1 ? `Heute ${dauer(Math.floor(sitzung.heuteMin))}` : "Timer mit Pausen"}{sitzung.serie > 1 ? ` · ${sitzung.serie} Tage in Folge` : ""}</small></span>
      </button>
    {/if}
  </div>
{/if}

<style>
  .chip { justify-self: center; display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px 0 8px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--f) 45%, transparent);
    background: color-mix(in srgb, var(--f) 18%, rgba(10, 18, 32, .9)); color: var(--text); font: inherit; cursor: pointer; transition: transform .4s var(--feder-schnell), background-color .3s ease; }
  .chip:active { transform: scale(.94); }
  .chip b { font-weight: 600; font-size: .95rem; }
  .chip small { color: var(--text-2); font-size: .76rem; }
  .karte { display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); transition: border-color .3s ease, background-color .3s ease; }
  .karte.an { border-color: color-mix(in srgb, var(--f) 45%, transparent); background: color-mix(in srgb, var(--f) 10%, var(--panel)); }
  .haupt { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 4px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; border-radius: 10px; }
  .haupt > span:last-child { display: grid; line-height: 1.25; min-width: 0; }
  .haupt b { color: var(--text); font-weight: 600; }
  .haupt small { color: var(--steel); font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: linear-gradient(135deg, #9A8AFF, #7C6CF5); color: #fff; flex: none; }
  .haupt:active { opacity: .8; }
</style>
