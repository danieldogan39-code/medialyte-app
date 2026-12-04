<script lang="ts">
  // Stand je Klausurteil: wie viel von jedem Teil der Klausur nach dem Lernstand schon sicher ist (gewichtet nach den Punkten der Klausur)
  // – und wo der nächste Punkt am wenigsten Zeit kostet. Gerechnet wird in klausur.ts; der Aufbau der Klausur steht in den Kursdaten.
  import Icon from "../Icon.svelte";
  import { lernen } from "../../lib/lernen/lernen.svelte";
  import { ertrag, klausurStand, pkt, restMinuten } from "../../lib/lernen/klausur";
  import { md, mdZeile } from "../../lib/lernen/md";
  import { dauer } from "../../lib/organizer/zeit";
  import type { Kurs, KursKopf } from "../../lib/lernen/typen";

  let { kurs, kopf }: { kurs: Kurs; kopf: KursKopf } = $props();
  const ks = $derived(klausurStand(kurs, lernen.stand));
  const ert = $derived(ertrag(kurs, lernen.stand));
  // Lektionen nach offenen Punkten je Stunde – dort ist ein Punkt am billigsten
  const guenstig = $derived([...ert.values()].map((e) => ({ e, min: restMinuten(kurs, e.l, lernen.stand) })).filter((x) => x.e.offen >= 0.05 && x.min > 0)
    .map((x) => ({ ...x, dichte: (x.e.offen / x.min) * 60, gelesen: lernen.gelesen(kurs.id, x.e.l.id) })).sort((a, b) => b.dichte - a.dichte));
  // der Teil, in dem der billigste Punkt gerade liegt
  const bester = $derived(guenstig[0]?.e.teile[0]?.id ?? null);
  let auf = $state<string | null>(null), quelle = $state(false);
  const anteil = $derived(ks.max ? ks.punkte / ks.max : 0);
</script>

