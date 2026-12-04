<script lang="ts">
  // Mündliche Abfrage: Frage lesen, laut erklären, Musterlösung aufdecken – und abhaken, welche Punkte man gesagt hat.
  // Aus dem Anteil der genannten Punkte wird die Selbstbewertung (ab 80 % gewusst, ab 40 % teilweise). Der Lernstand ist derselbe wie in der normalen Abfrage.
  import Icon from "../../../components/Icon.svelte";
  import Baustein from "../../../components/lernen/Baustein.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { istMuendlich, noteAus, punkteAus, richtzeit } from "../../../lib/lernen/muendlich";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { router } from "../../../lib/router.svelte";
  import { lies, merk } from "../../../lib/speicher";
  import { inSicht } from "../../../lib/lernen/chips";
  import { WICHTIG } from "../../../lib/lernen/marken";
  import { untrack } from "svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { kursZiel } from "../../../lib/organizer/lernvorschlag";
  import { KURSE, type Frage, type Kurs, type KursId, type Lektion } from "../../../lib/lernen/typen";

  let { kurs: kid, lektion: lid }: { kurs: KursId | null; lektion: string | null } = $props();
  const kopfVon = (id: KursId) => KURSE.find((k) => k.id === id)!;
  type E = { kurs: Kurs; lektion: Lektion; frage: Extract<Frage, { typ: "frei" | "karte" }>; schluessel: string; wieder?: boolean };

  // Einstellungen der Runde (merkt sich das Gerät)
  let anzahl = $state<number>(lies("lern:mdl-anzahl", 8)), nurGelesen = $state<boolean>(lies("lern:mdl-gelesen", false)), mitKarten = $state<boolean>(lies("lern:mdl-karten", true)), nurWichtig = $state<boolean>(lies("lern:mdl-wichtig", false));
  const istWichtig = (e: E) => !!e.frage.marke?.some((m) => WICHTIG.includes(m));
  const geladen = $derived(KURSE.filter((k) => lernen.kurse[k.id]));
  const alle = $derived(geladen.flatMap((k) => { const kurs = lernen.kurse[k.id]!; return kurs.kapitel.flatMap((c) => c.lektionen.flatMap((l) => l.fragen.filter(istMuendlich).map((f) => ({ kurs, lektion: l, frage: f, schluessel: lernen.key(k.id, l.id, f.id) }) as E))); }));
  const jeKurs = $derived(geladen.map((k) => ({ k, n: alle.filter((e) => e.kurs.id === k.id).length })));
  const pool = $derived(alle.filter((e) => (!kid || e.kurs.id === kid) && (!lid || e.lektion.id === lid) && (mitKarten || e.frage.typ === "frei") && (!nurGelesen || lid || lernen.gelesen(e.kurs.id, e.lektion.id)) && (!nurWichtig || lid || istWichtig(e))));
  const wichtigZahl = $derived(alle.filter((e) => (!kid || e.kurs.id === kid) && istWichtig(e)).length);
  const lek = $derived(kid && lid && lernen.kurse[kid] ? lernen.finde(lernen.kurse[kid]!, lid)?.lektion ?? null : null);

  let liste = $state<E[]>([]), pos = $state(0), laeuft = $state(false), gewusst = $state(0), gezaehlt = $state(0), schwach = $state<E[]>([]);
  function mische<T>(a: T[]) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
  function starten(auswahl?: E[]) {
    // Fälliges und Wackeliges zuerst, dann Neues, Sicheres zuletzt
    const h = lernen.heute(), rang = (e: E) => { const s = lernen.stand[e.schluessel]; return !s ? 2 : s.faellig && s.faellig <= h ? (s.box <= 1 ? 0 : 1) : s.box <= 1 || s.falsch > s.richtig ? 1 : 3 + s.box; };
    liste = auswahl ?? mische(pool).sort((a, b) => rang(a) - rang(b)).slice(0, lid ? 40 : anzahl);
    pos = 0; gewusst = 0; gezaehlt = 0; schwach = []; laeuft = true; scrollTo({ top: 0 });
  }
  const jetzt = $derived(laeuft ? liste[pos] ?? null : null), amEnde = $derived(laeuft && pos >= liste.length);

  // eine Frage: Sprechzeit läuft, bis die Lösung aufgedeckt ist
  let offen = $state(false), haken = $state<boolean[]>([]), sek = $state(0), t0 = 0;
  const punkte = $derived(jetzt ? punkteAus(jetzt.frage.antwort) : []);
  const zaehlbar = $derived(punkte.filter((p) => !p.kopf).length), genannt = $derived(haken.filter(Boolean).length);
  $effect(() => {
    if (!jetzt) return;
    pos; untrack(() => { offen = false; haken = []; sek = 0; t0 = Date.now(); });
    const uhr = setInterval(() => { if (!untrack(() => offen)) sek = Math.round((Date.now() - t0) / 1000); }, 1000);
    return () => clearInterval(uhr);
  });
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function weiter(note: 0 | 1 | 2) {
    const e = liste[pos];
    if (!e.wieder) {
      gezaehlt++; if (note === 2) gewusst++; else schwach = [...schwach, e];
      lernen.antwort(kopfVon(e.kurs.id), e.schluessel, note / 2, { antwort: { typ: "selbst", note, ...(zaehlbar ? { genannt, von: zaehlbar } : {}) } });
    }
    // was nicht saß, kommt in derselben Runde noch einmal (zählt dann nicht)
    if (note < 2 && !e.wieder) { const l = [...liste]; l.splice(Math.min(l.length, pos + 3), 0, { ...e, wieder: true }); liste = l; }
    pos++; scrollTo({ top: 0 });
  }
  // Lernzeit läuft mit, solange gefragt wird
  let besuch = 0;
  $effect(() => { if (jetzt && !besuch) besuch = untrack(() => sitzung.betreten(kursZiel(kid, "abfrage", "Mündliche Abfrage", router.pfad, lid && /^[a-z0-9-]{1,40}$/.test(lid) ? lid : null))); else if (!jetzt && besuch) { const b = besuch; besuch = 0; untrack(() => sitzung.verlassen(b)); } });
  $effect(() => () => sitzung.verlassen(besuch));
  const start = Date.now(), minuten = () => Math.max(1, Math.round((Date.now() - start) / 60000));
