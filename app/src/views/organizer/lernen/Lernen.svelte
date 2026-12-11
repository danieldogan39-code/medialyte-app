<script lang="ts">
  // Lernbereich: Übersicht → Kurs (Lernpfad) → Lektion (Erklärung) → Abfrage / Prüfungssimulation
  // dazu: Kernideen (80/20) mit Vorabend-Blatt, Vokabeln, Fehlerheft, mündliche Abfrage, Formelblatt und Notfallplan
  import "katex/dist/katex.min.css";
  import { router } from "../../../lib/router.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { KURSE, type KursId } from "../../../lib/lernen/typen";
  import Uebersicht from "./Uebersicht.svelte";
  import KursSeite from "./KursSeite.svelte";
  import LektionSeite from "./LektionSeite.svelte";
  import Abfrage from "./Abfrage.svelte";
  import Pruefung from "./Pruefung.svelte";
  import Ziel from "./Ziel.svelte";
  import Vokabeln from "./Vokabeln.svelte";
  import Fehlerheft from "./Fehlerheft.svelte";
  import Muendlich from "./Muendlich.svelte";
  import Formelblatt from "./Formelblatt.svelte";
  import Notfallplan from "./Notfallplan.svelte";
  import Kernideen from "./Kernideen.svelte";
  import Blatt from "./Blatt.svelte";
  import { lies } from "../../../lib/speicher";

  $effect(() => { lernen.laden(); lernen.alleLaden(); });
  const t = $derived(router.teile.slice(2));
  const istKurs = (x: string | undefined): x is KursId => KURSE.some((k) => k.id === x);
  // Formelblatt ohne Fach in der Adresse: das zuletzt geöffnete, sonst Mathe
  const formelKurs = (x: string | undefined): KursId => (istKurs(x) ? x : (() => { const z = lies<string>("lern:formel-kurs", "mathe"); return istKurs(z) ? z : "mathe"; })());
</script>

{#if t[0] === "abfrage"}
  {#key t.join("/")}<Abfrage art={t[1] ?? "faellig"} kurs={istKurs(t[2]) ? t[2] : null} lektion={t[3] ?? null} gen={t[4] ?? null} />{/key}
{:else if t[0] === "vokabeln"}
  {#key t[1] ?? ""}<Vokabeln kurs={istKurs(t[1]) ? t[1] : null} />{/key}
{:else if t[0] === "fehler"}
  {#key t[1] ?? ""}<Fehlerheft kurs={istKurs(t[1]) ? t[1] : null} />{/key}
{:else if t[0] === "muendlich"}
  {#key t.join("/")}<Muendlich kurs={istKurs(t[1]) ? t[1] : null} lektion={istKurs(t[1]) ? t[2] ?? null : null} />{/key}
{:else if t[0] === "formeln"}
  {#key formelKurs(t[1])}<Formelblatt kurs={formelKurs(t[1])} />{/key}
{:else if t[0] === "notfall"}
  <Notfallplan />
{:else if t[0] === "kernideen"}
  {#key t[1] ?? ""}<Kernideen kurs={istKurs(t[1]) ? t[1] : null} />{/key}
{:else if t[0] === "blatt" && istKurs(t[1])}
  {#key t[1]}<Blatt kurs={t[1]} />{/key}
{:else if t[0] === "pruefung" && istKurs(t[1])}
  {#key t.join("/")}<Pruefung kurs={t[1]} ziel={t[2] === "kurz" ? t[3] ?? null : null} />{/key}
{:else if t[0] === "ziel" && istKurs(t[1]) && t[2]}
  {#key t.join("/")}<Ziel kurs={t[1]} ziel={t[2]} />{/key}
{:else if istKurs(t[0]) && t[1]}
  {#key t[0] + t[1]}<LektionSeite kurs={t[0]} id={t[1]} />{/key}
{:else if istKurs(t[0])}
  {#key t[0]}<KursSeite kurs={t[0]} />{/key}
{:else}
  <Uebersicht />
{/if}
