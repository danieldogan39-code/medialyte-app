<script lang="ts">
  // Lernzeit heute auf einen Blick: Tagesziel, Serie, die Woche – und der direkte Start mit dem, was als Nächstes dran ist.
  import Icon from "../Icon.svelte";
  import Ring from "./Ring.svelte";
  import { sitzung } from "../../lib/organizer/sitzung.svelte";
  import { lernen } from "../../lib/lernen/lernen.svelte";
  import { dauer, tagKey, wt, keyZuDatum } from "../../lib/organizer/zeit";

  const l = $derived(sitzung.lauf), ziel = $derived(sitzung.einst.ziel), heute = $derived(sitzung.heuteMin);
  const woche = $derived(sitzung.woche()), hoch = $derived(Math.max(ziel, ...woche.map((t) => t.min)));
  const h = $derived(tagKey(sitzung.jetzt));
  const faellig = $derived(lernen.anzahlFaellig());
  const satz = $derived(l ? (l.phase === "fokus" ? (l.halt ? "Die Sitzung ist angehalten." : `Sitzung läuft – ${l.ziel.titel}`) : l.phase === "pause" ? "Pause läuft." : "Die Pause ist vorbei – weiter geht's.")
    : heute >= ziel ? "Tagesziel geschafft. Alles Weitere ist Bonus."
    : (heute < 1 ? "Heute noch nicht gelernt." : `Noch ${dauer(Math.ceil(ziel - heute))} bis zum Tagesziel.`) + (faellig ? ` ${faellig} ${faellig === 1 ? "Wiederholung ist" : "Wiederholungen sind"} fällig.` : ""));
</script>

<section class="lk card" class:an={!!l}>
  <Ring wert={heute / ziel} size={58} dicke={6} farbe={heute >= ziel ? "#4CC38A" : "#8E7CFF"}><span class="num">{Math.min(999, Math.round((heute / ziel) * 100))}%</span></Ring>
  <div class="t">
    <small>Lernzeit heute</small>
    <b><span class="num">{dauer(Math.floor(heute))}</span> <span class="von">von {dauer(ziel)}</span></b>
    {#if sitzung.serie > 0}<span class="serie"><Icon name="flame" size={13} />{sitzung.serie} {sitzung.serie === 1 ? "Tag" : "Tage"} in Folge</span>{/if}
  </div>
  <div class="wo" aria-label="Lernzeit diese Woche">
    {#each woche as t (t.tag)}
      <span class:heute={t.tag === h} title="{wt(keyZuDatum(t.tag))}: {dauer(Math.round(t.min))}"><i style="height: {Math.max(t.min > 0 ? 8 : 3, Math.round((t.min / hoch) * 100))}%" class:voll={t.min >= ziel}></i><small>{wt(keyZuDatum(t.tag)).slice(0, 2)}</small></span>
    {/each}
  </div>
  <p class="satz">{satz}</p>
  <div class="a" class:frei={!l}>
    {#if l}
      <button class="btn btn--primary org-primary" onclick={() => (sitzung.offen = true)}><span class="num">{l.phase === "bereit" ? "+" : ""}{sitzung.uhr()}</span> · Sitzung öffnen</button>
    {:else}
      {#if faellig}<a class="btn" href="#/o/lernen/abfrage/faellig"><Icon name="refresh" size={14} />Wiederholen</a>{/if}
      <button class="btn btn--primary org-primary" onclick={() => (sitzung.offen = true)}><Icon name="play" size={14} fill />Lernen starten</button>
    {/if}
  </div>
</section>

<style>
  .lk { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 4px 16px; padding: 14px 16px; border-radius: 20px; margin-bottom: 18px;
    background: linear-gradient(115deg, rgba(142, 124, 255, .13), var(--panel) 60%); border-color: rgba(142, 124, 255, .3); }
  .lk.an { border-color: rgba(142, 124, 255, .6); }
  .lk > :global(.ring) { grid-area: 1 / 1 / span 2; } .wo { grid-area: 1 / 3 / span 2; } .a { grid-area: 1 / 4 / span 2; }
  .t { grid-area: 1 / 2; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; min-width: 0; line-height: 1.3; align-self: end; }
  .t small { flex: 1 0 100%; color: var(--steel); font-size: .76rem; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
  .serie { color: #F0B860; display: inline-flex; align-items: center; gap: 4px; font-size: .84rem; white-space: nowrap; }
  .t b { color: var(--text); font-size: 1.15rem; font-weight: 600; white-space: nowrap; }
  .von { color: var(--steel); font-weight: 400; font-size: .92rem; }
  .satz { grid-area: 2 / 2; margin: 0; color: var(--text-2); font-size: .9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; align-self: start; }
  .wo { display: grid; grid-auto-flow: column; grid-auto-columns: 14px; gap: 6px; height: 54px; align-items: end; }
  .wo span { display: grid; grid-template-rows: 1fr auto; height: 100%; justify-items: center; gap: 3px; }
  .wo i { width: 8px; align-self: end; border-radius: 4px; background: rgba(142, 124, 255, .45); transition: height .6s var(--feder-weich); }
  .wo i.voll { background: #4CC38A; }
  .wo small { color: var(--steel); font-size: .62rem; line-height: 1; }
  .wo .heute small { color: var(--text); font-weight: 700; }
  .wo .heute i { background: #8E7CFF; }
  .wo .heute i.voll { background: #4CC38A; }
  .a { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  @media (max-width: 900px) {
    .lk { grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px 14px; }
    .lk > :global(.ring) { grid-area: 1 / 1; } .wo { grid-area: 1 / 3; } .t { align-self: center; }
    .satz { grid-area: 2 / 1 / auto / -1; white-space: normal; }
    .a { grid-area: 3 / 1 / auto / -1; } .a > :global(*) { flex: 1 1 0; justify-content: center; min-width: max-content; }
  }
  @media (max-width: 360px) { .wo { display: none; } }
  /* am Computer steht der Startknopf schon in der Seitenleiste */
  @media (min-width: 901px) { .a.frei > .btn--primary { display: none; } }
</style>