</script>

<div class="mu" style="--f: {kid ? kopfVon(kid).farbe : '#B48CFF'}">
  {#if jetzt}
    {@const rz = richtzeit(jetzt.frage)}
    <div class="leiste">
      <button class="btn btn--quiet btn--icon" aria-label="Runde beenden" onclick={() => (laeuft = false)}><Icon name="x" size={18} /></button>
      <div class="fort"><i style="width:{(pos / liste.length) * 100}%"></i></div>
      <span class="num zahl">{Math.min(pos + 1, liste.length)}/{liste.length}</span>
    </div>
    <div class="rk"><small>Mündlich{jetzt.wieder ? " · nochmal" : ""}{jetzt.frage.punkte ? ` · ${jetzt.frage.punkte} Punkte` : ""}</small><a href={`#/o/lernen/${jetzt.kurs.id}/${jetzt.lektion.id}`}>{jetzt.kurs.titel} · {@html mdZeile(jetzt.lektion.titel)}</a></div>
    <div class="karte card">
      <div class="frage md">{@html md(jetzt.frage.frage)}</div>
      {#if jetzt.frage.material?.length}<div class="material">{#each jetzt.frage.material as b}<Baustein {b} farbe={kopfVon(jetzt.kurs.id).farbe} />{/each}</div>{/if}
      {#if !offen}
        <div class="sprich">
          <span class="mk"><Icon name="mikro" size={20} /></span>
          <span class="st"><b>Erkläre es laut</b><small>So, als würdest du es jemandem beibringen. Erst danach aufdecken.</small></span>
          <span class="uhr num" title="Sprechzeit">{mmss(sek)}{#if rz}<small>Klausur: etwa {rz} Min.</small>{/if}</span>
        </div>
        <button class="btn btn--primary org-primary gross" onclick={() => { offen = true; haken = punkte.map(() => false); }}>Musterlösung aufdecken</button>
      {:else if zaehlbar}
        <div class="check">
          <div class="c-kopf"><b>Was hast du gesagt?</b><span class="num">{genannt} von {zaehlbar}</span>
            <button class="btn btn--quiet btn--s" onclick={() => (haken = punkte.map((p) => !p.kopf && genannt < zaehlbar))}>{genannt < zaehlbar ? "Alle" : "Keinen"}</button></div>
          <ul>
            {#each punkte as p, i (i)}
              {#if p.kopf}<li class="kopf md">{@html mdZeile(p.md)}</li>
              {:else}<li><label class:an={haken[i]}><input type="checkbox" bind:checked={haken[i]} /><span class="md">{@html mdZeile(p.md)}</span></label></li>{/if}
            {/each}
          </ul>
          {#if jetzt.frage.erkl}<div class="erkl md">{@html md(jetzt.frage.erkl)}</div>{/if}
        </div>
        {@const note = noteAus(genannt, zaehlbar)}
        <div class="aktion">
          <span class="urteil n{note}">{note === 2 ? "Gewusst" : note === 1 ? "Teilweise" : "Noch nicht"}<small>{note === 2 ? "kommt in größerem Abstand wieder" : note === 1 ? "kommt morgen wieder" : "kommt gleich und morgen wieder"} · Sprechzeit {mmss(sek)}</small></span>
          <button class="btn btn--primary org-primary" onclick={() => weiter(note)}>Weiter <Icon name="right" size={15} /></button>
        </div>
      {:else}
        <div class="loes md">{@html md(jetzt.frage.antwort)}</div>
        {#if jetzt.frage.erkl}<div class="erkl md">{@html md(jetzt.frage.erkl)}</div>{/if}
        <p class="hinweis">Sei ehrlich zu dir – davon hängt ab, wann die Frage wiederkommt.</p>
        <div class="selbst">
          <button class="btn s0" onclick={() => weiter(0)}>Nicht gewusst</button>
          <button class="btn s1" onclick={() => weiter(1)}>Teilweise</button>
          <button class="btn s2" onclick={() => weiter(2)}>Gewusst</button>
        </div>
      {/if}
    </div>
  {:else if amEnde}
    {@const q = gezaehlt ? gewusst / gezaehlt : 0}
    <div class="ende card">
      <span class="gross-z num">{Math.round(q * 100)} %</span>
      <b>{gewusst} von {gezaehlt} gewusst · {minuten()} Min.</b>
      <p class="muted">{q >= 0.8 ? "Stark. Diese Fragen kommen erst in ein paar Tagen wieder." : "Was noch nicht saß, steht im Fehlerheft und kommt morgen wieder. Lies bei den Lektionen unten kurz nach."}</p>
      {#if schwach.length}
        <div class="nach">
          <small>Nochmal ansehen</small>
          {#each [...new Map(schwach.map((e) => [e.kurs.id + e.lektion.id, e])).values()] as e (e.kurs.id + e.lektion.id)}<a href={`#/o/lernen/${e.kurs.id}/${e.lektion.id}`}><Icon name="note" size={14} />{e.kurs.titel}: {@html mdZeile(e.lektion.titel)}</a>{/each}
        </div>
      {/if}
      <div class="ende__a">
        {#if schwach.length}<button class="btn btn--primary org-primary" onclick={() => starten([...new Map(schwach.map((e) => [e.schluessel, { ...e, wieder: false }])).values()])}><Icon name="refresh" size={15} />Die {new Set(schwach.map((e) => e.schluessel)).size === 1 ? "eine" : new Set(schwach.map((e) => e.schluessel)).size} nochmal</button>{/if}
        {#if !lid}<button class="btn" class:btn--primary={!schwach.length} class:org-primary={!schwach.length} onclick={() => starten()}>Nächste Runde</button>{/if}
        <button class="btn btn--quiet" onclick={() => (laeuft = false)}>Fertig</button>
      </div>
    </div>
  {:else}
    <a class="zurueck" href={kid ? (lid ? `#/o/lernen/${kid}/${lid}` : "#/o/lernen/" + kid) : "#/o/lernen"}><Icon name="left" size={15} />{lek ? lek.titel : kid ? kopfVon(kid).titel : "Lernen"}</a>
    <header class="kopf card">
      <span class="ic"><Icon name="mikro" size={26} /></span>
      <div class="kt">
        <small>Mündliche Abfrage{kid ? " · " + kopfVon(kid).titel : " · alle Fächer"}</small>
        <h1>{lek ? lek.titel : "Laut erklären statt nur ankreuzen"}</h1>
        <p class="muted">Frage lesen, laut antworten, Musterlösung aufdecken und abhaken, was du gesagt hast. Genau so musst du es in den Textaufgaben der Klausur können.</p>
      </div>
    </header>

    {#if !lid}
      <div class="chips" role="group" aria-label="Fach">
        <a class:on={!kid} href="#/o/lernen/muendlich">Alle</a>
        {#each jeKurs.filter((x) => x.n) as x (x.k.id)}<a class:on={kid === x.k.id} use:inSicht={kid === x.k.id} style="--f: {x.k.farbe}" href={"#/o/lernen/muendlich/" + x.k.id}>{x.k.titel}<span class="num">{x.n}</span></a>{/each}
      </div>
    {/if}

    <section class="start card">
      {#if !lid}
        <div class="wahl">
          <div class="seg" role="group" aria-label="Anzahl">
            {#each [5, 8, 12] as n (n)}<button class:on={anzahl === n} onclick={() => (anzahl = merk("lern:mdl-anzahl", n))}><b>{n} Fragen</b><small>etwa {Math.round(n * 2.5)} Min.</small></button>{/each}
          </div>
          <label class="wz"><input type="checkbox" checked={mitKarten} onchange={(e) => (mitKarten = merk("lern:mdl-karten", (e.currentTarget as HTMLInputElement).checked))}> Auch kurze Fragen (Begriffe, Definitionen)</label>
          <label class="wz"><input type="checkbox" checked={nurGelesen} onchange={(e) => (nurGelesen = merk("lern:mdl-gelesen", (e.currentTarget as HTMLInputElement).checked))}> Nur aus Lektionen, die ich schon gelesen habe</label>
          {#if wichtigZahl}<label class="wz"><input type="checkbox" checked={nurWichtig} onchange={(e) => (nurWichtig = merk("lern:mdl-wichtig", (e.currentTarget as HTMLInputElement).checked))}> Nur besonders Wichtiges: Altklausur, Unterricht, Probeklausur ({wichtigZahl})</label>{/if}
        </div>
      {/if}
      <button class="btn btn--primary org-primary gross" disabled={!pool.length} onclick={() => starten()}><Icon name="play" size={15} fill />{!geladen.length ? "Lädt …" : !pool.length ? "Dazu gibt es noch keine Fragen" : lid ? `${pool.length} ${pool.length === 1 ? "Frage" : "Fragen"} mündlich` : `${Math.min(anzahl, pool.length)} Fragen mündlich`}</button>
      <p class="muted klein">{pool.length} {pool.length === 1 ? "Frage steht" : "Fragen stehen"} zur Auswahl: Textaufgaben mit Musterlösung{mitKarten ? " und kurze Fragen" : ""}. Unsicheres und Fälliges kommt zuerst.</p>
    </section>
  {/if}
</div>

<style>
  .mu { max-width: 780px; margin: 0 auto; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; align-items: center; gap: 16px; padding: 18px; border-radius: 22px; background: linear-gradient(140deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 65%); }
  .ic { width: 56px; height: 56px; flex: none; border-radius: 18px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 22%, transparent); color: var(--f); }
  .kt { display: grid; gap: 3px; min-width: 0; }
  .kt small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .04em; }
  h1 { margin: 0; font-size: 1.4rem; line-height: 1.25; }
  .kt .muted { margin: 0; font-size: .88rem; }
  .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 12px -16px 0; padding: 2px 16px; }
  .chips a { flex: none; display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 13px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--text-2); text-decoration: none; font-size: .88rem; white-space: nowrap; }
  .chips a .num { color: var(--steel); font-size: .78rem; }
  .chips a.on { border-color: var(--f, #B48CFF); background: color-mix(in srgb, var(--f, #B48CFF) 20%, transparent); color: var(--text); }
  .start { display: grid; gap: 12px; padding: 16px; border-radius: 20px; margin-top: 12px; }
  .wahl { display: grid; gap: 8px; }
  .seg { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .seg button { display: grid; gap: 1px; padding: 9px 8px; border-radius: 13px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; cursor: pointer; min-height: 48px; }
  .seg button b { color: var(--text); font-weight: 500; font-size: .92rem; }
  .seg button small { color: var(--steel); font-size: .74rem; }
  .seg button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 16%, transparent); }
  .wz { display: flex; align-items: center; gap: 10px; color: var(--text-2); font-size: .9rem; min-height: 36px; cursor: pointer; }
  .wz input { width: 18px; height: 18px; accent-color: var(--org); flex: none; }
  .gross { justify-content: center; min-height: 48px; font-size: 1rem; }
  .klein { font-size: .84rem; margin: 0; }
  /* Runde */
  .leiste { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .fort { flex: 1; height: 8px; border-radius: 4px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .fort i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #8E7CFF, var(--f)); transition: width .5s var(--ease); }
  .zahl { color: var(--steel); font-size: .86rem; }
  .rk { display: grid; gap: 2px; margin-bottom: 10px; }
  .rk small { color: var(--f); font-weight: 700; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
  .rk a { color: var(--steel); text-decoration: none; font-size: .86rem; }
  .karte { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding: 20px; border-radius: 20px; }
  .md { color: var(--text-2); line-height: 1.6; overflow-wrap: anywhere; }
  .md :global(p) { margin: 0 0 .6em; } .md :global(p:last-child) { margin: 0; } .md :global(b) { color: var(--text); } .md :global(ul), .md :global(ol) { margin: .2em 0 .6em; padding-left: 1.3em; }
  .frage { font-size: 1.1rem; color: var(--text); }
  .material { display: grid; gap: 10px; font-size: .92em; }
  .sprich { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 16px; background: color-mix(in srgb, var(--f) 9%, var(--bg-2)); border: 1px solid color-mix(in srgb, var(--f) 30%, transparent); }
  .mk { width: 40px; height: 40px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--f); color: #0A1220; animation: puls 2.4s ease-in-out infinite; }
  @keyframes puls { 50% { box-shadow: 0 0 0 8px color-mix(in srgb, var(--f) 0%, transparent); } from, to { box-shadow: 0 0 0 0 color-mix(in srgb, var(--f) 45%, transparent); } }
  @media (prefers-reduced-motion: reduce) { .mk { animation: none; } }
  .st { flex: 1; min-width: 0; display: grid; line-height: 1.3; }
  .st b { color: var(--text); }
  .st small { color: var(--steel); font-size: .8rem; }
  .uhr { display: grid; justify-items: end; font-size: 1.25rem; font-weight: 700; color: var(--text); white-space: nowrap; }
  .uhr small { font-size: .7rem; font-weight: 500; color: var(--steel); }
  .check { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .c-kopf { display: flex; align-items: center; gap: 10px; }
  .c-kopf b { flex: 1; color: var(--text); }
  .c-kopf .num { color: var(--f); font-weight: 700; }
  .check ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .check li.kopf { padding: 8px 2px 0; color: var(--text); font-size: .92rem; }
  .check label { display: flex; align-items: flex-start; gap: 12px; padding: 11px 13px; border-radius: 13px; border: 1px solid var(--line-2); background: var(--panel); cursor: pointer; transition: border-color .2s, background .2s; }
  .check label.an { border-color: rgba(76, 195, 138, .6); background: rgba(76, 195, 138, .1); }
  .check input { width: 20px; height: 20px; margin-top: 2px; flex: none; accent-color: var(--ok); }
  .check label .md { color: var(--text); font-size: .95rem; }
  .erkl { font-size: .92rem; }
  .aktion { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .urteil { display: grid; line-height: 1.3; font-weight: 700; }
  .urteil small { font-weight: 400; color: var(--steel); font-size: .8rem; }
  .n2 { color: var(--ok); } .n1 { color: #F0CC74; } .n0 { color: #F27A6A; }
  .loes { padding: 14px 16px; border-radius: 14px; background: rgba(76, 195, 138, .08); border: 1px solid rgba(76, 195, 138, .35); color: var(--text); }
  .hinweis { margin: -4px 0 0; font-size: .8rem; color: var(--steel); }
  .selbst { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .s0 { border-color: rgba(242, 122, 106, .5); } .s1 { border-color: rgba(231, 185, 74, .5); } .s2 { border-color: rgba(76, 195, 138, .6); }
  .ende { display: grid; justify-items: center; gap: 8px; padding: 26px 18px; border-radius: 22px; text-align: center; }
  .gross-z { font-size: 3rem; font-weight: 700; color: var(--f); line-height: 1; }
  .ende p { margin: 0; max-width: 460px; }
  .nach { display: grid; gap: 6px; width: 100%; max-width: 520px; margin-top: 10px; text-align: left; }
  .nach small { color: var(--steel); font-weight: 600; font-size: .76rem; text-transform: uppercase; letter-spacing: .05em; }
  .nach a { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 12px; background: var(--bg-2); text-decoration: none; color: var(--text); font-size: .9rem; }
  .ende__a { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 10px; }
  @media (max-width: 560px) { .karte { padding: 16px; } .kopf { padding: 16px; gap: 12px; } h1 { font-size: 1.2rem; } .aktion > .btn { flex: 1 1 auto; justify-content: center; } .sprich { flex-wrap: wrap; } .uhr { flex: 1 1 100%; justify-items: start; grid-auto-flow: column; justify-content: start; align-items: baseline; gap: 10px; } }
  @media (min-width: 901px) { .chips { margin-inline: 0; padding-inline: 0; flex-wrap: wrap; overflow: visible; } }
</style>
