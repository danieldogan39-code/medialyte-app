<script lang="ts">
  // Hinweis des Lerntimers: Pause, Pause vorbei, angehalten, Sitzung beendet – mit dem passenden nächsten Schritt.
  import Icon from "../Icon.svelte";
  import { sitzung } from "../../lib/organizer/sitzung.svelte";
  import { fly } from "svelte/transition";
  import { ruhig } from "../../lib/bewegung";

  const h = $derived(sitzung.hinweis), l = $derived(sitzung.lauf);
  const zu = () => (sitzung.hinweis = null);
  // im Sitzungsfenster steht alles schon groß da
  const zeigen = $derived(!!h && !(sitzung.offen && h.art !== "ende"));
</script>

{#if zeigen && h}
  <div class="lh" class:ruhe={h.art === "pause"} role="alertdialog" aria-label={h.titel} in:fly={{ y: ruhig() ? 0 : 30, duration: ruhig() ? 0 : 380 }} out:fly={{ y: ruhig() ? 0 : 20, duration: 160 }}>
    <span class="ic"><Icon name={h.art === "pause" ? "clock" : h.art === "ende" ? "check" : h.art === "weiter" ? "play" : "pause"} size={18} /></span>
    <div class="t">
      <b>{h.titel}{#if h.art === "pause" && l?.phase === "pause"}<span class="num uhr">{sitzung.uhr()}</span>{/if}</b>
      <span>{h.text + (h.tipp ? " " + h.tipp : "")}</span>
    </div>
    <button class="x btn btn--quiet btn--icon" aria-label="Hinweis schließen" onclick={zu}><Icon name="x" size={16} /></button>
    <div class="a">
      {#if h.art === "pause"}
        <button class="btn btn--s btn--primary org-primary" onclick={zu}>Pause machen</button>
        <button class="btn btn--s" onclick={() => sitzung.laenger(5)}>Noch 5 Min. lernen</button>
        <button class="btn btn--s btn--quiet" onclick={() => sitzung.weiter()}>Überspringen</button>
      {:else if h.art === "weiter"}
        <button class="btn btn--s btn--primary org-primary" onclick={() => sitzung.weiter()}><Icon name="play" size={13} fill />Weiter lernen</button>
        <button class="btn btn--s btn--quiet" onclick={() => sitzung.beenden()}>Für heute Schluss</button>
      {:else if h.art === "still"}
        <button class="btn btn--s btn--primary org-primary" onclick={() => sitzung.fortsetzen()}><Icon name="play" size={13} fill />Bin da, weiter</button>
        <button class="btn btn--s btn--quiet" onclick={() => sitzung.beenden()}>Beenden</button>
      {:else if h.art === "weg"}
        {#if l?.ziel.pfad}<a class="btn btn--s btn--primary org-primary" href={"#" + l.ziel.pfad}>Zurück zum Lernen</a>{/if}
        <button class="btn btn--s" onclick={() => sitzung.freiWeiter()}>Ich lerne woanders weiter</button>
        <button class="btn btn--s btn--quiet" onclick={() => sitzung.beenden()}>Beenden</button>
      {:else}
        <button class="btn btn--s" onclick={zu}>Okay</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .lh { position: fixed; z-index: 80; right: 20px; bottom: 20px; width: min(400px, calc(100vw - 24px)); display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 4px 12px; align-items: start; padding: 14px;
    border-radius: 18px; border: 1px solid rgba(142, 124, 255, .5); background: #141E33; box-shadow: 0 24px 60px -20px rgba(0, 0, 0, .8), 0 0 0 1px rgba(255, 255, 255, .03) inset; }
  .lh.ruhe { border-color: rgba(79, 199, 212, .55); }
  .ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: rgba(142, 124, 255, .2); color: #C9BFFF; }
  .ruhe .ic { background: rgba(79, 199, 212, .18); color: #7FDCE6; }
  .t { display: grid; gap: 2px; line-height: 1.35; padding-top: 1px; }
  .t b { color: var(--text); font-weight: 600; }
  .t span { color: var(--text-2); font-size: .9rem; }
  .t b .uhr { color: #7FDCE6; font-size: inherit; margin-left: 8px; }
  .x { margin: -6px -6px 0 0; }
  .a { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  @media (max-width: 900px) { .lh { right: 12px; left: 12px; width: auto; bottom: calc(68px + env(safe-area-inset-bottom)); } .a > :global(*) { flex: 1 1 auto; justify-content: center; } }
</style>
