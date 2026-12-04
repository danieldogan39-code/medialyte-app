<script lang="ts">
  // Einstellungen des Lerntimers: Rhythmus, Tagesziel, automatisches Mitstoppen, Ton, Erinnerung
  import Icon from "../Icon.svelte";
  import Schalter from "../Schalter.svelte";
  import { sitzung, RHYTHMEN, type LernEinst } from "../../lib/organizer/sitzung.svelte";
  import { erlaubnis, kannVormerken, ton, tonBereit, type Erlaubnis } from "../../lib/organizer/melder";

  const e = $derived(sitzung.einst);
  const setze = (x: Partial<LernEinst>) => sitzung.einstSpeichern({ ...sitzung.einst, ...x });
  const zahl = (ev: Event) => Number((ev.currentTarget as HTMLInputElement).value);
  let darf = $state<Erlaubnis>("ohne");
  $effect(() => { erlaubnis().then((r) => (darf = r)); });
  async function fragen() { darf = await erlaubnis(true); }
</script>

<section class="card blk">
  <h2><Icon name="clock" size={18} />Lerntimer</h2>
  <p class="muted klein">Der Timer wechselt zwischen Lernen und Pause, sagt dir Bescheid und schreibt mit, wie lange du wirklich gelernt hast.</p>
  <div class="seg">
    {#each RHYTHMEN as r (r.name)}
      <button type="button" class:on={e.fokus === r.fokus && e.pause === r.pause} onclick={() => setze({ fokus: r.fokus, pause: r.pause, lang: r.lang, runden: r.runden })}>{r.name}: {r.fokus} · {r.pause}</button>
    {/each}
  </div>
  <div class="reihe">
    <label class="field"><span>Lernen (Min.)</span><input class="input" type="number" inputmode="numeric" min="5" max="180" step="5" value={e.fokus} onchange={(ev) => setze({ fokus: zahl(ev) })}></label>
    <label class="field"><span>Pause (Min.)</span><input class="input" type="number" inputmode="numeric" min="1" max="60" value={e.pause} onchange={(ev) => setze({ pause: zahl(ev) })}></label>
    <label class="field"><span>Große Pause (Min.)</span><input class="input" type="number" inputmode="numeric" min="5" max="90" step="5" value={e.lang} onchange={(ev) => setze({ lang: zahl(ev) })}></label>
    <label class="field"><span>Große Pause nach … Runden</span><input class="input" type="number" inputmode="numeric" min="2" max="8" value={e.runden} onchange={(ev) => setze({ runden: zahl(ev) })}></label>
    <label class="field"><span>Tagesziel (Std.)</span><input class="input" type="number" inputmode="decimal" min="0.5" max="12" step="0.5" value={e.ziel / 60} onchange={(ev) => setze({ ziel: Math.round(zahl(ev) * 60) })}></label>
    <label class="field"><span>Erinnerung, wenn noch nicht gelernt</span><input class="input" type="time" value={e.erinnerung} onchange={(ev) => setze({ erinnerung: (ev.currentTarget as HTMLInputElement).value })}></label>
  </div>
  <div class="schalter"><span>Im Lernbereich automatisch mitstoppen<small>Lektion oder Abfrage öffnen startet den Timer. Passiert 5 Minuten nichts, hält er an.</small></span><Schalter an={e.auto} label="Automatisch mitstoppen" onchange={(v) => setze({ auto: v })} /></div>
  <div class="schalter"><span>Lernplan folgt dem Lernstand<small>Die Lerneinheiten im Kalender setzen immer dort an, wo du im Kurs stehst: Gelesenes wird abgehakt, Liegengebliebenes rückt nach, die Reihenfolge bleibt die des Kurses.</small></span><Schalter an={e.planAuto} label="Lernplan folgt dem Lernstand" onchange={(v) => setze({ planAuto: v })} /></div>
  <div class="schalter"><span>Nach der Pause von selbst weiterlaufen<small>Aus: Die nächste Runde startet erst, wenn du „Weiter“ tippst – so zählt keine Zeit, in der du noch weg bist.</small></span><Schalter an={e.weiter} label="Von selbst weiter" onchange={(v) => setze({ weiter: v })} /></div>
  <div class="schalter"><span>Ton bei Pause und Weiter</span><span class="rechts"><button class="btn btn--s btn--quiet" onclick={() => { tonBereit(); ton("pause"); }}>Anhören</button><Schalter an={e.ton} label="Ton" onchange={(v) => setze({ ton: v })} /></span></div>
  {#if darf === "offen"}
    <div class="aktion"><span class="muted klein">Benachrichtigungen sind auf diesem Gerät noch nicht erlaubt.</span><button class="btn btn--s" onclick={fragen}>Erlauben</button></div>
  {:else if darf === "nein"}
    <p class="muted klein">Benachrichtigungen sind auf diesem Gerät gesperrt. Erlaube sie in den Einstellungen des Geräts, damit Pausen auch im Hintergrund ankommen.</p>
  {/if}
  <p class="muted klein">{kannVormerken() ? "Am Handy kommen Pause, Weiter und die Erinnerung als Benachrichtigung – auch bei gesperrtem Bildschirm." : "Die Erinnerung zur festen Uhrzeit kommt in der Android-App. Hier meldet sich der Timer, solange die App offen ist."}</p>
</section>

<style>
  .blk { display: grid; gap: 12px; padding: 18px; border-radius: 18px; }
  h2 { display: flex; align-items: center; gap: 9px; font-size: 1.02rem; }
  .klein { font-size: .86rem; }
  .seg { display: flex; gap: 6px; flex-wrap: wrap; }
  .seg button { min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; cursor: pointer; }
  .seg button.on { border-color: var(--org); background: rgba(142, 124, 255, .18); color: var(--text); }
  .reihe { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .schalter { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
  .schalter > span:first-child { display: grid; gap: 2px; color: var(--text); }
  .schalter small { color: var(--steel); font-size: .8rem; line-height: 1.35; }
  .rechts { display: inline-flex; align-items: center; gap: 8px; }
  .aktion { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  @media (max-width: 520px) { .reihe { grid-template-columns: minmax(0, 1fr); } }
</style>
