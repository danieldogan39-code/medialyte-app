<script lang="ts">
  // Notfallplan: Reicht die Lernzeit bis zu den Klausuren nicht für alles, zeigt er je Fach, was die meisten Klausurpunkte je Stunde bringt –
  // „Das zuerst“ und „Wenn Zeit bleibt“. Gerechnet wird immer (notfall.ts); auf Knopfdruck ordnet sich der Kalender danach.
  import Icon from "../../../components/Icon.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { BESTEHEN, RESERVE, ZIEL, type NotEintrag, type NotKurs } from "../../../lib/lernen/notfall";
  import { pkt, teileVon } from "../../../lib/lernen/klausur";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { org } from "../../../lib/organizer/org.svelte";
  import { daten } from "../../../lib/daten.svelte";
  import { countdown, dauer, dm, tageBis, tagKey, wt } from "../../../lib/organizer/zeit";

  const nf = $derived(lernen.notfall), an = $derived(sitzung.einst.notfall);
  const kurse = $derived(nf ? [...nf.kurse].sort((a, b) => a.klausur - b.klausur) : []);
  const std = (min: number) => (min < 60 ? `${Math.round(min)} Min.` : `${(Math.round(min / 6) / 10).toLocaleString("de-DE")} Std.`);
  const heute = $derived(tagKey(org.jetzt));
  let laeuft = $state(false), alle = $state<Record<string, boolean>>({}), quelle = $state<string | null>(null);

  async function anwenden() {
    if (laeuft) return; laeuft = true;
    try { const r = await lernen.notfallAnwenden(); if (r) daten.melden(r.geaendert || r.neu ? "Dein Kalender folgt jetzt dem Notfallplan" : "Notfallplan ist an – dein Kalender passte schon"); else daten.melden("Das ging gerade nicht – bitte gleich noch einmal versuchen", undefined, true); }
    finally { laeuft = false; }
  }
  async function aus() {
    if (laeuft) return; laeuft = true;
    try { const r = await lernen.notfallAus(); if (r) daten.melden("Zurück beim vollen Plan: alle Lektionen sind wieder gleich wichtig"); else daten.melden("Das ging gerade nicht – bitte gleich noch einmal versuchen", undefined, true); }
    finally { laeuft = false; }
  }
  const vor = (kid: string, kap: string) => lernen.vorgezogen.includes(`${kid}/${kap}`);
  const kapTitel = (t: string) => t.replace(/^\d+\s*[·.:–-]?\s+/, "").replace(/\s*\((Einheit|Einheiten|Modul|Module)[^)]*\)/, "");
  // vorziehen: ein Kapitel oder alle Kapitel eines Zwischenziels
  async function vorziehen(k: NotKurs, kapitel: string[], ein: boolean, bis?: string) {
    if (laeuft) return; laeuft = true;
    try { if (!(await lernen.kapitelVor(k.kid, kapitel, ein, bis))) daten.melden("Das ließ sich gerade nicht speichern", undefined, true); }
    finally { laeuft = false; }
  }
  const link = (k: NotKurs, e: NotEintrag) => (e.gelesen ? `#/o/lernen/abfrage/lektion/${k.kid}/${e.l.id}` : `#/o/lernen/${k.kid}/${e.l.id}`);
  const summe = (l: NotEintrag[]) => ({ p: l.reduce((n, e) => n + e.punkte, 0), min: l.reduce((n, e) => n + e.min, 0) });
  // Stoff, der in keinem Fach mehr in die Zeit passt
  const liegen = $derived(nf ? nf.kurse.reduce((n, k) => n + k.spaeter.length, 0) : 0);
</script>

