<script lang="ts">
  // Auswertung der Lernzeit: heute, diese Woche (mit Vergleich), Serie, Trefferquote, Verteilung auf die Fächer, letzte Sitzungen
  import Icon from "../Icon.svelte";
  import { sitzung } from "../../lib/organizer/sitzung.svelte";
  import { org } from "../../lib/organizer/org.svelte";
  import { KURSE } from "../../lib/lernen/typen";
  import { dauer, tagKey, wt, keyZuDatum, wochenBeginn, relativTag, uhr } from "../../lib/organizer/zeit";

  import { lies, merk } from "../../lib/speicher";
  // klappbar: auf der Lernen-Startseite zunächst nur eine Zeile, Details auf Tipp (die Wahl merkt sich das Gerät)
  let { klappbar = false }: { klappbar?: boolean } = $props();
  let auf = $state(lies("lern:statistik-auf", false));
  const zeigen = $derived(!klappbar || auf);
  const ziel = $derived(sitzung.einst.ziel), h = $derived(tagKey(sitzung.jetzt));
  const woche = $derived(sitzung.woche()), letzte = $derived(sitzung.woche(-1));
  const sum = $derived(woche.reduce((n, t) => n + t.min, 0)), sumAlt = $derived(letzte.reduce((n, t) => n + t.min, 0));
  const hoch = $derived(Math.max(ziel, ...woche.map((t) => t.min)));
  const faecher = $derived(sitzung.jeFach(tagKey(wochenBeginn(sitzung.jetzt))));
  const fragen = $derived(faecher.reduce((n, f) => n + f.fragen, 0)), richtig = $derived(faecher.reduce((n, f) => n + f.richtig, 0));
  const name = (f: { fach_id: string | null; kurs: string | null }) => org.fach(f.fach_id)?.name ?? KURSE.find((k) => k.id === f.kurs)?.titel ?? "Ohne Fach";
  const farbe = (f: { fach_id: string | null; kurs: string | null }) => org.fach(f.fach_id)?.farbe ?? KURSE.find((k) => k.id === f.kurs)?.farbe ?? "#8B98AD";
  const maxFach = $derived(Math.max(1, ...faecher.map((f) => f.min)));
  const zuletzt = $derived(sitzung.zeiten.slice(0, 6));
  const ART: Record<string, string> = { frei: "frei gelernt", aufgabe: "Aufgabe", lesen: "gelesen", abfrage: "Abfrage", pruefung: "Simulation", arbeit: "Hausarbeit" };
</script>

