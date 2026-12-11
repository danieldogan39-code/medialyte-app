<script lang="ts">
  // Sparte „Kernideen (80/20)“: Je Fach die etwa 20 % des Stoffs, die etwa 80 % der Klausurpunkte aufschließen.
  // Schritt 1: die Kernideen verstehen und von leicht nach schwer abfragen. Schritt 2: der übrige Stoff nach dem Notfallplan.
  // Ohne Fach: alle Fächer nach Klausurtermin. Mit Fach: Einleitung, Klausurkarte, die Kernideen mit Stand, Vertiefen, Übungsklausur.
  // Die Kernideen kommen aus einer eigenen Datei im privaten Speicher (lernen.zusatz, zusatz.ts) – fehlt sie, lässt sie sich hier einspielen.
  import Icon from "../../../components/Icon.svelte";
  import Ring from "../../../components/organizer/Ring.svelte";
  import Marke from "../../../components/lernen/Marke.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { kernStand, vertiefung, type KernStatus } from "../../../lib/lernen/zusatz";
  import { pkt } from "../../../lib/lernen/klausur";
  import { md, mdZeile } from "../../../lib/lernen/md";
  import { fachwoerter } from "../../../lib/lernen/fachwort";
  import { MARKEN, wichtigIn } from "../../../lib/lernen/marken";
  import { daten } from "../../../lib/daten.svelte";
  import { KURSE, type KursId } from "../../../lib/lernen/typen";
  import { countdown, dauer, dm, tageBis, wt } from "../../../lib/organizer/zeit";

  let { kurs: kid }: { kurs: KursId | null } = $props();
  $effect(() => { lernen.zusatzLaden(); });

  const faecher = $derived(KURSE.map((kopf) => ({ kopf, kurs: lernen.kurse[kopf.id] ?? null }))
    .sort((a, b) => lernen.klausur(a.kopf).localeCompare(lernen.klausur(b.kopf)))
    .map((x) => ({ ...x, tage: tageBis(lernen.klausur(x.kopf)), st: x.kurs?.kern ? kernStand(x.kurs, lernen.stand) : null })));
  const mit = $derived(faecher.filter((x) => x.st?.ideen.length));
  const geladen = $derived(KURSE.every((k) => lernen.kurse[k.id] || lernen.fehlt.includes(k.id)));
  const gesamt = $derived(mit.reduce((a, x) => ({ ideen: a.ideen + x.st!.ideen.length, sitzen: a.sitzen + x.st!.sitzen, wert: a.wert + x.st!.wert * x.st!.fragen, fragen: a.fragen + x.st!.fragen }), { ideen: 0, sitzen: 0, wert: 0, fragen: 0 }));
  // als Nächstes: im Fach mit der nächsten Klausur die erste Kernidee, die noch nicht sitzt
  const weiter = $derived(mit.find((x) => x.tage >= 0 && x.st!.naechste) ?? null);
  const fach = $derived(kid ? faecher.find((x) => x.kopf.id === kid) ?? null : null);

  const status = (s: KernStatus) => (s.sitzt ? "sitzt" : s.gelesen || s.wert > 0 ? `${Math.round(s.wert * 100)} % sicher` : "neu");
  const ziel = (k: KursId, s: KernStatus) => `#/o/lernen/${k}/${s.l.id}`;
  const datum = (iso: string) => `${wt(iso)}, ${dm(iso)}`;

  let spielt = $state(false);
  async function einspielen(e: Event) {
    const el = e.currentTarget as HTMLInputElement, f = el.files?.[0]; el.value = "";
    if (!f || spielt) return; spielt = true;
    try {
      const r = await lernen.zusatzEinspielen(f);
      if (r.ok) daten.melden(`${r.ideen} Kernideen für ${r.faecher} ${r.faecher === 1 ? "Fach" : "Fächer"} eingespielt`);
      else daten.melden(r.fehler, undefined, true);
    } finally { spielt = false; }
  }
  let sucht = $state(false);
  async function nachsehen() { if (sucht) return; sucht = true; try { await lernen.zusatzNeu(); } finally { sucht = false; } }
</script>