<section class="kt card" style="--f: {kopf.farbe}">
  <header>
    <div class="k-t">
      <h2>Stand je Klausurteil</h2>
      <button class="beleg" class:gesch={!ks.info.sicher} aria-expanded={quelle} onclick={() => (quelle = !quelle)} title="Woher die Punkteverteilung stammt"><Icon name={ks.info.sicher ? "check" : "info"} size={12} />{ks.info.sicher ? "Punkte belegt" : "Punkte geschätzt"}</button>
    </div>
    <div class="summe">
      <b class="num">{pkt(ks.punkte)}</b><span>von {ks.max} Punkten sind nach deinem Lernstand sicher</span>
    </div>
    <div class="gesamt" role="img" aria-label="{pkt(ks.punkte)} von {ks.max} Punkten sicher, Bestehensgrenze bei der Hälfte">
      <i style="width: {anteil * 100}%"></i><span class="marke" title="Bestehensgrenze"><small>{ks.max / 2}</small></span>
    </div>
    {#if quelle}<div class="quelle md">{@html md(ks.info.quelle)}<p>So wird gerechnet: Eine Frage zählt voll, wenn du sie viermal in Folge richtig hattest, vorher anteilig. Jede Frage wiegt so viel, wie ihre Lektion in der Klausur voraussichtlich wert ist.</p></div>{/if}
  </header>

  <ul class="teile">
    {#each ks.teile as t (t.teil.id)}
      {@const da = auf === t.teil.id}
      {@const offen = t.teil.punkte - t.abgesichert}
      <li class:auf={da}>
        <button class="zeile" aria-expanded={da} onclick={() => (auf = da ? null : t.teil.id)}>
          <span class="name"><b>{t.teil.titel}</b><small class="num">{t.teil.punkte} P.{#if bester === t.teil.id}<em title="Hier liegt gerade der billigste Punkt – siehe unten"><Icon name="blitz" size={10} />billigster Punkt</em>{/if}</small></span>
          <span class="bar" aria-hidden="true"><i style="width: {t.wert * 100}%"></i></span>
          <span class="wert num">{Math.round(t.wert * 100)} %</span>
          <Icon name="down" size={14} />
        </button>
        {#if da}
          <div class="innen">
            {#if t.teil.text}<p class="text md">{@html mdZeile(t.teil.text)}</p>{/if}
            <p class="zahlen"><span><b class="num">{pkt(t.abgesichert)}</b> von {t.teil.punkte} Punkten sicher</span><span><b class="num">{t.sicher}</b> von {t.fragen} Fragen sitzen</span>{#if t.neu}<span><b class="num">{t.neu}</b> noch nie beantwortet</span>{/if}{#if t.min > 0}<span>Rest: etwa <b class="num">{dauer(Math.round(t.min / 5) * 5)}</b></span>{/if}</p>
            {#if t.lektionen.some((x) => x.offen >= 0.05)}
              <small class="ueber">Hier sind noch die meisten Punkte offen</small>
              <ol class="lek">
                {#each t.lektionen.filter((x) => x.offen >= 0.05).slice(0, 5) as x (x.l.id)}
                  {@const g = lernen.gelesen(kurs.id, x.l.id)}
                  <li><a href={g ? `#/o/lernen/abfrage/lektion/${kurs.id}/${x.l.id}` : `#/o/lernen/${kurs.id}/${x.l.id}`}>
                    <span class="lt">{@html mdZeile(x.l.titel)}</span>
                    <span class="lz num">{pkt(x.offen)} P. offen<small>{g ? "abfragen" : "neu"}</small></span>
                  </a></li>
                {/each}
              </ol>
            {:else if offen < 0.05}<p class="fertig"><Icon name="check" size={14} />Dieser Teil sitzt.</p>{/if}
            <div class="knoepfe"><a class="btn btn--primary org-primary" href={`#/o/lernen/abfrage/teil/${kurs.id}/${t.teil.id}`}><Icon name="check" size={15} />Diesen Teil abfragen</a></div>
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  {#if guenstig.length}
    <div class="billig">
      <small class="ueber"><Icon name="blitz" size={12} />Wo ein Punkt am billigsten ist</small>
      <ol>
        {#each guenstig.slice(0, 3) as x, i (x.e.l.id)}
          <li><a href={x.gelesen ? `#/o/lernen/abfrage/lektion/${kurs.id}/${x.e.l.id}` : `#/o/lernen/${kurs.id}/${x.e.l.id}`}>
            <span class="nr num">{i + 1}</span>
            <span class="bt"><b>{@html mdZeile(x.e.l.titel)}</b><small>{x.e.teile[0]?.titel ?? ""} · {x.gelesen ? `${x.e.fragenOffen} ${x.e.fragenOffen === 1 ? "Frage sitzt" : "Fragen sitzen"} noch nicht` : "noch nicht gelesen"}</small></span>
            <span class="bz num"><b>{pkt(x.e.offen)} P. offen</b><small>{x.gelesen ? "eine Runde" : "lesen und abfragen"}: {dauer(x.min)}</small></span>
          </a></li>
        {/each}
      </ol>
      <a class="mehr" href="#/o/lernen/notfall">Reicht die Zeit für alles? Zum Notfallplan<Icon name="right" size={13} /></a>
    </div>
  {/if}
</section>

<style>
  /* einspaltige Raster mit minmax(0, 1fr): lange Titel in einer Zeile dürfen die Karte nicht breiter machen */
  .kt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding: 16px; border-radius: 20px; margin-top: 14px; }
  header { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .k-t { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  h2 { margin: 0; font-size: 1.05rem; }
  .beleg { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid rgba(76, 195, 138, .45); background: rgba(76, 195, 138, .1); color: var(--ok); font: inherit; font-size: .74rem; font-weight: 600; cursor: pointer; }
  .beleg.gesch { border-color: rgba(231, 185, 74, .5); background: rgba(231, 185, 74, .1); color: #F0CC74; }
  .summe { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; color: var(--text-2); font-size: .9rem; }
  .summe b { font-size: 1.7rem; color: var(--text); line-height: 1; }
  .gesamt { position: relative; height: 10px; border-radius: 5px; background: rgba(203, 215, 235, .1); margin-bottom: 12px; }
  .gesamt i { display: block; height: 100%; border-radius: 5px; background: linear-gradient(90deg, color-mix(in srgb, var(--f) 60%, #8E7CFF), var(--f)); transition: width .6s var(--ease); min-width: 3px; }
  .marke { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; background: var(--text-2); border-radius: 1px; }
  .marke small { position: absolute; top: 15px; left: 50%; transform: translateX(-50%); font-size: .66rem; color: var(--steel); white-space: nowrap; }
  .quelle { padding: 10px 12px; border-radius: 12px; background: var(--bg-2); font-size: .84rem; color: var(--text-2); line-height: 1.5; }
  .quelle :global(p) { margin: 0 0 .5em; } .quelle :global(p:last-child) { margin: 0; color: var(--steel); }
  .teile { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .teile > li { border-radius: 14px; min-width: 0; }
  .teile > li.auf { background: var(--bg-2); }
  .zeile { width: 100%; display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(70px, 1fr) 46px 16px; align-items: center; gap: 10px; min-height: 46px; padding: 6px 10px; border: 0; border-radius: 14px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .zeile > :global(svg) { color: var(--steel); transition: transform .25s ease; }
  .auf .zeile > :global(svg) { transform: rotate(180deg); }
  .name { display: grid; min-width: 0; line-height: 1.25; }
  .name b { color: var(--text); font-weight: 500; font-size: .95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name small { display: flex; align-items: center; gap: 8px; color: var(--steel); font-size: .74rem; }
  .name em { display: inline-flex; align-items: center; gap: 3px; font-style: normal; color: #F0CC74; }
  .bar { height: 8px; border-radius: 4px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 4px; background: var(--f); transition: width .6s var(--ease); }
  .wert { text-align: right; color: var(--text); font-weight: 600; font-size: .92rem; }
  .innen { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 2px 12px 14px; }
  .text { margin: 0; color: var(--text-2); font-size: .88rem; line-height: 1.45; }
  .zahlen { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0; color: var(--steel); font-size: .82rem; }
  .zahlen b { color: var(--text); font-weight: 600; }
  .ueber { display: flex; align-items: center; gap: 6px; color: var(--steel); font-size: .7rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  .lek { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .lek a { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 40px; padding: 6px 10px; border-radius: 10px; background: var(--panel); color: var(--text); text-decoration: none; font-size: .9rem; }
  .lt { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lz { display: grid; justify-items: end; flex: none; color: var(--f); font-weight: 600; font-size: .86rem; line-height: 1.2; }
  .lz small { color: var(--steel); font-weight: 400; font-size: .7rem; }
  .fertig { display: flex; align-items: center; gap: 6px; margin: 0; color: var(--ok); font-size: .88rem; }
  .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; }
  .billig { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding-top: 12px; border-top: 1px solid var(--line); }
  .billig .ueber { color: #F0CC74; }
  .billig ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .billig li a { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 8px 10px; border-radius: 12px; background: var(--bg-2); color: inherit; text-decoration: none; }
  .nr { width: 24px; height: 24px; flex: none; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); font-size: .78rem; font-weight: 700; }
  .bt { flex: 1; min-width: 0; display: grid; line-height: 1.3; }
  .bt b { color: var(--text); font-weight: 500; font-size: .92rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bt small { color: var(--steel); font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bz { display: grid; justify-items: end; flex: none; line-height: 1.25; }
  .bz b { color: var(--f); font-size: .92rem; }
  .bz small { color: var(--steel); font-size: .74rem; }
  .mehr { display: inline-flex; align-items: center; gap: 4px; justify-self: start; min-height: 32px; color: var(--text-2); font-size: .84rem; text-decoration: none; }
  @media (hover: hover) and (pointer: fine) { .zeile:hover, .lek a:hover, .billig li a:hover { background: rgba(203, 215, 235, .06); } .mehr:hover { color: var(--text); } }
  @media (max-width: 560px) { .kt { padding: 14px; } .zeile { grid-template-columns: minmax(0, 1.4fr) minmax(54px, .8fr) 42px 14px; gap: 8px; padding: 6px 6px; } .innen { padding: 2px 8px 12px; } .knoepfe > :global(*) { flex: 1 1 auto; justify-content: center; } }
</style>
