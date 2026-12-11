<script lang="ts">
  // Fenster der Rechnungen (Blätter) – überall in der App, damit Kunden, Rechnungen und Angebote
  // auch aus dem Kundenmenü heraus geöffnet werden können.
  import { B } from "../../lib/rechnungen/blatt.svelte";
  import { modalZu } from "../../lib/bewegung";

  // Schließen immer mit Bewegung: erst das Fenster wegschieben, nach dem „close“ wirklich entfernen
  function zu(id: number) {
    const d = document.querySelector<HTMLDialogElement>(`[data-blatt="${id}"] dialog`);
    if (d?.open) { if (!d.dataset.zu) modalZu(d); return; }
    B.zu(id);
  }
</script>

{#each B.liste as b (b.id)}{@const K = b.komp}<div data-blatt={b.id} style="display: contents"><K {...b.props} zu={() => zu(b.id)} /></div>{/each}