<div class="np">
  <a class="zurueck" href="#/o/lernen"><Icon name="left" size={15} />Lernen</a>
  <header class="kopf card" class:gut={!!nf?.reicht}>
    <span class="ic"><Icon name="blitz" size={26} /></span>
    <div class="kt">
      <small>Notfallplan{an ? " · aktiv" : ""}</small>
      <h1>{!nf ? "Lädt …" : nf.reicht ? "Es passt noch alles vor die Klausuren" : "Es passt nicht mehr alles – das bringt die meisten Punkte"}</h1>
      {#if nf}
        <p class="muted">
          {#if nf.reicht}Für alles, was noch Punkte bringt, brauchst du etwa {std(nf.bedarf)}. Bis zur letzten Klausur hast du {std(nf.frei)} Lernzeit frei.
          {:else}Offen sind noch etwa <b>{std(nf.bedarf)}</b> Stoff. Bis zur letzten Klausur hast du <b>{std(nf.frei)}</b> Lernzeit frei – davon plane ich {std(nf.nutzbar)} für den ersten Durchgang ein, {Math.round(RESERVE * 100)} % bleiben fürs Wiederholen.{/if}
        </p>
      {/if}
    </div>
  </header>

  {#if nf}
    <div class="zahlen">
      <div class="card"><small>Lernzeit frei</small><b class="num">{std(nf.frei)}</b><span>laut Kalender bis zur letzten Klausur</span></div>
      <div class="card"><small>Für den Plan</small><b class="num">{std(nf.nutzbar)}</b><span>der Rest ist fürs Wiederholen</span></div>
      <div class="card" class:eng={!nf.reicht}><small>Stoff offen</small><b class="num">{std(nf.bedarf)}</b><span>{nf.reicht ? "passt in deine Zeit" : `${liegen} ${liegen === 1 ? "Lektion bleibt" : "Lektionen bleiben"} vorerst liegen`}</span></div>
    </div>

    <section class="schalter card" class:an>
      {#if an}
        <span><b>Der Notfallplan ist aktiv</b><small>Dein Kalender plant zuerst, was unter „Das zuerst“ steht. Alles andere kommt nur dran, wenn Zeit bleibt. „Hier geht es weiter“ folgt derselben Reihenfolge. Ändert sich dein Lernstand, ordnet sich der Plan von selbst neu.</small></span>
        <button class="btn" disabled={laeuft || org.plant} onclick={aus}>{laeuft ? "Ordnet …" : "Zurück zum vollen Plan"}</button>
      {:else if !nf.reicht}
        <span><b>Soll dein Kalender dem Notfallplan folgen?</b><small>Dann rücken die Lektionen aus „Das zuerst“ nach vorn, der Rest nach hinten – er wird nur eingeplant, wenn Zeit bleibt. Du kannst jederzeit zurück zum vollen Plan.</small></span>
        <button class="btn btn--primary org-primary" disabled={laeuft || org.plant} onclick={anwenden}><Icon name="blitz" size={15} />{laeuft ? "Ordnet …" : "Notfallplan anwenden"}</button>
      {:else}
        <span><b>Du brauchst den Notfallplan gerade nicht</b><small>Dein voller Lernplan passt in deine Lernzeit. Unten siehst du trotzdem, welche Lektionen in jedem Fach die meisten Punkte bringen.</small></span>
      {/if}
    </section>

    <details class="regel">
      <summary><Icon name="info" size={14} />So rechnet der Notfallplan<Icon name="down" size={14} /></summary>
      <p>An jeder Lektion hängen Klausurpunkte, die du noch nicht sicher hast. Geteilt durch die Zeit für einen Durchgang (lesen und einmal abfragen) ergibt das ihre Punkte je Stunde. Was eine Lektion voraussetzt, kommt mit.</p>
      <ol>
        <li><b>Über die Bestehensgrenze.</b> Unter allen Fächern, die noch unter {Math.round(BESTEHEN * 100)} % liegen, kommt immer das dran, was die meisten Punkte je Stunde bringt. Reicht die Zeit nicht für alle, kommen so möglichst viele Fächer über die Grenze.</li>
        <li><b>Puffer.</b> Danach bekommt immer das schwächste Fach den nächsten Block, bis alle bei etwa {ZIEL} Punkten sind.</li>
        <li><b>Der Rest</b> geht dorthin, wo eine Stunde die meisten Punkte bringt.</li>
      </ol>
      <p>{Math.round(RESERVE * 100)} % der Lernzeit bleiben frei: Bis eine Frage sitzt, braucht sie nach dem ersten Durchgang noch zwei bis drei kurze Wiederholungen.</p>
    </details>

    {#each kurse as k (k.kid)}
      {@const tage = tageBis(k.klausur)}
      {@const z = summe(k.zuerst)}
      {@const s = summe(k.spaeter)}
      {@const info = teileVon(k.kurs)}
      {@const ziele = (k.kurs.ziele ?? []).filter((x) => x.wann >= heute)}
      {@const zeig = alle[k.kid] ? k.zuerst : k.zuerst.slice(0, 8)}
      <section class="fach card" style="--f: {k.kopf.farbe}">
        <header>
          <div class="f-t">
            <small>Klausur {countdown(tage)} · {wt(k.klausur)}, {dm(k.klausur)}</small>
            <h2><a href={"#/o/lernen/" + k.kid}>{k.kopf.titel}</a></h2>
          </div>
          <button class="beleg" class:gesch={!k.belegt} aria-expanded={quelle === k.kid} onclick={() => (quelle = quelle === k.kid ? null : k.kid)}><Icon name={k.belegt ? "check" : "info"} size={12} />{k.belegt ? "Punkte belegt" : "Punkte geschätzt"}</button>
        </header>
        {#if quelle === k.kid}<div class="quelle md">{@html md(info.quelle)}</div>{/if}

        <div class="punkte">
          <div class="p-z"><span><small>Heute sicher</small><b class="num">{pkt(k.jetzt)}</b></span><Icon name="right" size={16} /><span><small>Wenn „Das zuerst“ sitzt</small><b class="num ziel" class:knapp={k.mitPlan < k.max / 2}>{pkt(k.mitPlan)}</b></span><span class="von">von {k.max} Punkten</span></div>
          <div class="p-bar" role="img" aria-label="Heute {pkt(k.jetzt)} Punkte sicher, mit dem Plan {pkt(k.mitPlan)} von {k.max}">
            <i class="plan" style="width: {(k.mitPlan / k.max) * 100}%"></i><i class="jetzt" style="width: {(k.jetzt / k.max) * 100}%"></i>
            <span class="marke" title="Bestehensgrenze"><small>{k.max / 2}</small></span>
          </div>
          <p class="zeit"><b class="num">{std(k.bekommt)}</b> im Plan{#if k.bedarf > k.bekommt + 4} · für alles bräuchtest du <b class="num">{std(k.bedarf)}</b>{/if}{#if k.mitPlan < k.max / 2} · <em>das reicht noch nicht zum Bestehen – jede Stunde mehr Lernzeit hilft hier am meisten</em>{/if}</p>
        </div>

        {#each ziele as zz (zz.id)}
          {@const drin = zz.kapitel.every((c) => vor(k.kid, c))}
          <div class="zwischen">
            <span class="z-ic"><Icon name="target" size={16} /></span>
            <span class="z-t"><b>{zz.titel}</b><small>{wt(zz.wann + "T12:00:00")}, {dm(zz.wann + "T12:00:00")} · {zz.punkte} {zz.punkte === 1 ? "Punkt" : "Punkte"}{zz.text ? " · " : ""}{#if zz.text}{@html mdZeile(zz.text)}{/if}</small></span>
            <button class="btn btn--s" class:btn--primary={!drin} class:org-primary={!drin} disabled={laeuft} onclick={() => vorziehen(k, zz.kapitel, !drin, zz.wann)} title="Die Kapitel reihen sich nach dem Termin von selbst wieder ein">{drin ? "Nicht mehr vorziehen" : "Bis dahin vorziehen"}</button>
          </div>
        {/each}

        {#if k.zuerst.length}
          <div class="liste-k"><b>Das zuerst</b><span class="num">{k.zuerst.length} {k.zuerst.length === 1 ? "Lektion" : "Lektionen"} · {std(z.min)} · {pkt(z.p)} P. offen</span></div>
          <ol class="liste">
            {#each zeig as e, i (e.l.id)}
              <li class:vorgezogen={e.stufe === 0}><a href={link(k, e)}>
                <span class="nr num">{i + 1}</span>
                <span class="lt"><b>{@html mdZeile(e.l.titel)}</b><small>{#if e.stufe === 0}<em>vorgezogen</em>{/if}{e.teil || kapTitel(e.kapitel)} · {e.gelesen ? `nur noch ${e.fragenOffen} ${e.fragenOffen === 1 ? "Frage" : "Fragen"} abfragen` : "neu"}</small></span>
                <span class="lz num"><b>{e.punkte >= 0.05 ? `${pkt(e.punkte)} P.` : "Grundlage"}</b><small>{dauer(e.min)}</small></span>
              </a></li>
            {/each}
          </ol>
          {#if k.zuerst.length > 8}<button class="btn btn--quiet btn--s mehr" onclick={() => (alle[k.kid] = !alle[k.kid])}>{alle[k.kid] ? "Weniger zeigen" : `Alle ${k.zuerst.length} zeigen`}</button>{/if}
        {:else}
          <p class="leer"><Icon name="check" size={15} />{k.spaeter.length ? "Für dieses Fach bleibt in der Zeit gerade nichts übrig – die anderen Fächer liegen weiter zurück." : "Hier ist nichts mehr offen."}</p>
        {/if}

        {#if k.spaeter.length}
          <details class="spaeter">
            <summary><b>Wenn Zeit bleibt</b><span class="num">{k.spaeter.length} {k.spaeter.length === 1 ? "Lektion" : "Lektionen"} · {std(s.min)} · {pkt(s.p)} P. offen</span><Icon name="down" size={14} /></summary>
            <ol class="liste klein">
              {#each [...k.spaeter].sort((a, b) => b.dichte - a.dichte) as e (e.l.id)}
                <li><a href={link(k, e)}>
                  <span class="lt"><b>{@html mdZeile(e.l.titel)}</b><small>{e.teil || kapTitel(e.kapitel)}{e.gelesen ? " · schon gelesen" : ""}</small></span>
                  <span class="lz num"><b>{pkt(e.punkte)} P.</b><small>{dauer(e.min)}</small></span>
                </a></li>
              {/each}
            </ol>
            {#if k.ohne.length}<p class="ohne">Ohne eigene Klausurpunkte (Überblick, Schulwissen): {k.ohne.map((e) => e.l.titel).join(" · ")}</p>{/if}
          </details>
        {/if}

        <details class="vorziehen">
          <summary><Icon name="star" size={13} />Kapitel vorziehen{#if k.kurs.kapitel.some((c) => vor(k.kid, c.id))}<span class="num">{k.kurs.kapitel.filter((c) => vor(k.kid, c.id)).length} vorgezogen</span>{/if}<Icon name="down" size={14} /></summary>
          <p>Ein vorgezogenes Kapitel kommt als Erstes dran, egal wie viele Punkte es bringt – zum Beispiel, weil der Dozent das Thema angekündigt hat.</p>
          <div class="chips">
            {#each k.kurs.kapitel as c (c.id)}{@const ein = vor(k.kid, c.id)}<button class:on={ein} aria-pressed={ein} disabled={laeuft} onclick={() => vorziehen(k, [c.id], !ein)}>{#if ein}<Icon name="check" size={12} />{/if}{kapTitel(c.titel)}</button>{/each}
          </div>
        </details>
      </section>
    {/each}

    <p class="fuss">Die Lernzeit stammt aus deinem Kalender: deine Lernzeiten bis zum Vortag jeder Klausur, Termine und Wege abgezogen, höchstens {std(org.einst.tag_max_min)} Lernen am Tag. Mehr Zeit bekommst du über die <a href="#/o/einstellungen">Einstellungen</a>. „Sicher“ heißt: nach deinen Antworten in der Abfrage – gelesen allein zählt nicht.</p>
  {:else}
    <div class="empty"><b>Lädt …</b></div>
  {/if}
</div>

<style>
  .np { max-width: 900px; margin: 0 auto; --n: #F0A93B; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; align-items: center; gap: 16px; padding: 18px; border-radius: 22px; background: linear-gradient(140deg, color-mix(in srgb, var(--n) 16%, var(--panel)), var(--panel) 65%); }
  .kopf.gut { --n: #4CC38A; }
  .ic { width: 56px; height: 56px; flex: none; border-radius: 18px; display: grid; place-items: center; background: color-mix(in srgb, var(--n) 24%, transparent); color: var(--n); }
  .kt { display: grid; gap: 4px; min-width: 0; }
  .kt small { color: color-mix(in srgb, var(--n) 75%, var(--text-2)); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  h1 { margin: 0; font-size: 1.4rem; line-height: 1.25; }
  .kt .muted { margin: 0; font-size: .9rem; line-height: 1.5; }
  .kt .muted b { color: var(--text); }
  .zahlen { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
  .zahlen > div { display: grid; gap: 2px; padding: 12px 14px; border-radius: 16px; }
  .zahlen small { color: var(--steel); font-size: .7rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  .zahlen b { font-size: 1.35rem; color: var(--text); line-height: 1.2; }
  .zahlen span { color: var(--steel); font-size: .76rem; line-height: 1.3; }
  .zahlen .eng b { color: var(--n); }
  .schalter { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 14px 16px; border-radius: 18px; margin-top: 12px; }
  .schalter.an { border-color: color-mix(in srgb, var(--n) 55%, transparent); background: color-mix(in srgb, var(--n) 7%, var(--panel)); }
  .schalter > span { display: grid; gap: 3px; min-width: 0; }
  .schalter b { color: var(--text); }
  .schalter small { color: var(--text-2); font-size: .86rem; line-height: 1.45; }
  .schalter .btn { flex: none; }
  .regel { margin: 10px 2px 0; color: var(--text-2); font-size: .86rem; line-height: 1.5; }
  .regel > summary { color: var(--steel); font-size: .86rem; }
  .regel p { margin: 4px 0 8px; }
  .regel ol { margin: 0 0 8px; padding-left: 1.3em; display: grid; gap: 4px; }
  .regel b { color: var(--text); font-weight: 600; }
  .fach { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 16px; border-radius: 20px; margin-top: 14px; border-top: 3px solid var(--f); }
  .fach > header { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .f-t { display: grid; gap: 2px; min-width: 0; }
  .f-t small { color: var(--steel); font-size: .8rem; }
  h2 { margin: 0; font-size: 1.15rem; }
  h2 a { display: inline-flex; align-items: center; min-height: 36px; color: var(--text); text-decoration: none; }
  .beleg { display: inline-flex; align-items: center; gap: 5px; flex: none; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid rgba(76, 195, 138, .45); background: rgba(76, 195, 138, .1); color: var(--ok); font: inherit; font-size: .74rem; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .beleg.gesch { border-color: rgba(231, 185, 74, .5); background: rgba(231, 185, 74, .1); color: #F0CC74; }
  .quelle { padding: 10px 12px; border-radius: 12px; background: var(--bg-2); font-size: .84rem; color: var(--text-2); line-height: 1.5; }
  .quelle :global(p) { margin: 0; }
  .punkte { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .p-z { display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
  .p-z > span { display: grid; line-height: 1.15; }
  .p-z small { color: var(--steel); font-size: .72rem; }
  .p-z b { font-size: 1.5rem; color: var(--text-2); }
  .p-z b.ziel { color: var(--f); }
  .p-z b.ziel.knapp { color: var(--n); }
  .p-z > :global(svg) { color: var(--steel); margin-bottom: 6px; }
  .p-z .von { color: var(--steel); font-size: .84rem; padding-bottom: 4px; }
  .p-bar { position: relative; height: 10px; border-radius: 5px; background: rgba(203, 215, 235, .1); margin-bottom: 12px; }
  .p-bar i { position: absolute; inset: 0 auto 0 0; border-radius: 5px; transition: width .6s var(--ease); }
  .p-bar .plan { background: color-mix(in srgb, var(--f) 38%, transparent); }
  .p-bar .jetzt { background: var(--f); }
  .marke { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; background: var(--text-2); border-radius: 1px; }
  .marke small { position: absolute; top: 15px; left: 50%; transform: translateX(-50%); font-size: .66rem; color: var(--steel); }
  .zeit { margin: 0; color: var(--text-2); font-size: .88rem; line-height: 1.45; }
  .zeit b { color: var(--text); }
  .zeit em { font-style: normal; color: var(--n); }
  .zwischen { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; border: 1px dashed color-mix(in srgb, var(--f) 55%, transparent); background: color-mix(in srgb, var(--f) 6%, transparent); }
  .z-ic { width: 32px; height: 32px; flex: none; border-radius: 10px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--f); }
  .z-t { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .z-t b { color: var(--text); font-size: .95rem; }
  .z-t small { color: var(--text-2); font-size: .8rem; line-height: 1.4; }
  .liste-k { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .liste-k b { color: var(--text); font-size: 1rem; }
  .liste-k span, summary span { color: var(--steel); font-size: .8rem; }
  .liste { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .liste a { display: flex; align-items: center; gap: 12px; min-height: 50px; padding: 8px 10px; border-radius: 12px; background: var(--bg-2); color: inherit; text-decoration: none; }
  .liste.klein a { min-height: 44px; background: none; border: 1px solid var(--line); }
  .nr { width: 26px; height: 26px; flex: none; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); font-size: .8rem; font-weight: 700; }
  .vorgezogen .nr { background: var(--f); color: #0A1220; }
  .lt { flex: 1; min-width: 0; display: grid; line-height: 1.3; }
  .lt b { color: var(--text); font-weight: 500; font-size: .94rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lt small { color: var(--steel); font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lt em { font-style: normal; margin-right: 6px; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); font-size: .68rem; font-weight: 600; }
  .lz { display: grid; justify-items: end; flex: none; line-height: 1.25; }
  .lz b { color: var(--f); font-size: .9rem; }
  .lz small { color: var(--steel); font-size: .74rem; }
  .mehr { justify-self: start; }
  .leer { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--text-2); font-size: .9rem; }
  details > summary { display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; list-style: none; color: var(--text-2); font-size: .9rem; }
  details > summary::-webkit-details-marker { display: none; }
  details > summary b { color: var(--text); }
  details > summary > :global(svg:last-child) { margin-left: auto; color: var(--steel); transition: transform .25s ease; }
  details[open] > summary > :global(svg:last-child) { transform: rotate(180deg); }
  .spaeter, .vorziehen { border-top: 1px solid var(--line); padding-top: 4px; }
  .spaeter .liste { margin-top: 6px; }
  .ohne { margin: 8px 0 0; color: var(--steel); font-size: .8rem; line-height: 1.45; }
  .vorziehen p { margin: 2px 0 8px; color: var(--steel); font-size: .82rem; line-height: 1.45; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips button { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; font-size: .84rem; cursor: pointer; }
  .chips button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--text); }
  .fuss { margin: 16px 2px 0; color: var(--steel); font-size: .8rem; line-height: 1.5; }
  .fuss a { display: inline-block; padding: 8px 0; margin: -8px 0; color: var(--text-2); }
  @media (hover: hover) and (pointer: fine) { .liste a:hover { background: rgba(203, 215, 235, .07); } h2 a:hover { text-decoration: underline; } }
  @media (max-width: 640px) {
    .kopf { padding: 16px; gap: 12px; align-items: flex-start; } .ic { width: 46px; height: 46px; border-radius: 15px; } h1 { font-size: 1.18rem; }
    .zahlen { gap: 6px; } .zahlen > div { padding: 10px; } .zahlen b { font-size: 1.1rem; } .zahlen span { display: none; }
    .schalter { flex-direction: column; align-items: stretch; } .schalter .btn { justify-content: center; }
    .fach { padding: 14px; } .zwischen { flex-wrap: wrap; } .zwischen .btn { flex: 1 1 100%; justify-content: center; }
    .p-z b { font-size: 1.3rem; }
  }
</style>