<section class="ls card" class:zu={!zeigen} class:unten={klappbar}>
  <div class="kopf">
    {#if klappbar}
      <button class="klapp" aria-expanded={auf} onclick={() => (auf = merk("lern:statistik-auf", !auf))}>
        <h2><Icon name="clock" size={17} />Deine Lernzeit</h2>
        {#if !auf}<span class="kurz num">Heute {dauer(Math.floor(sitzung.heuteMin))} · Woche {dauer(Math.round(sum))}{sitzung.serie ? ` · ${sitzung.serie} ${sitzung.serie === 1 ? "Tag" : "Tage"} in Folge` : ""}</span>{/if}
        <Icon name="down" size={15} />
      </button>
    {:else}<h2><Icon name="clock" size={17} />Deine Lernzeit</h2>{/if}
    {#if !klappbar}<button class="btn btn--s" class:btn--primary={!sitzung.lauf} class:org-primary={!sitzung.lauf} onclick={() => (sitzung.offen = true)}><Icon name="play" size={13} fill />{sitzung.lauf ? "Sitzung öffnen" : "Lernen starten"}</button>{/if}
  </div>
  {#if zeigen}
  <div class="kacheln">
    <span><small>Heute</small><b class="num">{dauer(Math.floor(sitzung.heuteMin))}</b><em>Ziel {dauer(ziel)}</em></span>
    <span><small>Diese Woche</small><b class="num">{dauer(Math.round(sum))}</b><em>{sumAlt >= 1 ? `letzte Woche ${dauer(Math.round(sumAlt))}` : "erste Woche mit Timer"}</em></span>
    <span><small>Serie</small><b class="num">{sitzung.serie} {sitzung.serie === 1 ? "Tag" : "Tage"}</b><em>mit mind. 10 Min.</em></span>
    <span><small>Fragen diese Woche</small><b class="num">{fragen}</b><em>{fragen ? `${Math.round((richtig / fragen) * 100)} % sofort richtig` : "noch keine"}</em></span>
  </div>

  <div class="zwei">
    <div class="balken" style="--ziel: {(ziel / hoch) * 100}%" aria-label="Lernzeit je Tag dieser Woche">
      <i class="linie" title="Tagesziel"></i>
      {#each woche as t (t.tag)}
        <span class:heute={t.tag === h}>
          <em class="num">{t.min >= 1 ? (t.min >= 60 ? (Math.round(t.min / 6) / 10).toLocaleString("de-DE") + " h" : Math.round(t.min) + "′") : ""}</em>
          <i style="height: {Math.max(t.min > 0 ? 4 : 0, (t.min / hoch) * 100)}%" class:voll={t.min >= ziel}></i>
          <small>{wt(keyZuDatum(t.tag))}</small>
        </span>
      {/each}
    </div>
    <div class="faecher">
      {#each faecher.slice(0, 5) as f (String(f.fach_id) + f.kurs)}
        <div style="--f: {farbe(f)}"><span><b>{name(f)}</b><em class="num">{dauer(Math.round(f.min))}</em></span><i><u style="width: {(f.min / maxFach) * 100}%"></u></i></div>
      {:else}
        <p class="muted klein">Diese Woche ist noch nichts mitgeschrieben. Starte den Timer oder öffne eine Lektion – die Zeit läuft dann von selbst mit.</p>
      {/each}
    </div>
  </div>

  {#if zuletzt.length}
    <details>
      <summary>Letzte Sitzungen</summary>
      <ul>
        {#each zuletzt as z (z.id)}
          <li><span class="num">{relativTag(z.start)} {uhr(z.start)}</span><b>{z.titel || "Freies Lernen"}</b><em>{ART[z.art] ?? ""}{z.fragen ? ` · ${z.richtig}/${z.fragen} richtig` : ""}</em><span class="num d">{dauer(Math.max(1, Math.round(z.sek / 60)))}</span></li>
        {/each}
      </ul>
    </details>
  {/if}
  {/if}
</section>

<style>
  .ls { display: grid; gap: 14px; padding: 16px; border-radius: 20px; margin-bottom: 18px; }
  .kopf { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .ls.zu { padding-block: 10px; }
  .ls.unten { margin-top: 22px; }
  .klapp { flex: 1; min-width: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; padding: 4px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .klapp > :global(svg:last-child) { margin-left: auto; color: var(--steel); transition: transform .25s ease; }
  .klapp[aria-expanded="true"] > :global(svg:last-child) { transform: rotate(180deg); }
  .kurz { color: var(--text-2); font-size: .86rem; }
  h2 { display: flex; align-items: center; gap: 8px; font-size: 1.02rem; }
  .kacheln { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .kacheln span { display: grid; gap: 1px; padding: 10px 12px; border-radius: 14px; background: var(--panel-2); min-width: 0; }
  .kacheln small { color: var(--steel); font-size: .74rem; }
  .kacheln b { color: var(--text); font-size: 1.08rem; font-weight: 600; white-space: nowrap; }
  .kacheln em { color: var(--steel); font-style: normal; font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .zwei { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 22px; align-items: end; }
  .balken { position: relative; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; height: 150px; align-items: end; padding-top: 18px; }
  .balken > span { display: grid; grid-template-rows: auto 1fr auto; height: 100%; justify-items: center; gap: 4px; min-width: 0; }
  .balken > span i { width: min(100%, 26px); align-self: end; border-radius: 7px 7px 3px 3px; background: rgba(142, 124, 255, .5); transition: height .7s var(--feder-weich); }
  .balken > span i.voll { background: #4CC38A; }
  .balken .heute i { background: #8E7CFF; } .balken .heute i.voll { background: #4CC38A; }
  .balken em { font-style: normal; font-size: .7rem; color: var(--text-2); min-height: 1em; white-space: nowrap; }
  .balken small { color: var(--steel); font-size: .74rem; }
  .balken .heute small { color: var(--text); font-weight: 700; }
  .linie { position: absolute; left: 0; right: 0; bottom: calc(20px + (100% - 58px) * var(--ziel) / 100%); border-top: 1px dashed rgba(203, 215, 235, .28); pointer-events: none; }
  .faecher { display: grid; gap: 10px; align-content: end; }
  .faecher div { display: grid; gap: 5px; }
  .faecher span { display: flex; justify-content: space-between; gap: 10px; font-size: .88rem; }
  .faecher b { color: var(--text); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .faecher em { color: var(--text-2); font-style: normal; white-space: nowrap; }
  .faecher i { display: block; height: 7px; border-radius: 6px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .faecher u { display: block; height: 100%; border-radius: 6px; background: var(--f); transition: width .7s var(--feder-weich); }
  .klein { font-size: .86rem; }
  details summary { cursor: pointer; color: var(--text-2); font-size: .9rem; min-height: 32px; display: flex; align-items: center; }
  ul { list-style: none; margin: 6px 0 0; padding: 0; display: grid; }
  li { display: grid; grid-template-columns: 104px minmax(0, 1fr) auto; gap: 2px 10px; padding: 8px 0; border-top: 1px solid var(--line); font-size: .88rem; align-items: baseline; }
  li > span:first-child { color: var(--steel); font-size: .8rem; grid-row: span 2; }
  li b { color: var(--text); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li em { grid-column: 2; color: var(--steel); font-style: normal; font-size: .8rem; }
  li .d { grid-column: 3; grid-row: 1 / span 2; color: var(--text-2); align-self: center; }
  @media (max-width: 760px) { .kacheln { grid-template-columns: repeat(2, minmax(0, 1fr)); } .zwei { grid-template-columns: minmax(0, 1fr); gap: 16px; } .balken { height: 130px; } li { grid-template-columns: 84px minmax(0, 1fr) auto; } }
</style>
