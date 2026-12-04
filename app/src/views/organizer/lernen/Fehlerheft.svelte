<script lang="ts">
  // Fehlerheft: jede falsche (oder nur mit Hilfe gelöste) Antwort mit Lösung und Erklärung – nach Zeitraum und Thema durchgehen,
  // einordnen, eine Notiz dazuschreiben und gezielt noch einmal abfragen. Behoben ist ein Fehler, sobald die Frage wieder richtig beantwortet ist.
  import Icon from "../../../components/Icon.svelte";
  import FrageKarte from "../../../components/lernen/FrageKarte.svelte";
  import Baustein from "../../../components/lernen/Baustein.svelte";
  import { FEHLER_ART, lernen, type Fehler, type FehlerArt } from "../../../lib/lernen/lernen.svelte";
  import { antwortText, loesungText, type Antwort } from "../../../lib/lernen/pruefen";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { lies, merk } from "../../../lib/speicher";
  import { inSicht } from "../../../lib/lernen/chips";
  import { relativTag, tagKey, tagKurz } from "../../../lib/organizer/zeit";
  import { KURSE, type KursId } from "../../../lib/lernen/typen";

  let { kurs: kid }: { kurs: KursId | null } = $props();
  const kopfVon = (id: KursId) => KURSE.find((k) => k.id === id)!;
  type Zeitraum = "gestern" | "woche" | "alle";
  let zeitraum = $state<Zeitraum>(lies<Zeitraum>("lern:fehler-zeit", "alle")), status = $state<"offen" | "behoben">("offen"), thema = $state<string | null>(null);
  let auf = $state<string | null>(null), probe = $state<string | null>(null), zeige = $state(40);

  // Einträge mit ihrer Frage; Fragen, die es im Kurs nicht mehr gibt, fallen heraus
  const alle = $derived(lernen.fehlerListe.map((f) => ({ f, x: lernen.frageZu(f.schluessel, f.antwort?.seed) })).filter((e): e is { f: Fehler; x: NonNullable<ReturnType<typeof lernen.frageZu>> } => !!e.x && (!kid || e.x.kurs.id === kid)));
  const offen = $derived(alle.filter((e) => !e.f.behoben)), behoben = $derived(alle.filter((e) => !!e.f.behoben));
  const letzter = $derived.by(() => { const l = lernen.fehlerVomLetztenTag; if (!l) return null; const schl = new Set(l.liste.map((f) => f.schluessel)), n = offen.filter((e) => schl.has(e.f.schluessel)).length; return n ? { tag: l.tag, schl, n } : null; });
  const woche = $derived(new Date(lernen.heute() + "T00:00:00").getTime() - 6 * 864e5);
  const imZeitraum = (e: { f: Fehler }) => (zeitraum === "gestern" ? !!letzter?.schl.has(e.f.schluessel) : zeitraum === "woche" ? Date.parse(e.f.zuletzt) >= woche : true);
  // Themen: wo die meisten offenen Fehler liegen
  const themen = $derived.by(() => {
    const m = new Map<string, { kid: KursId; lid: string; titel: string; n: number }>();
    for (const e of offen.filter(imZeitraum)) { const k = `${e.x.kurs.id}/${e.x.lektion.id}`, t = m.get(k) ?? { kid: e.x.kurs.id, lid: e.x.lektion.id, titel: e.x.lektion.titel, n: 0 }; t.n++; m.set(k, t); }
    return [...m.values()].sort((a, b) => b.n - a.n);
  });
  const liste = $derived((status === "offen" ? offen.filter(imZeitraum) : behoben).filter((e) => !thema || e.x.lektion.id === thema));
  $effect(() => { zeitraum; status; thema; kid; zeige = 40; });
  $effect(() => { if (thema && !themen.some((t) => t.lid === thema)) thema = null; });
  const hoch = $derived(Math.max(1, ...themen.map((t) => t.n)));
  const abfrageLink = $derived(`#/o/lernen/abfrage/fehler/${kid ?? "alle"}/${thema ? "l-" + thema : zeitraum}`);
  const tagName = (tag: string) => { const r = relativTag(tag); return r === "gestern" ? "Gestern" : tagKurz(tag + "T12:00:00"); };
  const wann = (iso: string) => { const r = relativTag(tagKey(iso)); return r === "heute" || r === "gestern" ? r : tagKurz(iso); };

  function nochmal(e: { f: Fehler; x: { kurs: { id: KursId } } }, anteil: number, a: Antwort, hilfe: number) {
    lernen.antwort(kopfVon(e.x.kurs.id), e.f.schluessel, anteil, { antwort: a, hilfe, seed: e.f.antwort?.seed });
    probe = null;
  }
  let notiz = $state("");
  function oeffne(e: { f: Fehler }) { probe = null; if (auf === e.f.schluessel) { auf = null; return; } auf = e.f.schluessel; notiz = e.f.notiz ?? ""; }
  const artWahl = (f: Fehler, a: FehlerArt) => lernen.fehlerNotiz(f, { art: f.art === a ? null : a });
