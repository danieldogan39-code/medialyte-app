<script lang="ts">
  // Notfallplan: Reicht die Lernzeit bis zu den Klausuren nicht für alles, zeigt er je Fach, was die meisten Klausurpunkte je Stunde bringt –
  // „Das zuerst“ und „Wenn Zeit bleibt“. Gerechnet wird immer (notfall.ts); auf Knopfdruck ordnet sich der Kalender danach.
  import Icon from "../../../components/Icon.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { BESTEHEN, KERN, RESERVE, ZIEL, type NotEintrag, type NotKurs } from "../../../lib/lernen/notfall";
  import type { KursId } from "../../../lib/lernen/typen";
  import Marke from "../../../components/lernen/Marke.svelte";
  import { wichtigIn } from "../../../lib/lernen/marken";
  import { pkt, teileVon } from "../../../lib/lernen/klausur";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { org } from "../../../lib/organizer/org.svelte";
  import { daten } from "../../../lib/daten.svelte";
  import { countdown, dauer, dm, tageBis, tagKey, wt } from "../../../lib/organizer/zeit";
  import { kernStand } from "../../../lib/lernen/zusatz";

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
  // Reicht die Zeit nicht für alle Fächer: welches zurücksteht (Vorschlag der Rechnung oder eigene Wahl)
  const hinten = $derived(kurse.filter((k) => k.hinten)), wahl = $derived(sitzung.einst.hinten);
  // Was jede Wahl bedeuten würde – das sind mehrere ganze Rechnungen. Während der Kalender umgebaut wird (dabei ändern sich die Aufgaben
  // dutzendfach), bleibt deshalb der letzte Stand stehen; neu gerechnet wird erst wieder in Ruhe.
  let optionen = $state<typeof lernen.notfallWahl>([]);
  $effect(() => { if (!laeuft && !org.plant && !lernen.planGleichtAn) optionen = lernen.notfallWahl; });
  const kurz = (t: string) => t.replace(/^Externes /, "").replace(/^Allgemeine /, "").replace(/^Internationales /, "Int. ");
  const kuerzel = (kid: string) => ({ im: "IM", bwl: "BWL", rewe: "ReWe", mathe: "Mathe" })[kid] ?? kid;
  const und = (l: string[]) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " und " + l[l.length - 1]);
  async function zurueckstellen(wert: "" | "keins" | KursId) {
    if (laeuft || wahl === wert) return; laeuft = true;
    try { if (!(await lernen.hintenWaehlen(wert))) daten.melden("Das ließ sich gerade nicht speichern", undefined, true); }
    finally { laeuft = false; }
  }
  const vor = (kid: string, kap: string) => lernen.vorgezogen.includes(`${kid}/${kap}`);
  const kapTitel = (t: string) => t.replace(/^\d+\s*[·.:–-]?\s+/, "").replace(/\s*\((Einheit|Einheiten|Modul|Module)[^)]*\)/, "");
  // vorziehen: ein Kapitel oder alle Kapitel eines Zwischenziels
  async function vorziehen(k: NotKurs, kapitel: string[], ein: boolean, bis?: string) {
    if (laeuft) return; laeuft = true;
    const vorher = new Set(hinten.map((x) => x.kid));
    try {
      if (!(await lernen.kapitelVor(k.kid, kapitel, ein, bis))) daten.melden("Das ließ sich gerade nicht speichern", undefined, true);
      else {
        // Vorziehen kostet die anderen Fächer Zeit – sagen, wenn dadurch ein Fach zurückfällt
        const neu = (lernen.notfall?.kurse ?? []).filter((x) => x.hinten && !vorher.has(x.kid));
        if (ein && neu.length) daten.melden(`Dadurch ${neu.length === 1 ? "steht" : "stehen"} jetzt ${und(neu.map((x) => x.kopf.titel))} zurück – die Lernzeit reicht nicht mehr für alle Fächer.`, undefined, true);
      }
    }
    finally { laeuft = false; }
  }
  const link = (k: NotKurs, e: NotEintrag) => (e.gelesen ? `#/o/lernen/abfrage/lektion/${k.kid}/${e.l.id}` : `#/o/lernen/${k.kid}/${e.l.id}`);
  const summe = (l: NotEintrag[]) => ({ p: l.reduce((n, e) => n + e.punkte, 0), min: l.reduce((n, e) => n + e.min, 0) });
  // Stoff, der in keinem Fach mehr in die Zeit passt
  const liegen = $derived(nf ? nf.kurse.reduce((n, k) => n + k.spaeter.length, 0) : 0);
  // 80/20: Die Kernideen jedes Fachs kommen immer zuerst (Schritt 1) – der Notfallplan ordnet danach den Rest (Schritt 2)
  const kern = $derived(kurse.filter((k) => k.kurs.kern).map((k) => ({ k, st: kernStand(k.kurs, lernen.stand) })).filter((x) => x.st.ideen.length));
  const istKern = (e: NotEintrag) => e.l.art === "kern";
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

  {#if nf && kern.length}
    <section class="kern card">
      <div class="k-kopf"><span class="k-nr num">1</span><span class="k-t"><b>Schritt 1: Kernideen zuerst</b><small>Die etwa 20 % des Stoffs, die etwa 80 % der Punkte aufschließen. Sie stehen in jedem Fach ganz vorn – vor allem, was unten folgt.</small></span></div>
      <div class="k-faecher">
        {#each kern as x (x.k.kid)}
          <a href={`#/o/lernen/kernideen/${x.k.kid}`} style="--f: {x.k.kopf.farbe}" class:ok={x.st.sitzen === x.st.ideen.length}>
            <small>{kuerzel(x.k.kid)}</small><b class="num">{x.st.sitzen}/{x.st.ideen.length}</b><span>sitzen</span>
          </a>
        {/each}
        <a class="k-alle" href="#/o/lernen/kernideen">Zu den Kernideen<Icon name="right" size={14} /></a>
      </div>
    </section>
    <div class="schritt2"><span class="k-nr num">2</span><b>Schritt 2: der Rest nach Punkten je Lernstunde</b></div>
  {/if}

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

    {#if optionen.length}
      <section class="wahl card">
        <b>Für alle Fächer reicht die Lernzeit nicht sicher – was soll zurückstehen?</b>
        <p>
          Der Plan sichert zuerst die Fächer ab, die bestehen können, mit einem Puffer bis etwa {ZIEL} Punkte – genau {Math.round(BESTEHEN * 100)} Punkte, „wenn alles sitzt“, sind kein sicheres Bestehen. Was zurücksteht, bekommt die übrige Zeit.
          {#if !wahl}Der Vorschlag stellt zurück, was am längsten bis zur Bestehensgrenze bräuchte. Wie leicht dir ein Fach fällt, weiß die Rechnung nicht – du schon.{/if}
        </p>
        <div class="opt" role="radiogroup" aria-label="Welches Fach zurücksteht">
          {#each optionen as o (o.wert)}
            {@const ein = wahl === o.wert}
            {@const plan = ein && nf ? nf : o.plan}
            {@const z = plan.kurse.filter((k) => k.hinten)}
            <button class="o" class:on={ein} role="radio" aria-checked={ein} disabled={laeuft || org.plant} onclick={() => zurueckstellen(o.wert)}>
              <span class="o-m" aria-hidden="true"></span>
              <span class="o-t">
                <b>{o.wert === "" ? `Vorschlag: ${z.length ? und(z.map((k) => kurz(k.kopf.titel))) + (z.length === 1 ? " steht" : " stehen") + " zurück" : "kein Fach steht zurück"}` : o.wert === "keins" ? "Keins zurückstellen – alle gleich behandeln" : `${kurz(plan.kurse.find((k) => k.kid === o.wert)?.kopf.titel ?? "")} zurückstellen`}</b>
                <span class="o-p">{#each [...plan.kurse].sort((x, y) => x.klausur - y.klausur) as k (k.kid)}<span class:gut={k.mitPlan >= k.max * 0.55} class:tief={k.mitPlan < k.max / 2}><small>{kuerzel(k.kid)}</small> <i class="num">{Math.round(k.mitPlan)}</i></span>{/each}</span>
              </span>
            </button>
          {/each}
        </div>
        <small class="o-l">Die Zahlen: Klausurpunkte von 100, wenn „Das zuerst“ sitzt. Ab etwa {ZIEL} ist ein Fach mit Puffer abgesichert, unter {Math.round(BESTEHEN * 100)} reicht es nicht.</small>
      </section>
    {/if}

    <details class="regel">
      <summary><Icon name="info" size={14} />So rechnet der Notfallplan<Icon name="down" size={14} /></summary>
      {#if kern.length}<p><b>Vorweg: die Kernideen.</b> Sie kommen in jedem Fach zuerst, egal wie viele Punkte je Stunde sie bringen. Sie zählen vorsichtig: Sitzt eine Kernidee, rechnet der Plan mit {Math.round(KERN * 100)} % der Klausurpunkte, die sie laut Klausurkarte aufschließt. Den Rest holen die Lektionen dahinter.</p>{/if}
      <p>An jeder Lektion hängen Klausurpunkte, die du noch nicht sicher hast. Geteilt durch die Zeit für einen Durchgang (lesen und einmal abfragen) ergibt das ihre Punkte je Stunde. Was eine Lektion voraussetzt, kommt mit.</p>
      <ol>
        <li><b>Über die Bestehensgrenze.</b> Jedes Fach, das unter {Math.round(BESTEHEN * 100)} % liegt, bekommt die Lektionen mit den meisten Punkten je Stunde, bis es die Grenze erreicht – zuerst das Fach, das dafür am wenigsten Zeit braucht. So bestehen mit der vorhandenen Zeit möglichst viele Fächer.</li>
        <li><b>Puffer.</b> Danach bekommt immer das schwächste dieser Fächer den nächsten Block, bis alle bei etwa {ZIEL} Punkten sind – genau {Math.round(BESTEHEN * 100)} Punkte, „wenn alles sitzt“, wären kein sicheres Bestehen. Ein Fach, das die Grenze auch mit der ganzen übrigen Zeit nicht schafft, steht zurück und bekommt, was danach übrig ist: Sonst fräße es den Puffer der anderen auf, ohne selbst zu bestehen. Welches Fach zurücksteht, kannst du oben selbst festlegen.</li>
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
          <p class="zeit"><b class="num">{std(k.bekommt)}</b> im Plan{#if k.bedarf > k.bekommt + 4} · für alles bräuchtest du <b class="num">{std(k.bedarf)}</b>{/if}{#if k.mitPlan < k.max / 2 && !k.hinten} · <em>das reicht noch nicht zum Bestehen – jede Stunde mehr Lernzeit hilft hier am meisten</em>{/if}</p>
          {#if k.hinten}
            <p class="hinten"><Icon name="info" size={15} /><span><b>Dieses Fach steht zurück.</b> Die Lernzeit reicht nicht für alle Fächer – der Plan sichert zuerst die anderen mit Puffer ab, dieses bekommt den Rest. Du willst es anders? Leg oben fest, welches Fach zurücksteht, zieh unten einzelne Kapitel vor – oder mach mehr Lernzeit frei.</span></p>
          {/if}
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
              <li class:vorgezogen={e.stufe === 0} class:kernidee={istKern(e)}><a href={link(k, e)}>
                <span class="nr num">{i + 1}</span>
                <span class="lt"><b>{@html mdZeile(e.l.titel)}</b><small>{#if istKern(e)}<em class="ke">Kernidee</em>{:else if e.stufe === 0}<em>vorgezogen</em>{/if}{istKern(e) ? "Schritt 1" : e.teil || kapTitel(e.kapitel)} · {e.gelesen ? `nur noch ${e.fragenOffen} ${e.fragenOffen === 1 ? "Frage" : "Fragen"} abfragen` : "neu"}{#if k.kurs.marken && wichtigIn(e.l).length}<span class="lw-m"><Marke marke={wichtigIn(e.l)} legende={k.kurs.marken} /></span>{/if}</small></span>
                <span class="lz num"><b title={istKern(e) ? "Punkte, die diese Kernidee vorsichtig gerechnet sichert (60 % ihrer Punkte laut Klausurkarte)" : undefined}>{e.punkte >= 0.05 ? `${pkt(e.punkte)} P.` : istKern(e) ? "sitzt" : "Grundlage"}</b><small>{dauer(e.min)}</small></span>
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
                  <span class="lt"><b>{@html mdZeile(e.l.titel)}</b><small>{e.teil || kapTitel(e.kapitel)}{e.gelesen ? " · schon gelesen" : ""}{#if k.kurs.marken && wichtigIn(e.l).length}<span class="lw-m"><Marke marke={wichtigIn(e.l)} legende={k.kurs.marken} /></span>{/if}</small></span>
                  <span class="lz num"><b>{istKern(e) ? "Kernidee" : `${pkt(e.punkte)} P.`}</b><small>{dauer(e.min)}</small></span>
                </a></li>
              {/each}
            </ol>
            {#if k.ohne.length}<p class="ohne">Ohne eigene Klausurpunkte (Überblick, Schulwissen): {k.ohne.map((e) => e.l.titel).join(" · ")}</p>{/if}
          </details>
        {/if}

        <details class="vorziehen">
          <summary><Icon name="star" size={13} />Kapitel vorziehen{#if k.kurs.kapitel.some((c) => vor(k.kid, c.id))}<span class="num">{k.kurs.kapitel.filter((c) => vor(k.kid, c.id)).length} vorgezogen</span>{/if}<Icon name="down" size={14} /></summary>
          <!-- die Kernideen stehen ohnehin vorn: kein eigener Schalter -->
          <p>Ein vorgezogenes Kapitel kommt als Erstes dran, egal wie viele Punkte es bringt – zum Beispiel, weil der Dozent das Thema angekündigt hat.</p>
          <div class="chips">
            {#each k.kurs.kapitel.filter((c) => c.id !== k.kurs.kern?.kapitel) as c (c.id)}{@const ein = vor(k.kid, c.id)}<button class:on={ein} aria-pressed={ein} disabled={laeuft} onclick={() => vorziehen(k, [c.id], !ein)}>{#if ein}<Icon name="check" size={12} />{/if}{kapTitel(c.titel)}</button>{/each}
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
  .wahl { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 14px 16px; border-radius: 18px; margin-top: 12px; --f: var(--n); }
  .wahl > b { color: var(--text); }
  .wahl p { margin: 0; color: var(--text-2); font-size: .88rem; line-height: 1.5; }
  .opt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .o { display: flex; align-items: flex-start; gap: 10px; width: 100%; min-height: 48px; padding: 9px 12px; border-radius: 14px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; text-align: left; cursor: pointer; touch-action: manipulation; }
  .o.on { border-color: var(--n); background: color-mix(in srgb, var(--n) 9%, transparent); }
  .o:disabled { opacity: .6; cursor: default; }
  .o-m { flex: none; width: 18px; height: 18px; margin-top: 2px; border-radius: 50%; border: 2px solid var(--line-2); }
  .o.on .o-m { border-color: var(--n); background: radial-gradient(circle, var(--n) 0 45%, transparent 50%); }
  .o-t { display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; min-width: 0; }
  .o-t b { color: var(--text); font-weight: 600; font-size: .9rem; line-height: 1.3; }
  .o-p { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .84rem; }
  .o-p small { color: var(--steel); }
  .o-p i { font-style: normal; color: var(--text); }
  .o-p .gut i { color: #4CC38A; }
  .o-p .tief i { color: var(--n); }
  .o-l { color: var(--steel); font-size: .78rem; line-height: 1.4; }
  @media (min-width: 760px) { .opt { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (hover: hover) and (pointer: fine) { .o:not(:disabled):hover { border-color: color-mix(in srgb, var(--n) 55%, var(--line-2)); } }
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
  .lw-m { display: inline-flex; margin-left: 8px; vertical-align: middle; }
  .hinten { margin: 0; display: flex; gap: 9px; align-items: flex-start; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--n) 9%, transparent); color: var(--text-2); font-size: .86rem; line-height: 1.45; }
  .hinten :global(svg) { flex: none; margin-top: 2px; color: var(--n); }
  .hinten b { color: var(--text); font-weight: 600; }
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
  .kern { --k: #FF86B5; display: grid; gap: 10px; margin-top: 12px; padding: 14px 16px; border-radius: 18px; border-color: color-mix(in srgb, var(--k) 45%, transparent); background: linear-gradient(135deg, color-mix(in srgb, var(--k) 9%, var(--panel)), var(--panel) 70%); }
  .k-kopf { display: flex; align-items: flex-start; gap: 12px; }
  .k-nr { width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center; background: #FF86B5; color: #1A0E16; font-weight: 700; font-size: .86rem; }
  .k-t { display: grid; gap: 2px; min-width: 0; }
  .k-t b { color: var(--text); }
  .k-t small { color: var(--text-2); font-size: .86rem; line-height: 1.45; }
  .k-faecher { display: flex; flex-wrap: wrap; gap: 8px; padding-left: 40px; }
  .k-faecher a { display: inline-flex; align-items: baseline; gap: 6px; min-height: 40px; padding: 8px 12px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--f, var(--line-2)) 45%, transparent); background: var(--bg-2); color: var(--text-2); text-decoration: none; font-size: .84rem; }
  .k-faecher a small { color: var(--f); font-weight: 700; font-size: .74rem; }
  .k-faecher a b { color: var(--text); font-size: 1rem; }
  .k-faecher a span { color: var(--steel); font-size: .76rem; }
  .k-faecher a.ok b { color: var(--ok); }
  .k-faecher .k-alle { align-items: center; border-color: transparent; background: none; color: #FF86B5; }
  .schritt2 { display: flex; align-items: center; gap: 12px; margin: 18px 2px 0; }
  .schritt2 .k-nr { background: var(--n); color: #1A1206; }
  .schritt2 b { color: var(--text); font-size: .98rem; }
  .lt em.ke { background: rgba(255, 134, 181, .18); color: #FF9CC3; }
  .kernidee .nr { background: #FF86B5; color: #1A0E16; }
  @media (max-width: 640px) { .k-faecher { padding-left: 0; } }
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