{#snippet eingang(klein: boolean)}
  <label class="btn" class:btn--s={klein} class:btn--quiet={klein} class:btn--primary={!klein} class:org-primary={!klein}>
    <Icon name="upload" size={15} />{spielt ? "Spielt ein …" : klein ? "Neue Fassung einspielen" : "Kernideen-Datei einspielen"}
    <input type="file" accept=".json,application/json" hidden disabled={spielt} onchange={einspielen} />
  </label>
{/snippet}

{#snippet schritte(aktiv: 1 | 2)}
  <ol class="schritte">
    <li class:an={aktiv === 1}>
      <span class="s-nr num">1</span>
      <span class="s-t"><b>Kernideen verstehen und abfragen</b><small>Je Idee lesen, das Beispiel selbst lösen, dann die Fragen von leicht nach schwer – bis zur Klausuraufgabe.</small></span>
    </li>
    <li class:an={aktiv === 2}>
      <span class="s-nr num">2</span>
      <span class="s-t"><b>Danach der Rest nach dem Notfallplan</b><small>Der übrige Stoff nach Klausurpunkten je Lernstunde – was am meisten bringt, kommt zuerst.</small></span>
      <a class="s-l" href="#/o/lernen/notfall">Notfallplan<Icon name="right" size={14} /></a>
    </li>
  </ol>
{/snippet}

<div class="ki" use:fachwoerter={kid ? lernen.kurse[kid]?.glossar : null} data-fw="block">
  {#if fach}
    <a class="zurueck" href="#/o/lernen/kernideen"><Icon name="left" size={15} />Alle Kernideen</a>
  {:else}
    <a class="zurueck" href="#/o/lernen"><Icon name="left" size={15} />Lernen</a>
  {/if}

  {#if !lernen.zusatz && lernen.zusatzDa !== "fehlt"}
    <div class="empty"><b>Lädt …</b></div>
  {:else if !lernen.zusatz}
    <!-- noch keine Kernideen: erklären und Datei einspielen lassen -->
    <header class="kopf card">
      <span class="ic"><Icon name="key" size={26} /></span>
      <div class="kt">
        <small>Lernmethode 80/20</small>
        <h1>Kernideen</h1>
        <p class="muted">Etwa 20 % des Stoffs bringen etwa 80 % der Klausurpunkte. Diese Kernideen lernst du zuerst – je Fach eine Handvoll Denkregeln und Rechenschemata, jede mit Beispiel, Klausuraufgabe und Fragen von leicht nach schwer.</p>
      </div>
    </header>
    <section class="leer card">
      <b>Noch keine Kernideen eingespielt</b>
      <p>Sie kommen als eigene Datei in deinen privaten Speicher. Sobald sie da ist, stehen sie hier, als erstes Kapitel in jedem Fach und ganz vorn in deinem Lernplan.</p>
      <div class="leer-a">
        {@render eingang(false)}
        <button class="btn btn--quiet" disabled={sucht} onclick={nachsehen}><Icon name="refresh" size={15} />{sucht ? "Sieht nach …" : "Erneut nachsehen"}</button>
      </div>
      {#if lernen.zusatzFehler}<p class="fehler"><Icon name="info" size={14} />Die Datei im Speicher passt nicht: {lernen.zusatzFehler}</p>{/if}
    </section>
    {@render schritte(1)}
  {:else if fach}
    {@const kopf = fach.kopf}
    {@const kurs = fach.kurs}
    {@const st = fach.st}
    {#if !kurs}
      <div class="empty"><b>{lernen.fehlt.includes(kopf.id) ? "Die Inhalte dieses Fachs werden noch vorbereitet" : "Lädt …"}</b></div>
    {:else if !st || !kurs.kern}
      <div class="empty"><b>Für {kopf.titel} sind noch keine Kernideen da</b><a class="btn" href="#/o/lernen/kernideen">Zu allen Kernideen</a></div>
    {:else}
      {@const kern = kurs.kern}
      {@const weitere = kurs.kapitel.filter((c) => kern.weitere.includes(c.id))}
      <header class="fkopf card" style="--f: {kopf.farbe}">
        <Ring wert={st.wert} size={80} dicke={7} farbe={kopf.farbe}><span class="num gross">{Math.round(st.wert * 100)}%</span></Ring>
        <div class="kt">
          <small>Kernideen (80/20) · Klausur {countdown(fach.tage)} · {datum(lernen.klausur(kopf))}</small>
          <h1>{kopf.titel}</h1>
          <p class="muted"><b>{st.sitzen} von {st.ideen.length}</b> Kernideen sitzen · {st.gelesen} gelesen · etwa {dauer(st.minuten)} Lesezeit{st.erreichbar ? ` · schließen ${pkt(st.erreichbar)} von ${pkt(st.summe)} Klausurpunkten auf` : ""}</p>
          <div class="fk-a">
            {#if st.naechste}<a class="btn btn--primary org-primary" href={ziel(kopf.id, st.naechste)}><Icon name="play" size={13} fill />Weiter mit Kernidee {st.naechste.nr}</a>{/if}
            <a class="btn" class:btn--primary={!st.naechste} class:org-primary={!st.naechste} href={`#/o/lernen/abfrage/kern/${kopf.id}`}><Icon name="check" size={15} />Abfragen leicht → schwer</a>
            <a class="btn" href={`#/o/lernen/abfrage/kern/${kopf.id}/methode`} title="Fragen aus allen Kernideen gemischt: Erst erkennst du, welche Kernidee gefragt ist, dann löst du die Aufgabe."><Icon name="wechsel" size={15} />Gemischt: Methode erkennen</a>
            <a class="btn" href={`#/o/lernen/blatt/${kopf.id}`} title="Alle Kernideen auf einer Seite zum Durchgehen am Abend vor der Klausur"><Icon name="liste" size={15} />Vorabend-Blatt</a>
            <a class="btn" href={`#/o/lernen/pruefung/${kopf.id}`} title="Probeklausur nach dem echten Bauplan, mit Uhr"><Icon name="clock" size={15} />Probeklausur</a>
          </div>
        </div>
      </header>

      {#if kern.text}<div class="text card md">{@html md(kern.text)}</div>{/if}

      {#if st.karte.length}
        <section class="karte card" style="--f: {kopf.farbe}">
          <div class="b-kopf"><h2><Icon name="target" size={16} />Klausurkarte</h2><small>Welche Kernidee welche Punkte aufschließt</small></div>
          <ul>
            {#each st.karte as x, i (i)}
              <li>
                <span class="kp num"><b>{pkt(x.e.punkte)}</b><small>P.</small></span>
                <span class="kt2">
                  <b>{@html mdZeile(x.e.titel)}</b>
                  {#if x.e.text}<small>{@html mdZeile(x.e.text)}</small>{/if}
                  {#if x.e.muster}<small class="muster"><b>Prinzip{x.e.chance ? ` · kommt ${x.e.chance === "hoch" ? "sehr wahrscheinlich" : x.e.chance === "mittel" ? "wahrscheinlich" : "vielleicht"} wieder` : ""}:</b> {@html mdZeile(x.e.muster)}</small>{/if}
                  <span class="chips">
                    {#each x.ideen as s (s.l.id)}<a class="chip" class:sitzt={s.sitzt} class:halb={!s.sitzt && (s.gelesen || s.wert > 0)} href={ziel(kopf.id, s)} title={`${s.l.titel} · ${status(s)}`}><i class="num">{s.nr}</i><span>{s.l.titel}</span></a>{/each}
                    {#if !x.ideen.length}<em>ohne eigene Kernidee – kommt im Notfallplan dran</em>{/if}
                  </span>
                </span>
                <span class="kw" title="So sicher sitzen die Kernideen dazu"><i style="width: {Math.round(x.wert * 100)}%"></i></span>
              </li>
            {/each}
          </ul>
          <p class="fuss">Zusammen {pkt(st.summe)} Punkte · {pkt(st.erreichbar)} davon schließen die Kernideen auf · nach deinen Antworten sitzen davon etwa <b class="num">{pkt(st.sicher)}</b>.</p>
        </section>
      {/if}

      <section class="ideen" style="--f: {kopf.farbe}">
        <div class="b-kopf"><h2>Die {st.ideen.length} Kernideen</h2><small>in Lernreihenfolge</small></div>
        <ol>
          {#each st.ideen as s (s.l.id)}
            {@const l = s.l}
            {@const v = vertiefung(kurs, l)}
            {@const mk = MARKEN.filter((m) => l.marken?.[m]?.length && kurs.marken?.[m])}
            {@const wm = kurs.marken ? wichtigIn(l) : []}
            <li class="idee card" class:sitzt={s.sitzt} class:dran={st.naechste?.l.id === l.id}>
              <a class="i-k" href={ziel(kopf.id, s)}>
                <span class="i-nr num">{#if s.sitzt}<Icon name="check" size={15} />{:else}{s.nr}{/if}</span>
                <span class="i-t"><b>{@html mdZeile(l.titel)}</b><small>{l.dauer_min} Min. · {l.fragen.length} Fragen{l.kern?.punkte ? ` · ≈ ${pkt(l.kern.punkte)} Klausurpunkte` : ""}{st.naechste?.l.id === l.id ? " · als Nächstes" : ""}</small></span>
                <span class="i-s num" class:ok={s.sitzt}>{status(s)}</span>
              </a>
              {#if l.kern}
                <p class="i-kurz">{@html mdZeile(l.kern.kurz)}</p>
                <p class="i-auf"><b>Schließt auf</b>{@html mdZeile(l.kern.schliesst)}</p>
              {/if}
              {#if mk.length || wm.length}
                <div class="i-mk">
                  {#each mk as m (m)}<Marke marke={[m]} legende={kurs.marken} folien={l.marken![m]} wort={kopf.id === "im" ? "S." : "Folie"} />{/each}
                  {#if wm.length}<Marke marke={wm} legende={kurs.marken} />{/if}
                </div>
              {/if}
              <div class="i-fuss">
                {#if v.length}
                  <span class="i-v"><small>Vertiefen</small>{#each v as x (x.id)}<a href={`#/o/lernen/${kopf.id}/${x.id}`}>{@html mdZeile(x.titel)}</a>{/each}</span>
                {/if}
                <span class="i-a">
                  <a class="btn btn--s" href={ziel(kopf.id, s)}>{s.gelesen ? "Nachlesen" : "Lesen"}</a>
                  <a class="btn btn--s" href={`#/o/lernen/abfrage/lektion/${kopf.id}/${l.id}`}><Icon name="check" size={14} />Abfragen</a>
                </span>
              </div>
            </li>
          {/each}
        </ol>
      </section>

      {#if weitere.length}
        <section class="danach card" style="--f: {kopf.farbe}">
          <div class="b-kopf"><h2><Icon name="stift" size={16} />Danach unter Zeit üben</h2><small>wenn die Kernideen sitzen: wie in der Klausur, mit Uhr und ohne nachzuschauen</small></div>
          {#each weitere as c (c.id)}
            <b class="d-t">{c.titel}</b>
            <ul>
              {#each c.lektionen as l (l.id)}
                {@const g = lernen.gelesen(kopf.id, l.id)}
                <li><a href={`#/o/lernen/${kopf.id}/${l.id}`}><span><b>{@html mdZeile(l.titel)}</b><small>{l.dauer_min} Min. · {l.fragen.length} {l.fragen.length === 1 ? "Aufgabe" : "Aufgaben"}{g ? ` · ${Math.round(lernen.lektionStand(kurs, l) * 100)} % sicher` : ""}</small></span><Icon name="right" size={15} /></a></li>
              {/each}
            </ul>
          {/each}
        </section>
      {/if}

      <a class="schritt2 card" href="#/o/lernen/notfall">
        <span class="s-nr num">2</span>
        <span class="s-t"><b>Danach: der Rest nach dem Notfallplan</b><small>Wenn die Kernideen sitzen, zeigt der Notfallplan, welche Lektionen in {kopf.titel} als Nächstes die meisten Punkte bringen.</small></span>
        <Icon name="right" size={16} />
      </a>
    {/if}
  {:else}
    <!-- alle Fächer -->
    <header class="kopf card">
      <span class="ic"><Icon name="key" size={26} /></span>
      <div class="kt">
        <small>Lernmethode 80/20</small>
        <h1>Kernideen</h1>
        <p class="muted">Etwa 20 % des Stoffs bringen etwa 80 % der Klausurpunkte. Diese Kernideen lernst du zuerst – je Fach eine Handvoll Denkregeln und Rechenschemata.</p>
      </div>
      {#if gesamt.ideen}
        <div class="ges">
          <Ring wert={gesamt.fragen ? gesamt.wert / gesamt.fragen : 0} size={54} dicke={5} farbe="#FF86B5"><span class="num">{Math.round((gesamt.fragen ? gesamt.wert / gesamt.fragen : 0) * 100)}%</span></Ring>
          <span><b class="num">{gesamt.sitzen}/{gesamt.ideen}</b><small>Kernideen sitzen</small></span>
        </div>
      {/if}
    </header>

    {@render schritte(1)}

    {#if weiter?.st?.naechste}
      {@const s = weiter.st.naechste}
      <a class="weiter card" style="--f: {weiter.kopf.farbe}" href={ziel(weiter.kopf.id, s)}>
        <span class="w-ic"><Icon name="play" size={14} fill /></span>
        <span class="w-t"><small>{s.gelesen ? "Festigen" : "Als Nächstes"} · {weiter.kopf.titel} · Kernidee {s.nr}</small><b>{@html mdZeile(s.l.titel)}</b></span>
        <Icon name="right" size={16} />
      </a>
    {/if}

    {#if !geladen && !mit.length}
      <div class="empty"><b>Lädt …</b></div>
    {:else}
      <div class="faecher">
        {#each faecher as x (x.kopf.id)}
          {@const st = x.st}
          <article class="fk card" class:aus={!st?.ideen.length} style="--f: {x.kopf.farbe}">
            <a class="fk-k" href={`#/o/lernen/kernideen/${x.kopf.id}`}>
              <span class="fk-t"><small>{datum(lernen.klausur(x.kopf))} · {countdown(x.tage)}</small><b>{x.kopf.titel}</b></span>
              {#if st?.ideen.length}<span class="fk-z num"><b>{st.sitzen}</b>/{st.ideen.length}<small>sitzen</small></span>{/if}
            </a>
            {#if st?.ideen.length}
              <div class="seg" aria-hidden="true">{#each st.ideen as s (s.l.id)}<i class:sitzt={s.sitzt} style="--w: {s.wert}" title={`${s.nr}. ${s.l.titel} · ${status(s)}`}></i>{/each}</div>
              <p class="fk-p">{st.erreichbar ? `Schließen ${pkt(st.erreichbar)} von ${pkt(st.summe)} Klausurpunkten auf · ` : ""}etwa {dauer(st.minuten)} Lesezeit</p>
              {#if st.naechste}
                <a class="fk-w" href={ziel(x.kopf.id, st.naechste)}>
                  <span class="w-ic"><Icon name="play" size={12} fill /></span>
                  <span class="w-t"><small>Weiter mit Kernidee {st.naechste.nr}</small><b>{@html mdZeile(st.naechste.l.titel)}</b></span>
                  <Icon name="right" size={15} />
                </a>
              {:else}
                <p class="fk-ok"><Icon name="check" size={15} />Alle Kernideen sitzen – weiter mit dem Notfallplan.</p>
              {/if}
              <div class="fk-a2">
                <a class="mini" href={`#/o/lernen/abfrage/kern/${x.kopf.id}`}><Icon name="check" size={14} />Leicht → schwer</a>
                <a class="mini" href={`#/o/lernen/kernideen/${x.kopf.id}`}><Icon name="target" size={14} />Klausurkarte</a>
                <a class="mini" href={`#/o/lernen/blatt/${x.kopf.id}`}><Icon name="liste" size={14} />Vorabend-Blatt</a>
                <a class="mini" href={`#/o/lernen/abfrage/kern/${x.kopf.id}/methode`}><Icon name="wechsel" size={14} />Methode erkennen</a>
              </div>
            {:else}
              <p class="fk-p">{x.kurs ? "Für dieses Fach sind noch keine Kernideen eingespielt." : lernen.fehlt.includes(x.kopf.id) ? "Die Inhalte werden noch vorbereitet." : "Lädt …"}</p>
            {/if}
          </article>
        {/each}
      </div>
      {#if mit.length > 1}
        <a class="alle card" href="#/o/lernen/abfrage/kern">
          <span class="ic2"><Icon name="layers" size={18} /></span>
          <span class="s-t"><b>Alle Fächer gemischt abfragen</b><small>Kernideen-Fragen aus allen Fächern, von leicht nach schwer – Unsicheres und Neues zuerst.</small></span>
          <Icon name="right" size={16} />
        </a>
      {/if}
    {/if}
    <p class="fassung">Fassung {lernen.zusatz.stand}{lernen.zusatz.quelle ? ` · ${lernen.zusatz.quelle}` : ""} · {@render eingang(true)}</p>
  {/if}
</div>

<style>
  .ki { max-width: 900px; margin: 0 auto; --k: #FF86B5; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); text-decoration: none; font-size: .88rem; margin-bottom: 10px; }
  .kopf { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 18px; border-radius: 22px; border-color: color-mix(in srgb, var(--k) 35%, var(--line)); background: linear-gradient(140deg, color-mix(in srgb, var(--k) 15%, var(--panel)), var(--panel) 65%); }
  .ic { width: 56px; height: 56px; flex: none; border-radius: 18px; display: grid; place-items: center; background: color-mix(in srgb, var(--k) 22%, transparent); color: var(--k); }
  .kt { display: grid; gap: 4px; min-width: 0; flex: 1 1 300px; }
  .kt small { color: color-mix(in srgb, var(--k) 75%, var(--text-2)); font-weight: 700; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; }
  h1 { margin: 0; font-size: 1.5rem; line-height: 1.2; }
  .kt .muted { margin: 0; font-size: .9rem; line-height: 1.5; }
  .kt .muted b { color: var(--text); }
  .ges { display: flex; align-items: center; gap: 12px; padding: 8px 16px 8px 10px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); }
  .ges span { display: grid; line-height: 1.2; }
  .ges b { font-size: 1.05rem; color: var(--text); }
  .ges small { color: var(--steel); font-size: .76rem; }
  .gross { font-size: 1.05rem; }

  .schritte { list-style: none; margin: 12px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .schritte li { display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap; padding: 12px 14px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel); }
  .schritte li.an { border-color: color-mix(in srgb, var(--k) 50%, transparent); background: color-mix(in srgb, var(--k) 7%, var(--panel)); }
  .s-nr { width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center; background: rgba(203, 215, 235, .1); color: var(--text-2); font-weight: 700; font-size: .86rem; }
  .an .s-nr, .schritt2 .s-nr { background: var(--k); color: #1A0E16; }
  .schritt2 .s-nr { background: #F0A93B; color: #1A1206; }
  .s-t { display: grid; gap: 2px; flex: 1 1 180px; min-width: 0; }
  .s-t b { color: var(--text); font-size: .95rem; }
  .s-t small { color: var(--text-2); font-size: .82rem; line-height: 1.45; }
  .s-l { display: inline-flex; align-items: center; gap: 4px; margin-left: 40px; color: #F0A93B; font-size: .84rem; text-decoration: none; min-height: 32px; }
  @media (max-width: 700px) { .schritte { grid-template-columns: minmax(0, 1fr); } }

  .leer { display: grid; gap: 10px; padding: 18px; border-radius: 20px; margin-top: 12px; border-style: dashed; border-color: color-mix(in srgb, var(--k) 45%, transparent); }
  .leer b { color: var(--text); font-size: 1.02rem; }
  .leer p { margin: 0; color: var(--text-2); line-height: 1.5; font-size: .9rem; }
  .leer-a { display: flex; flex-wrap: wrap; gap: 8px; }
  .leer label, .fassung label { cursor: pointer; }
  .fehler { display: flex; align-items: flex-start; gap: 7px; color: #F49A8C !important; font-size: .84rem !important; }
  .fehler :global(svg) { flex: none; margin-top: 3px; }

  .weiter { display: flex; align-items: center; gap: 12px; margin-top: 12px; padding: 13px 16px; border-radius: 18px; text-decoration: none; color: var(--text); border-color: color-mix(in srgb, var(--f) 45%, transparent); background: linear-gradient(120deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 70%); }
  .weiter > :global(svg:last-child), .fk-w > :global(svg:last-child), .alle > :global(svg:last-child), .schritt2 > :global(svg:last-child) { flex: none; color: var(--steel); }
  .w-ic { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--f); color: #0A1220; }
  .w-t { display: grid; flex: 1; min-width: 0; line-height: 1.3; }
  .w-t small { font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: color-mix(in srgb, var(--f) 80%, var(--text-2)); }
  .w-t b { font-weight: 600; font-size: .95rem; }

  .faecher { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 14px; margin-top: 14px; align-items: start; }
  .fk { display: grid; gap: 12px; padding: 16px; border-radius: 20px; min-width: 0; position: relative; overflow: hidden; background: linear-gradient(165deg, color-mix(in srgb, var(--f) 11%, var(--panel)), var(--panel) 58%); }
  .fk::before { content: ""; position: absolute; inset: 0 0 auto; height: 3px; background: var(--f); opacity: .8; }
  .fk.aus { opacity: .75; }
  .fk-k { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; text-decoration: none; color: inherit; min-width: 0; }
  .fk-t { display: grid; gap: 3px; min-width: 0; }
  .fk-t small { color: color-mix(in srgb, var(--f) 75%, var(--text-2)); font-weight: 600; font-size: .74rem; }
  .fk-t b { font-size: 1.06rem; color: var(--text); line-height: 1.25; }
  .fk-z { flex: none; display: grid; justify-items: end; line-height: 1.1; color: var(--steel); font-size: .9rem; }
  .fk-z b { font-size: 1.35rem; color: var(--text); }
  .fk-z small { font-size: .7rem; text-transform: uppercase; letter-spacing: .05em; }
  .seg { display: flex; gap: 3px; }
  .seg i { flex: 1; height: 7px; border-radius: 4px; background: linear-gradient(90deg, color-mix(in srgb, var(--f) 55%, transparent) calc(var(--w) * 100%), rgba(203, 215, 235, .1) calc(var(--w) * 100%)); }
  .seg i.sitzt { background: var(--f); }
  .fk-p { margin: 0; color: var(--steel); font-size: .8rem; line-height: 1.4; }
  .fk-w { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: color-mix(in srgb, var(--f) 12%, var(--bg-2)); border: 1px solid color-mix(in srgb, var(--f) 40%, transparent); text-decoration: none; color: var(--text); min-width: 0; }
  .fk-w .w-ic { width: 28px; height: 28px; }
  .fk-w .w-t b { font-size: .9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fk-ok { display: flex; align-items: center; gap: 7px; margin: 0; color: var(--ok); font-size: .86rem; }
  .fk-a2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .mini { display: flex; align-items: center; justify-content: center; gap: 7px; min-height: 36px; padding: 0 10px; border-radius: 12px; border: 1px solid var(--line-2); color: var(--text-2); text-decoration: none; font-size: .86rem; font-weight: 500; white-space: nowrap; }
  @media (hover: hover) and (pointer: fine) { .mini:hover { background: var(--hover); color: var(--text); } .fk-w:hover { background: color-mix(in srgb, var(--f) 18%, var(--bg-2)); } }
  .alle { display: flex; align-items: center; gap: 12px; margin-top: 14px; padding: 13px 16px; border-radius: 18px; text-decoration: none; color: inherit; border-color: color-mix(in srgb, var(--k) 40%, var(--line)); }
  .ic2 { width: 38px; height: 38px; flex: none; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--k) 18%, transparent); color: var(--k); }
  .fassung { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; margin: 16px 2px 0; color: var(--steel); font-size: .78rem; }

  /* Fachseite */
  .fkopf { display: flex; gap: 18px; align-items: center; padding: 18px; border-radius: 22px; border-color: color-mix(in srgb, var(--f) 40%, var(--line)); background: linear-gradient(140deg, color-mix(in srgb, var(--f) 14%, var(--panel)), var(--panel) 65%); }
  .fkopf .kt small { color: color-mix(in srgb, var(--f) 70%, var(--text-2)); }
  .fk-a { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .text { margin-top: 12px; padding: 14px 16px; color: var(--text-2); line-height: 1.6; font-size: .93rem; }
  .text :global(p) { margin: 0 0 8px; } .text :global(p:last-child) { margin: 0; }
  .text :global(b), .text :global(strong) { color: var(--text); }
  .b-kopf { display: flex; align-items: baseline; gap: 6px 12px; flex-wrap: wrap; }
  h2 { margin: 0; font-size: 1.05rem; display: inline-flex; align-items: center; gap: 7px; color: var(--text); }
  h2 :global(svg) { color: var(--f, var(--k)); }
  .b-kopf small { color: var(--steel); font-size: .8rem; }
  .karte { margin-top: 12px; padding: 14px 16px; display: grid; gap: 10px; border-radius: 20px; }
  .karte ul { list-style: none; margin: 0; padding: 0; display: grid; }
  .karte li { display: grid; grid-template-columns: 52px minmax(0, 1fr) 70px; gap: 12px; align-items: start; padding: 11px 0; border-top: 1px solid var(--line); }
  .kp { display: flex; align-items: baseline; gap: 2px; justify-content: flex-end; padding-top: 1px; }
  .kp b { font-size: 1.2rem; color: var(--f); }
  .kp small { color: var(--steel); font-size: .74rem; }
  .kt2 { display: grid; gap: 4px; min-width: 0; }
  .kt2 > b { color: var(--text); font-weight: 600; font-size: .93rem; line-height: 1.35; }
  .kt2 > small { color: var(--text-2); font-size: .82rem; line-height: 1.45; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
  .chips em { font-style: normal; color: var(--steel); font-size: .78rem; }
  .chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-height: 30px; padding: 0 10px 0 4px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--text-2); text-decoration: none; font-size: .8rem; }
  .chip i { width: 22px; height: 22px; flex: none; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 700; font-size: .72rem; background: rgba(203, 215, 235, .1); color: var(--text-2); }
  .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
  .chip.halb { border-color: color-mix(in srgb, var(--f) 45%, transparent); }
  .chip.halb i { background: color-mix(in srgb, var(--f) 25%, transparent); color: var(--f); }
  .chip.sitzt { border-color: color-mix(in srgb, var(--f) 60%, transparent); background: color-mix(in srgb, var(--f) 12%, transparent); color: var(--text); }
  .chip.sitzt i { background: var(--f); color: #0A1220; }
  .kw { height: 7px; margin-top: 9px; border-radius: 4px; background: rgba(203, 215, 235, .1); overflow: hidden; }
  .kw i { display: block; height: 100%; border-radius: 4px; background: var(--f); transition: width .6s var(--ease); }
  .fuss { margin: 0; padding-top: 10px; border-top: 1px solid var(--line); color: var(--steel); font-size: .82rem; line-height: 1.45; }
  .fuss b { color: var(--text); }
  @media (max-width: 560px) { .karte li { grid-template-columns: 44px minmax(0, 1fr); } .kw { grid-column: 2; margin-top: 0; } }

  .ideen { margin-top: 18px; display: grid; gap: 10px; }
  .ideen ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .idee { display: grid; gap: 8px; padding: 12px 14px; border-radius: 18px; min-width: 0; }
  .idee.dran { border-color: color-mix(in srgb, var(--f) 50%, transparent); background: color-mix(in srgb, var(--f) 6%, var(--panel)); }
  .i-k { display: flex; align-items: center; gap: 12px; text-decoration: none; color: inherit; min-width: 0; }
  .i-nr { width: 32px; height: 32px; flex: none; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--f); font-weight: 700; }
  .sitzt .i-nr, .dran .i-nr { background: var(--f); color: #0A1220; }
  .i-t { display: grid; flex: 1; min-width: 0; line-height: 1.3; }
  .i-t b { color: var(--text); font-weight: 600; font-size: .98rem; }
  .i-t small { color: var(--steel); font-size: .78rem; }
  .i-s { flex: none; color: var(--steel); font-size: .8rem; white-space: nowrap; }
  .i-s.ok { color: var(--ok); font-weight: 600; }
  .i-kurz { margin: 0; padding: 9px 12px; border-radius: 12px; border-left: 3px solid var(--f); background: color-mix(in srgb, var(--f) 7%, var(--bg-2)); color: var(--text); font-size: .92rem; line-height: 1.5; }
  .i-auf { margin: 0; color: var(--text-2); font-size: .85rem; line-height: 1.5; }
  .i-auf b { display: inline-block; margin-right: 6px; color: var(--f); font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
  .i-mk { display: flex; flex-wrap: wrap; gap: 6px; }
  .i-fuss { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; }
  .i-v { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0; flex: 1 1 260px; font-size: .8rem; }
  .i-v small { color: var(--steel); font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; margin-right: 2px; }
  .i-v a { display: inline-flex; align-items: center; min-height: 28px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--line); color: var(--text-2); text-decoration: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .i-a { display: flex; gap: 6px; margin-left: auto; }
  @media (hover: hover) and (pointer: fine) { .i-v a:hover, .chip:hover { border-color: var(--line-2); color: var(--text); } }

  .danach { margin-top: 14px; padding: 14px 16px; display: grid; gap: 8px; border-radius: 20px; }
  .d-t { color: var(--text); font-size: .92rem; margin-top: 4px; }
  .danach ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .danach li a { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 7px 10px; border-radius: 12px; background: var(--bg-2); color: inherit; text-decoration: none; }
  .danach li span { display: grid; flex: 1; min-width: 0; line-height: 1.3; }
  .danach li b { color: var(--text); font-weight: 500; font-size: .92rem; }
  .danach li small { color: var(--steel); font-size: .76rem; }
  .danach li :global(svg) { flex: none; color: var(--steel); }
  .schritt2 { display: flex; align-items: center; gap: 12px; margin: 14px 0 30px; padding: 13px 16px; border-radius: 18px; text-decoration: none; color: inherit; border-color: rgba(240, 169, 59, .45); background: rgba(240, 169, 59, .06); }
  @media (max-width: 560px) {
    .kopf, .fkopf { padding: 16px; gap: 12px; } .fkopf { flex-direction: column; align-items: flex-start; } h1 { font-size: 1.3rem; }
    .fk-a > :global(*) { flex: 1 1 auto; }
    .i-a { width: 100%; } .i-a > :global(*) { flex: 1 1 0; }
  }
  .muster b { font-weight: 600; }
</style>