</script>

<div class="fh" style="--f: {kid ? kopfVon(kid).farbe : '#F27A6A'}">
  <a class="zurueck" href={kid ? "#/o/lernen/" + kid : "#/o/lernen"}><Icon name="left" size={15} />{kid ? kopfVon(kid).titel : "Lernen"}</a>
  <header class="kopf card">
    <span class="ic"><Icon name="heft" size={24} /></span>
    <div class="kt">
      <small>Fehlerheft{kid ? " · " + kopfVon(kid).titel : " · alle Fächer"}</small>
      <h1>{offen.length} {offen.length === 1 ? "offener Fehler" : "offene Fehler"}</h1>
      <p class="muted">{behoben.length} behoben{letzter ? ` · ${letzter.n} vom letzten Lerntag (${tagName(letzter.tag)})` : ""}. Was du falsch oder nur mit Hilfe beantwortest, steht hier, bis du es wieder richtig beantwortest.</p>
    </div>
  </header>

  <div class="chips" role="group" aria-label="Fach">
    <a class:on={!kid} href="#/o/lernen/fehler">Alle</a>
    {#each KURSE.filter((k) => lernen.kurse[k.id]) as k (k.id)}{@const n = lernen.fehlerOffen.filter((f) => f.schluessel.replace(/^gen:/, "").startsWith(k.id + "/")).length}
      <a class:on={kid === k.id} use:inSicht={kid === k.id} style="--f: {k.farbe}" href={"#/o/lernen/fehler/" + k.id}>{k.titel}<span class="num">{n}</span></a>{/each}
  </div>

  <div class="leiste">
    <div class="seg" role="group" aria-label="Zeitraum">
      <button class:on={status === "offen" && zeitraum === "gestern"} disabled={!letzter} onclick={() => { status = "offen"; zeitraum = merk("lern:fehler-zeit", "gestern"); }}>{letzter ? tagName(letzter.tag) : "Gestern"}{#if letzter}<span class="num">{letzter.n}</span>{/if}</button>
      <button class:on={status === "offen" && zeitraum === "woche"} onclick={() => { status = "offen"; zeitraum = merk("lern:fehler-zeit", "woche"); }}>7 Tage</button>
      <button class:on={status === "offen" && zeitraum === "alle"} onclick={() => { status = "offen"; zeitraum = merk("lern:fehler-zeit", "alle"); }}>Alle offenen</button>
      <button class:on={status === "behoben"} onclick={() => (status = "behoben")}>Behoben<span class="num">{behoben.length}</span></button>
    </div>
    {#if status === "offen" && liste.length}<a class="btn btn--primary org-primary" href={abfrageLink}><Icon name="play" size={14} fill />{liste.length === 1 ? "Diesen Fehler abfragen" : `Diese ${Math.min(40, liste.length)} abfragen`}</a>{/if}
  </div>

  {#if status === "offen" && themen.length > 1}
    <section class="themen card">
      <b>Wo es hakt</b>
      <ul>
        {#each themen.slice(0, 6) as t (t.kid + t.lid)}
          <li><button class:on={thema === t.lid} aria-pressed={thema === t.lid} style="--f: {kopfVon(t.kid).farbe}; --w: {t.n / hoch}" onclick={() => (thema = thema === t.lid ? null : t.lid)}>
            <span class="tt">{@html mdZeile(t.titel)}</span><span class="num">{t.n}</span><i></i>
          </button></li>
        {/each}
      </ul>
      {#if thema}<button class="btn btn--quiet btn--s" onclick={() => (thema = null)}><Icon name="x" size={13} />Alle Themen zeigen</button>{/if}
    </section>
  {/if}

  {#if !lernen.geladen && !alle.length}<div class="empty"><b>Lädt …</b></div>
  {:else if !liste.length}
    <div class="empty">
      <Icon name="check" size={28} />
      {#if status === "behoben"}<b>Noch nichts behoben</b><span>Sobald du eine Frage aus dem Fehlerheft wieder richtig beantwortest, steht sie hier.</span>
      {:else if !offen.length}<b>Keine offenen Fehler</b><span>Hier landet automatisch alles, was du in einer Abfrage falsch oder nur mit Hilfe beantwortest.</span>
      {:else}<b>In diesem Zeitraum ist nichts offen</b><span>Unter „Alle offenen“ stehen noch {offen.length}.</span>{/if}
    </div>
  {:else}
    <ul class="liste">
      {#each liste.slice(0, zeige) as e (e.f.schluessel)}
        {@const da = auf === e.f.schluessel}
        {@const farbe = kopfVon(e.x.kurs.id).farbe}
        <li class="card" class:auf={da} class:fertig={!!e.f.behoben} style="--f: {farbe}">
          <button class="zeile" aria-expanded={da} onclick={() => oeffne(e)}>
            <span class="pkt" aria-hidden="true">{#if e.f.behoben}<Icon name="check" size={11} />{/if}</span>
            <span class="zt">
              <span class="fr md">{@html mdZeile(e.x.frage.frage.replace(/\n+/g, " "))}</span>
              <small>{kid ? "" : kopfVon(e.x.kurs.id).titel + " · "}{@html mdZeile(e.x.lektion.titel)}</small>
              <small class="meta"><span class="num">{e.f.anzahl}×</span> falsch · {e.f.behoben ? `behoben ${wann(e.f.behoben)}` : `zuletzt ${wann(e.f.zuletzt)}`}{#if e.f.antwort?.hilfe}<em>mit Hilfe</em>{/if}{#if e.f.art}<em>{FEHLER_ART[e.f.art]}</em>{/if}{#if e.f.notiz}<em>Notiz</em>{/if}</small>
            </span>
            <Icon name="down" size={15} />
          </button>
          {#if da}
            <div class="innen">
              {#if probe === e.f.schluessel}
                <div class="probe"><FrageKarte frage={e.x.frage} seed={e.f.anzahl + 3} lektion={e.x.lektion} kurs={e.x.kurs.id} onfertig={(anteil, a, hilfe) => nochmal(e, anteil, a, hilfe)} /></div>
              {:else}
                <div class="md frage">{@html md(e.x.frage.frage)}</div>
                {#if e.x.frage.material?.length}<div class="material">{#each e.x.frage.material as b}<Baustein {b} {farbe} />{/each}</div>{/if}
                {@const meine = antwortText(e.x.frage, e.f.antwort)}
                {#if meine}<div class="box falsch"><small>Deine Antwort</small><div class="md">{@html mdZeile(meine)}</div></div>{/if}
                <div class="box richtig"><small>Richtig</small><div class="md">{@html e.x.frage.typ === "frei" || e.x.frage.typ === "karte" || e.x.frage.typ === "tabelle" ? md(loesungText(e.x.frage)) : mdZeile(loesungText(e.x.frage))}</div></div>
                {#if e.x.frage.erkl}<div class="md erkl">{@html md(e.x.frage.erkl)}</div>{/if}
                <div class="eigen">
                  <small>Woran lag es?</small>
                  <div class="arten" role="group" aria-label="Woran lag es?">
                    {#each Object.entries(FEHLER_ART) as [a, name] (a)}<button class:on={e.f.art === a} aria-pressed={e.f.art === a} onclick={() => artWahl(e.f, a as FehlerArt)}>{name}</button>{/each}
                  </div>
                  <textarea class="input" rows="2" maxlength="600" placeholder="Mein Merksatz: Was mache ich beim nächsten Mal anders?" bind:value={notiz} onblur={() => { if ((e.f.notiz ?? "") !== notiz.trim()) lernen.fehlerNotiz(e.f, { notiz }); }}></textarea>
                </div>
                <div class="knoepfe">
                  <button class="btn btn--primary org-primary" onclick={() => (probe = e.f.schluessel)}><Icon name="refresh" size={15} />Nochmal versuchen</button>
                  <a class="btn" href={`#/o/lernen/${e.x.kurs.id}/${e.x.lektion.id}`}><Icon name="buch" size={15} />Zur Lektion</a>
                </div>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if liste.length > zeige}<button class="btn mehr" onclick={() => (zeige += 60)}>Weitere {Math.min(60, liste.length - zeige)} von {liste.length} zeigen</button>{/if}
  {/if}
</div>

<style>
  .fh { max-width: 860px; margin: 0 auto; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; align-items: center; gap: 16px; padding: 18px; border-radius: 22px; background: linear-gradient(140deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 65%); }
  .ic { width: 54px; height: 54px; flex: none; border-radius: 17px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); }
  .kt { display: grid; gap: 3px; min-width: 0; }
  .kt small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  h1 { margin: 0; font-size: 1.5rem; }
  .kt .muted { margin: 0; font-size: .88rem; }
  .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 12px -16px 0; padding: 2px 16px; }
  .chips a { flex: none; display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 13px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--text-2); text-decoration: none; font-size: .88rem; white-space: nowrap; }
  .chips a .num { color: var(--steel); font-size: .78rem; }
  .chips a.on { border-color: var(--f, #F27A6A); background: color-mix(in srgb, var(--f, #F27A6A) 20%, transparent); color: var(--text); }
  .leiste { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; }
  .seg { display: inline-flex; border: 1px solid var(--line-2); border-radius: 12px; overflow: hidden; max-width: 100%; }
  .seg button { display: inline-flex; align-items: center; gap: 6px; min-height: 42px; padding: 0 12px; border: 0; background: none; color: var(--text-2); font: inherit; font-size: .86rem; cursor: pointer; white-space: nowrap; }
  .seg button + button { border-left: 1px solid var(--line-2); }
  .seg button.on { background: color-mix(in srgb, var(--f) 18%, transparent); color: var(--text); }
  .seg button:disabled { opacity: .45; cursor: default; }
  .seg .num { color: var(--steel); font-size: .76rem; }
  .themen { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 14px 16px; border-radius: 18px; margin-top: 12px; }
  .themen > b { font-size: .76rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--steel); }
  .themen ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .themen li { min-width: 0; }
  .themen li button { position: relative; width: 100%; display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 6px 10px; border-radius: 10px; border: 1px solid transparent; background: none; color: var(--text-2); font: inherit; font-size: .9rem; text-align: left; cursor: pointer; overflow: hidden; }
  .themen li button i { position: absolute; inset: 0 auto 0 0; width: calc(var(--w) * 100%); background: color-mix(in srgb, var(--f) 16%, transparent); border-radius: 10px; z-index: 0; transition: width .5s var(--ease); }
  .themen li button > span { position: relative; z-index: 1; }
  .themen .tt { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .themen .num { color: var(--text); font-weight: 600; }
  .themen li button.on { border-color: var(--f); color: var(--text); }
  .themen > .btn { justify-self: start; }
  .liste { list-style: none; margin: 14px 0 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .liste > li { border-radius: 16px; padding: 0 14px; border-left: 3px solid color-mix(in srgb, var(--f) 70%, transparent); }
  .zeile { width: 100%; display: flex; align-items: flex-start; gap: 12px; padding: 12px 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .zeile > :global(svg) { color: var(--steel); flex: none; margin-top: 3px; transition: transform .25s ease; }
  .auf .zeile > :global(svg) { transform: rotate(180deg); }
  .pkt { width: 16px; height: 16px; margin-top: 3px; border-radius: 50%; flex: none; display: grid; place-items: center; border: 2px solid #F27A6A; color: #0A1220; }
  .fertig .pkt { border-color: var(--ok); background: var(--ok); }
  .zt { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .fr { color: var(--text); font-weight: 500; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .auf .fr { display: none; }
  .zt small { color: var(--steel); font-size: .78rem; }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
  .meta em { font-style: normal; padding: 1px 7px; border-radius: 999px; background: rgba(203, 215, 235, .08); color: var(--text-2); font-size: .72rem; }
  .innen { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 2px 0 16px 28px; }
  .md { color: var(--text-2); line-height: 1.6; overflow-wrap: anywhere; }
  .md :global(p) { margin: 0 0 .5em; } .md :global(p:last-child) { margin: 0; } .md :global(b) { color: var(--text); } .md :global(ul), .md :global(ol) { margin: .2em 0 .5em; padding-left: 1.3em; }
  .frage { color: var(--text); font-size: 1.02rem; }
  .material { display: grid; gap: 10px; font-size: .92em; }
  .box { display: grid; gap: 3px; padding: 10px 13px; border-radius: 13px; border: 1px solid; overflow-x: auto; }
  .box small { font-size: .7rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  .box .md { color: var(--text); }
  .box.falsch { border-color: rgba(242, 122, 106, .4); background: rgba(242, 122, 106, .07); } .box.falsch small { color: #F49A8C; }
  .box.richtig { border-color: rgba(76, 195, 138, .4); background: rgba(76, 195, 138, .08); } .box.richtig small { color: var(--ok); }
  .erkl { font-size: .94rem; }
  .eigen { display: grid; gap: 8px; padding-top: 4px; }
  .eigen small { color: var(--steel); font-size: .72rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  .arten { display: flex; flex-wrap: wrap; gap: 6px; }
  .arten button { min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; font-size: .86rem; cursor: pointer; }
  .arten button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--text); }
  textarea.input { font: inherit; font-size: 16px; line-height: 1.5; resize: vertical; min-height: 64px; }
  .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; }
  .probe { padding: 14px; border-radius: 16px; background: var(--bg-2); border: 1px solid var(--line); }
  .mehr { display: flex; margin: 12px auto 0; }
  @media (max-width: 640px) { .kopf { padding: 16px; gap: 12px; } h1 { font-size: 1.3rem; } .innen { padding-left: 0; } .leiste > .btn { flex: 1 1 100%; justify-content: center; } .seg { width: 100%; } .seg button { flex: 1 1 0; justify-content: center; padding: 0 6px; font-size: .82rem; } .knoepfe > :global(*) { flex: 1 1 auto; justify-content: center; } }
  @media (min-width: 901px) { .chips { margin-inline: 0; padding-inline: 0; flex-wrap: wrap; overflow: visible; } }
</style>
