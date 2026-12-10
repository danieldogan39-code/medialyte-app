<script lang="ts">
  // Lernen – Startseite: heute geplante Lektionen, fällige Wiederholungen, Klausur-Zeitstrahl und alle Kurse mit Lernstand
  import Icon from "../../../components/Icon.svelte";
  import Ring from "../../../components/organizer/Ring.svelte";
  import LernStatistik from "../../../components/organizer/LernStatistik.svelte";
  import LernSuche from "../../../components/lernen/LernSuche.svelte";
  import { sitzung } from "../../../lib/organizer/sitzung.svelte";
  import { vorschlaege, lernStart } from "../../../lib/organizer/lernvorschlag";
  import { vokabelStand, vokabelnVon } from "../../../lib/lernen/vokabeln";
  import { fehlerTagText, lernen } from "../../../lib/lernen/lernen.svelte";
  import { klausurStand, pkt } from "../../../lib/lernen/klausur";
  import { org } from "../../../lib/organizer/org.svelte";
  import { daten } from "../../../lib/daten.svelte";
  import { KURSE } from "../../../lib/lernen/typen";
  import { tageBis, tagKey, uhr, wt, dm } from "../../../lib/organizer/zeit";
  import { kernStand } from "../../../lib/lernen/zusatz";

  const faellig = $derived(lernen.anzahlFaellig());
  const kurse = $derived(KURSE.map((k) => ({ kopf: k, kurs: lernen.kurse[k.id] ?? null })).sort((a, b) => lernen.klausur(a.kopf).localeCompare(lernen.klausur(b.kopf))));
  const gesamt = $derived.by(() => {
    let w = 0, n = 0, gelesen = 0, lek = 0;
    for (const { kurs } of kurse) if (kurs) { const s = lernen.kursStand(kurs); w += s.wert * s.fragen; n += s.fragen; gelesen += s.gelesen; lek += s.lektionen; }
    return { wert: n ? w / n : 0, gelesen, lek };
  });

  // heute geplante Lerneinheiten (Aufgaben mit Lektion)
  const heute = $derived.by(() => {
    const h = tagKey(org.jetzt);
    return org.aufgaben.filter((a) => a.lektion && a.geplant && tagKey(a.geplant) === h)
      .sort((a, b) => a.geplant!.localeCompare(b.geplant!))
      .map((a) => {
        const [kid, lid] = a.lektion!.split("/"), kopf = KURSE.find((k) => k.id === kid)!;
        const k = kopf ? lernen.kurse[kopf.id] : null, l = k && lid !== "pruefung" ? lernen.finde(k, lid)?.lektion : null;
        return { a, kopf, titel: lid === "pruefung" ? "Prüfungssimulation" : l?.titel ?? a.titel, link: lid === "pruefung" ? `#/o/lernen/pruefung/${kid}` : `#/o/lernen/${a.lektion}` };
      }).filter((x) => x.kopf);
  });
  const heuteOffen = $derived(heute.filter((x) => !x.a.erledigt));
  // Zwischenziele der nächsten 14 Tage (z. B. Bonustest) – mit eigener Vorbereitungsseite
  const ziele = $derived.by(() => {
    const tag = tagKey(org.jetzt), jetzt = new Date(tag + "T12:00:00").getTime();
    return KURSE.flatMap((k) => (lernen.kurse[k.id]?.ziele ?? []).map((z) => ({ k, z, tage: Math.round((new Date(z.wann + "T12:00:00").getTime() - jetzt) / 86_400_000) })))
      .filter((x) => x.tage >= 0 && x.tage <= 14).sort((a, b) => a.tage - b.tage);
  });
  const heuteMin = $derived(heuteOffen.reduce((n, x) => n + x.a.dauer_min, 0));

  const ungeplant = $derived(KURSE.reduce((n, k) => n + lernen.ungeplant(k.id), 0));
  const veraltet = $derived(KURSE.reduce((n, k) => n + lernen.veraltet(k.id).length, 0));
  const hatPlan = $derived(org.aufgaben.some((a) => a.lektion && !a.lektion.endsWith("/pruefung")));
  let plant = $state(false);
  async function planLegen() {
    if (plant) return; plant = true;
    try { const r = await lernen.planAnlegen(KURSE.map((k) => k.id)); daten.melden(r.neu ? `${r.neu} ${r.neu === 1 ? "Lerneinheit" : "Lerneinheiten"} in deinen Kalender geplant` : r.angepasst ? "Lernplan an die aktualisierten Lektionen angepasst" : "Alles ist schon eingeplant"); }
    finally { plant = false; }
  }
  // Ist heute nichts geplant, stehen in der Heute-Karte die nächsten sinnvollen Schritte
  const vor = $derived(vorschlaege().filter((v) => v.id !== "faellig" && v.id !== "fehler").slice(0, 3));
  // Fehlerheft: offene Fehler – und die vom letzten Lerntag, mit denen der Tag beginnt
  const fehler = $derived(lernen.fehlerOffen.length), gestern = $derived(lernen.fehlerVomLetztenTag);
  // Notfallplan: zeigt sich von selbst, sobald nicht mehr alles in die Lernzeit passt
  const nf = $derived(lernen.notfall), eng = $derived(!!nf && (!nf.reicht || sitzung.einst.notfall));
  const std = (min: number) => `${(Math.round(min / 6) / 10).toLocaleString("de-DE")} Std.`;
  const versatz = $derived(lernen.planVersatz.filter((v) => !v.nurRang));
  const vok = $derived(vokabelStand(KURSE.flatMap((k) => (lernen.kurse[k.id] ? vokabelnVon(lernen.kurse[k.id]!) : [])), lernen.stand, lernen.heute()));
  const laeufeVon = (id: string) => lernen.laeufe.filter((l) => l.kurs === id);
  // Kernideen (80/20): Schritt 1 vor allem anderen – je Fach, wie viele schon sitzen, und mit welcher es weitergeht (nächste Klausur zuerst)
  const kern = $derived(kurse.filter((x) => x.kurs?.kern && tageBis(lernen.klausur(x.kopf)) >= 0).map((x) => ({ ...x, st: kernStand(x.kurs!, lernen.stand) })).filter((x) => x.st.ideen.length));
  const kernWeiter = $derived(kern.find((x) => x.st.naechste) ?? null);
  const kernZahl = $derived(kern.reduce((a, x) => ({ ideen: a.ideen + x.st.ideen.length, sitzen: a.sitzen + x.st.sitzen }), { ideen: 0, sitzen: 0 }));
  const kuerzel = (id: string) => ({ im: "IM", bwl: "BWL", rewe: "ReWe", mathe: "Mathe" })[id] ?? id;
  const klausurKommt = $derived(kurse.some((x) => tageBis(lernen.klausur(x.kopf)) >= 0));
</script>

<header class="kopf">
  <div>
    <h1>Lernen</h1>
    <p class="muted">Erklärungen, Abfragen und Prüfungssimulation für deine vier Klausuren.</p>
  </div>
  <div class="gesamt">
    <Ring wert={gesamt.wert} size={54} dicke={5} farbe="#B48CFF"><span class="num">{Math.round(gesamt.wert * 100)}%</span></Ring>
    <span><b class="num">{gesamt.gelesen}/{gesamt.lek}</b><small>Lektionen geschafft</small></span>
  </div>
</header>

<LernSuche />

{#each ziele as x (x.k.id + x.z.id)}
  <a class="ziel card" style="--f: {x.k.farbe}" href={`#/o/lernen/ziel/${x.k.id}/${x.z.id}`}>
    <span class="z-ic"><Icon name="target" size={20} /></span>
    <span class="z-t"><small>{x.k.titel} · {wt(x.z.wann + "T12:00:00")}, {dm(x.z.wann + "T12:00:00")} · {x.tage === 0 ? "heute" : x.tage === 1 ? "morgen" : `in ${x.tage} Tagen`}</small><b>{x.z.titel}</b><em>Vorbereitung: Stoff, Kurztest wie im Test, was du mitbringen musst</em></span>
    <span class="z-los"><Icon name="right" size={16} /></span>
  </a>
{/each}

{#if kern.length}
  <section class="kern card">
    <div class="k-kopf">
      <span class="k-ic"><Icon name="key" size={19} /></span>
      <span class="k-t"><small>Schritt 1 · Kernideen (80/20)</small><b>{kernZahl.sitzen === kernZahl.ideen ? "Alle Kernideen sitzen – weiter mit Schritt 2" : `${kernZahl.sitzen} von ${kernZahl.ideen} Kernideen sitzen`}</b><em>Die 20 % des Stoffs, die 80 % der Klausurpunkte bringen: zuerst verstehen, dann von leicht nach schwer abfragen.</em></span>
      <a class="k-mehr" href="#/o/lernen/kernideen">Alle<Icon name="right" size={14} /></a>
    </div>
    <div class="k-faecher">
      {#each kern as x (x.kopf.id)}
        <a href={`#/o/lernen/kernideen/${x.kopf.id}`} style="--f: {x.kopf.farbe}" title={`${x.kopf.titel}: ${x.st.sitzen} von ${x.st.ideen.length} Kernideen sitzen`}>
          <span class="k-f"><small>{kuerzel(x.kopf.id)}</small><b class="num">{x.st.sitzen}/{x.st.ideen.length}</b></span>
          <span class="k-seg" aria-hidden="true">{#each x.st.ideen as s (s.l.id)}<i class:sitzt={s.sitzt} style="--w: {s.wert}"></i>{/each}</span>
        </a>
      {/each}
    </div>
    <div class="k-a">
      {#if kernWeiter?.st.naechste}{@const s = kernWeiter.st.naechste}<a class="btn btn--primary org-primary" href={`#/o/lernen/${kernWeiter.kopf.id}/${s.l.id}`}><Icon name="play" size={13} fill />Weiter mit Kernidee {s.nr} · {kuerzel(kernWeiter.kopf.id)}</a>{/if}
      <a class="btn" href="#/o/lernen/abfrage/kern"><Icon name="check" size={15} />Abfragen leicht → schwer</a>
    </div>
  </section>
{:else if lernen.zusatzDa === "fehlt" && klausurKommt}
  <a class="kern leise card" href="#/o/lernen/kernideen">
    <span class="k-ic"><Icon name="key" size={19} /></span>
    <span class="k-t"><small>Kernideen (80/20)</small><b>Noch nicht eingespielt</b><em>Die 20 % des Stoffs, die 80 % der Klausurpunkte bringen – als eigene Sparte, sobald die Datei da ist.</em></span>
    <Icon name="right" size={16} />
  </a>
{/if}

<div class="oben">
  <section class="heute card">
    <div class="h-kopf">
      <span class="h-ic"><Icon name="sun" size={18} /></span>
      <span class="h-t"><small>Heute</small><b>{heuteOffen.length ? `${heuteOffen.length} ${heuteOffen.length === 1 ? "Lerneinheit" : "Lerneinheiten"} · ${(Math.round(heuteMin / 6) / 10).toLocaleString("de-DE")} Std.` : heute.length ? "Alles für heute geschafft" : "Heute nichts geplant"}</b></span>
    </div>
    {#if gestern}
      <a class="h-fehler" style="--f: #F27A6A" href="#/o/lernen/abfrage/fehler/alle/gestern">
        <Icon name="heft" size={17} />
        <span><b>Zuerst: {gestern.liste.length} Fehler {fehlerTagText(gestern.tag)}</b><small>kurz durchgehen, bevor Neues kommt · etwa {Math.max(1, Math.round(gestern.liste.length * 0.7))} Min.</small></span>
        <span class="h-los"><Icon name="play" size={12} fill /></span>
      </a>
    {/if}
    {#if heute.length}
      <ol class="h-liste">
        {#each heute as x (x.a.id)}
          <li class:fertig={!!x.a.erledigt} class:dran={x.a.id === heuteOffen[0]?.a.id} style="--f: {x.kopf.farbe}">
            <a href={x.link}>
              <span class="h-zeit num">{uhr(x.a.geplant!)}</span>
              <i class="h-pkt"></i>
              <span class="h-lek"><b>{x.titel}</b><small>{x.kopf.titel} · {x.a.dauer_min} Min.{x.a.id === heuteOffen[0]?.a.id ? " · als Nächstes" : ""}</small></span>
              {#if x.a.erledigt}<Icon name="check" size={16} />{:else if x.a.id === heuteOffen[0]?.a.id}<span class="h-los"><Icon name="play" size={12} fill /></span>{:else}<Icon name="right" size={15} />{/if}
            </a>
          </li>
        {/each}
      </ol>
    {:else if vor.length}
      <!-- nichts geplant: die nächsten sinnvollen Schritte -->
      <ol class="h-liste">
        {#each vor as v, i (v.id)}
          <li class:dran={i === 0} style="--f: {v.farbe}">
            <button onclick={() => lernStart(v.ziel)}>
              <i class="h-pkt"></i>
              <span class="h-lek"><b>{v.titel}</b><small>{v.kopf} · {v.unter}</small></span>
              {#if i === 0}<span class="h-los"><Icon name="play" size={12} fill /></span>{:else}<Icon name="right" size={15} />{/if}
            </button>
          </li>
        {/each}
      </ol>
    {/if}
  </section>

  <section class="zeit card">
    <div class="h-kopf"><span class="h-ic z"><Icon name="check" size={17} /></span><span class="h-t"><small>Üben</small><b>{faellig ? `${faellig} ${faellig === 1 ? "Wiederholung" : "Wiederholungen"} fällig` : "Schnell eine Runde"}</b></span></div>
    <div class="schnell">
      <a class:an={faellig > 0} href="#/o/lernen/abfrage/faellig"><Icon name="refresh" size={15} /><span><b>Wiederholen</b><small>{faellig ? `${faellig} fällig` : "nichts fällig"}</small></span></a>
      <a class:an={!!gestern} href="#/o/lernen/fehler" title="Alles, was du falsch oder nur mit Hilfe beantwortet hast – mit Lösung und Erklärung"><Icon name="heft" size={15} /><span><b>Fehlerheft</b><small>{fehler ? `${fehler} offen${gestern ? ` · ${gestern.liste.length} ${fehlerTagText(gestern.tag)}` : ""}` : "keine offenen Fehler"}</small></span></a>
      <a href="#/o/lernen/muendlich" title="Frage lesen, laut erklären, mit der Musterlösung abgleichen"><Icon name="mikro" size={15} /><span><b>Mündlich</b><small>laut erklären</small></span></a>
      <a href="#/o/lernen/formeln" title="Alle Formeln und Merksätze eines Fachs – und üben, welche Formel zu welcher Aufgabe gehört"><Icon name="sigma" size={15} /><span><b>Formelblatt</b><small>Formeln · Merksätze</small></span></a>
      <a class:an={vok.faellig > 0} href="#/o/lernen/vokabeln"><Icon name="note" size={15} /><span><b>Vokabeln</b><small>{vok.faellig ? `${vok.faellig} fällig` : `${vok.alle} Fachbegriffe`}</small></span></a>
      <a href="#/o/lernen/abfrage/neu"><Icon name="sparkles" size={15} /><span><b>Neue Fragen</b><small>aus gelesenen Lektionen</small></span></a>
      <button class="breit" class:an={!!sitzung.lauf} onclick={() => (sitzung.offen = true)}><Icon name="clock" size={15} /><span><b>Lerntimer</b><small class="num">{sitzung.lauf ? `läuft · ${sitzung.lauf.phase === "bereit" ? "+" : ""}${sitzung.uhr()}` : `${sitzung.einst.fokus} · ${sitzung.einst.pause} Min.`}</small></span></button>
    </div>
  </section>
</div>

{#if nf && eng}
  <a class="notfall card" class:an={sitzung.einst.notfall} href="#/o/lernen/notfall">
    <span class="n-ic"><Icon name="blitz" size={18} /></span>
    <span class="n-t"><b>{kern.length ? "Schritt 2 · " : ""}{sitzung.einst.notfall ? "Notfallplan ist aktiv" : "Es passt nicht mehr alles vor die Klausuren"}</b><small>{std(nf.bedarf)} Stoff offen, {std(nf.nutzbar)} Lernzeit dafür. {sitzung.einst.notfall ? "Dein Kalender plant zuerst, was die meisten Klausurpunkte bringt." : "Der Notfallplan zeigt je Fach, was die meisten Klausurpunkte bringt."}</small></span>
    <Icon name="right" size={16} />
  </a>
{/if}

{#if versatz.length && !lernen.planGleichtAn}
  <div class="planen card">
    <span><b>Dein Kalender passt nicht mehr zu deinem Lernstand</b><small>{versatz.map((v) => `${v.titel}: ${v.grund}`).join(" · ")}. Beim Angleichen bleiben die Lerneinheiten in Kursreihenfolge und rücken in die nächsten freien Lernzeiten.</small></span>
    <button class="btn btn--primary org-primary" disabled={org.plant} onclick={async () => { const r = await lernen.planAngleichen(); daten.melden(r?.geaendert ? `Lernplan angepasst (${r.geaendert} ${r.geaendert === 1 ? "Änderung" : "Änderungen"})` : "Mehr lässt sich gerade nicht angleichen", r?.geaendert ? { label: "Rückgängig", fn: () => lernen.planZurueck() } : undefined); }}><Icon name="refresh" size={15} />Angleichen</button>
  </div>
{:else if lernen.planRuecknehmbar}
  <div class="planen card leise">
    <span><b>Lernplan wurde an deinen Lernstand angepasst</b><small>Die Lerneinheiten im Kalender setzen jetzt dort an, wo du in den Kursen stehst.</small></span>
    <button class="btn" onclick={() => lernen.planZurueck()}>Rückgängig</button>
  </div>
{/if}

{#if ungeplant || veraltet}
  <div class="planen card">
    {#if ungeplant && hatPlan}
      <span><b>{ungeplant} neue {ungeplant === 1 ? "Lektion ist" : "Lektionen sind"} noch nicht in deinem Kalender</b><small>Die Lerninhalte wurden aktualisiert. Ich hänge die neuen Lektionen hinter ihr Kapitel und verteile deinen Lernplan neu – alles bleibt vor der jeweiligen Klausur.</small></span>
    {:else if ungeplant}
      <span><b>{ungeplant} {ungeplant === 1 ? "Lektion ist" : "Lektionen sind"} noch nicht in deinem Kalender</b><small>Ich verteile sie bis 3 Tage vor jeder Klausur in deine Lernzeiten – dazu je eine kurze Prüfungssimulation.</small></span>
    {:else}
      <span><b>{veraltet} {veraltet === 1 ? "Lektion hat" : "Lektionen haben"} eine neue Lernzeit</b><small>Die Lerninhalte wurden aktualisiert. Ich übernehme die neuen Zeiten und verteile deinen Lernplan neu.</small></span>
    {/if}
    <button class="btn btn--primary org-primary" disabled={plant} onclick={planLegen}><Icon name="calendar" size={15} />{plant ? "Plant …" : hatPlan ? "Lernplan anpassen" : "Lernplan einplanen"}</button>
  </div>
{/if}

<div class="f-kopf"><h2>Fächer</h2>{#if nf && !eng}<a href="#/o/lernen/notfall"><Icon name="blitz" size={13} />Klausurpunkte und Notfallplan</a>{/if}</div>
<div class="kurse">
  {#each kurse as { kopf, kurs } (kopf.id)}
    {@const n = tageBis(lernen.klausur(kopf))}
    {@const st = kurs ? lernen.kursStand(kurs) : null}
    {@const nx = kurs ? lernen.naechste(kurs) : null}
    {@const fl = kurs ? lernen.faellig(kurs).length : 0}
    {@const letzte = laeufeVon(kopf.id)[0]}
    <article class="kk card" style="--f: {kopf.farbe}">
      <a class="kk__k" href={"#/o/lernen/" + kopf.id}>
        <span class="kk__t">
          <small>{wt(lernen.klausur(kopf))}, {dm(lernen.klausur(kopf))} · {uhr(lernen.klausur(kopf))} Uhr</small>
          <b>{kopf.titel}</b>
        </span>
        <span class="tg num">{Math.max(0, n)} {n === 1 ? "Tag" : "Tage"}</span>
      </a>
      <div class="kk__m">
        <Ring wert={st?.wert ?? 0} size={58} dicke={6} farbe={kopf.farbe}><span class="num">{Math.round((st?.wert ?? 0) * 100)}%</span></Ring>
        {#if st}
          <dl class="kk__z">
            <div><dt>Gelesen</dt><dd class="num">{st.gelesen}<small>/{st.lektionen}</small></dd></div>
            <div><dt>Sicher</dt><dd class="num">{st.sicher}<small>/{st.fragen}</small></dd></div>
            <div><dt>Fällig</dt><dd class="num" class:warn={fl > 0}>{fl}</dd></div>
          </dl>
        {:else}<span class="muted">{lernen.fehlt.includes(kopf.id) ? "Inhalte werden vorbereitet" : "Lädt …"}</span>{/if}
      </div>
      {#if kurs && st}
        <div class="balken" aria-hidden="true">
          {#each kurs.kapitel as c}{@const w = c.lektionen.reduce((s, l) => s + lernen.lektionStand(kurs, l), 0) / c.lektionen.length}<i title={c.titel} style="--w:{w}"></i>{/each}
        </div>
        {@const ks = klausurStand(kurs, lernen.stand)}
        <p class="kk__p" title="Gewichtet nach den Punkten der Klausur – Einzelheiten auf der Fachseite">Klausurpunkte sicher: <b class="num">{pkt(ks.punkte)}</b> von {ks.max}{ks.info.sicher ? "" : " (geschätzt)"}</p>
        {#if nx}
          <a class="weiter" href={`#/o/lernen/${kopf.id}/${nx.id}`}>
            <span class="w-ic"><Icon name="play" size={13} fill /></span>
            <span class="w-t"><small>{lernen.gelesen(kopf.id, nx.id) ? "Festigen" : "Weiter"}</small><b>{nx.titel}</b></span>
            <Icon name="right" size={15} />
          </a>
        {/if}
        <div class="kk__a">
          <a class="mini" href={`#/o/lernen/abfrage/kurs/${kopf.id}`}><Icon name="check" size={14} />Abfragen</a>
          <a class="mini" href={`#/o/lernen/pruefung/${kopf.id}`}><Icon name="target" size={14} />Simulation{letzte ? ` · ${Math.round((letzte.punkte / letzte.max) * 100)} %` : ""}</a>
        </div>
      {/if}
    </article>
  {/each}
</div>

<LernStatistik klappbar />

<style>
  .kopf { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
  .kopf h1 { margin: 0; }
  .kopf p { margin: 4px 0 0; }
  .gesamt { display: flex; align-items: center; gap: 12px; padding: 8px 16px 8px 10px; border-radius: 999px; background: var(--panel); border: 1px solid var(--line); }
  .gesamt span { display: grid; line-height: 1.2; }
  .gesamt b { font-size: 1.05rem; }
  .gesamt small { color: var(--steel); font-size: .76rem; }
  h2 { font-size: 1rem; margin: 26px 0 12px; color: var(--text-2); font-weight: 600; }

  .oben { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; }
  .heute, .zeit { display: grid; gap: 12px; align-content: start; padding: 16px; border-radius: 20px; min-width: 0; }
  .heute { background: linear-gradient(150deg, rgba(180, 140, 255, .14), var(--panel) 55%); border-color: rgba(180, 140, 255, .3); }
  .h-kopf { display: flex; align-items: center; gap: 12px; }
  .h-ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; flex: none; background: rgba(180, 140, 255, .2); color: #CDB8FF; }
  .h-ic.z { background: rgba(242, 122, 106, .16); color: #F49A8C; }
  .h-t { display: grid; line-height: 1.25; min-width: 0; }
  .h-t small { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--steel); }
  .h-t b { font-size: 1.04rem; color: var(--text); }
  .h-liste { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .h-liste a { display: flex; align-items: center; gap: 12px; padding: 9px 10px; border-radius: 12px; text-decoration: none; color: inherit; min-width: 0; transition: background .2s; }
  @media (hover: hover) and (pointer: fine) { .h-liste a:hover { background: var(--hover); } }
  .h-zeit { width: 42px; flex: none; font-size: .84rem; color: var(--steel); }
  .h-pkt { width: 9px; height: 9px; border-radius: 50%; background: var(--f); flex: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--f) 20%, transparent); }
  .h-lek { display: grid; flex: 1; min-width: 0; }
  .h-lek b { font-weight: 600; font-size: .93rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .h-lek small { color: var(--steel); font-size: .76rem; }
  .h-liste :global(svg) { color: var(--steel); flex: none; }
  .fertig .h-lek b { text-decoration: line-through; color: var(--steel); }
  .fertig :global(svg) { color: var(--ok) !important; }
  .h-liste button { width: 100%; display: flex; align-items: center; gap: 12px; padding: 9px 10px; border: 0; border-radius: 12px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; min-width: 0; }
  .dran > a, .dran > button { background: color-mix(in srgb, var(--f) 12%, transparent); }
  .h-los { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--f); color: #0A1220; flex: none; }
  .h-los :global(svg) { color: #0A1220 !important; }
  .schnell { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .schnell > * { display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 13px; border: 1px solid var(--line); background: var(--bg-2); color: var(--text-2); font: inherit; text-align: left; text-decoration: none; cursor: pointer; min-width: 0; }
  .schnell > * > :global(svg) { flex: none; color: var(--steel); }
  .schnell .breit { grid-column: 1 / -1; }
  .h-fehler { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 9px 12px; border-radius: 14px; border: 1px solid rgba(242, 122, 106, .45); background: rgba(242, 122, 106, .09); color: inherit; text-decoration: none; }
  .h-fehler > :global(svg) { flex: none; color: #F49A8C; }
  .h-fehler > span:first-of-type { flex: 1; min-width: 0; display: grid; line-height: 1.3; }
  .h-fehler b { color: var(--text); font-weight: 600; font-size: .94rem; }
  .h-fehler small { color: var(--steel); font-size: .78rem; }
  .notfall { display: flex; align-items: center; gap: 12px; padding: 13px 16px; border-radius: 16px; margin-top: 14px; border-color: rgba(240, 169, 59, .5); background: rgba(240, 169, 59, .07); color: inherit; text-decoration: none; }
  .notfall.an { border-style: solid; }
  .n-ic { width: 38px; height: 38px; flex: none; border-radius: 12px; display: grid; place-items: center; background: rgba(240, 169, 59, .2); color: #F0A93B; }
  .n-t { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .n-t b { color: var(--text); }
  .n-t small { color: var(--text-2); font-size: .86rem; line-height: 1.4; }
  .notfall > :global(svg) { flex: none; color: var(--steel); }
  .f-kopf { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .f-kopf a { display: inline-flex; align-items: center; gap: 5px; color: var(--steel); font-size: .84rem; text-decoration: none; white-space: nowrap; }
  .kk__p { margin: 0; color: var(--steel); font-size: .8rem; }
  .kk__p b { color: var(--text); font-weight: 600; }
  .schnell .breit span { flex: 1; }
  .schnell span { display: grid; line-height: 1.25; min-width: 0; }
  .schnell b { color: var(--text); font-weight: 500; font-size: .9rem; }
  .schnell small { color: var(--steel); font-size: .74rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .schnell .an { border-color: rgba(180, 140, 255, .45); background: rgba(180, 140, 255, .12); }
  .schnell .an > :global(svg) { color: #CDB8FF; }
  @media (hover: hover) and (pointer: fine) { .schnell > *:hover { border-color: var(--line-2); } }

  .planen { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 14px 16px; border-radius: 16px; margin-top: 14px; border-style: dashed; border-color: rgba(180, 140, 255, .45); }
  .planen span { display: grid; gap: 2px; flex: 1 1 260px; min-width: 0; }
  .planen small { color: var(--steel); }

  .kurse { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 14px; align-items: start; }
  .kk { display: grid; gap: 14px; padding: 16px; border-radius: 20px; min-width: 0; position: relative; overflow: hidden;
    background: linear-gradient(165deg, color-mix(in srgb, var(--f) 12%, var(--panel)), var(--panel) 58%); }
  .kk::before { content: ""; position: absolute; inset: 0 0 auto; height: 3px; background: var(--f); opacity: .8; }
  .kk__k { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; text-decoration: none; color: inherit; min-width: 0; }
  .kk__t { display: grid; gap: 3px; min-width: 0; }
  .kk__t small { color: color-mix(in srgb, var(--f) 75%, var(--text-2)); font-weight: 600; font-size: .74rem; letter-spacing: .02em; }
  .kk__t b { font-size: 1.08rem; color: var(--text); line-height: 1.25; }
  .tg { flex: none; padding: 4px 10px; border-radius: 999px; font-size: .8rem; font-weight: 700; color: var(--f); background: color-mix(in srgb, var(--f) 16%, transparent); white-space: nowrap; }
  .kk__m { display: flex; align-items: center; gap: 16px; }
  .kk__z { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 0; flex: 1; min-width: 0; }
  .kk__z div { display: grid; gap: 1px; }
  .kk__z dt { font-size: .7rem; color: var(--steel); text-transform: uppercase; letter-spacing: .05em; font-weight: 600; }
  .kk__z dd { margin: 0; font-size: 1.05rem; font-weight: 700; color: var(--text); }
  .kk__z dd small { font-size: .78rem; font-weight: 500; color: var(--steel); }
  .kk__z dd.warn { color: var(--warn); }
  .balken { display: flex; gap: 3px; }
  .balken i { flex: 1; height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--f) calc(var(--w) * 100%), rgba(203, 215, 235, .1) calc(var(--w) * 100%)); }
  .weiter { display: flex; align-items: center; gap: 12px; padding: 11px 12px; border-radius: 14px; background: color-mix(in srgb, var(--f) 12%, var(--bg-2)); border: 1px solid color-mix(in srgb, var(--f) 40%, transparent); text-decoration: none; color: var(--text); min-width: 0; transition: transform .2s var(--ease), background .2s; }
  @media (hover: hover) and (pointer: fine) { .weiter:hover { background: color-mix(in srgb, var(--f) 18%, var(--bg-2)); } }
  .weiter:active { transform: scale(.985); }
  .w-ic { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--f); color: #0A1220; }
  .w-t { display: grid; flex: 1; min-width: 0; line-height: 1.25; }
  .w-t small { font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: color-mix(in srgb, var(--f) 80%, var(--text-2)); }
  .w-t b { font-weight: 600; font-size: .92rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .weiter > :global(svg:last-child) { color: var(--steel); flex: none; }
  .kk__a { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .mini { display: flex; align-items: center; justify-content: center; gap: 7px; min-height: 36px; padding: 0 10px; border-radius: 12px; border: 1px solid var(--line-2); background: transparent; color: var(--text-2); text-decoration: none; font-size: .86rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background .2s, color .2s; }
  @media (hover: hover) and (pointer: fine) { .mini:hover { background: var(--hover); color: var(--text); } }
  @media (max-width: 860px) { .oben { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 700px) { .h-lek b, .w-t b { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.3; } }
  .ziel { display: flex; align-items: center; gap: 14px; padding: 14px 16px; margin-bottom: 14px; text-decoration: none; color: var(--text); border-color: color-mix(in srgb, var(--f) 50%, transparent); background: color-mix(in srgb, var(--f) 8%, var(--panel)); }
  .ziel .z-ic { flex: none; width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--f); }
  .ziel .z-t { display: grid; gap: 1px; min-width: 0; flex: 1; } .ziel .z-t small { color: var(--steel); font-size: 12.5px; } .ziel .z-t b { font-size: 16px; } .ziel .z-t em { font-style: normal; color: var(--text-2); font-size: 13.5px; }
  .ziel .z-los { flex: none; color: var(--steel); }
  .kern { --k: #FF86B5; display: grid; gap: 12px; margin-bottom: 14px; padding: 16px; border-radius: 20px; border-color: color-mix(in srgb, var(--k) 42%, transparent); background: linear-gradient(150deg, color-mix(in srgb, var(--k) 13%, var(--panel)), var(--panel) 60%); }
  .k-kopf { display: flex; align-items: center; gap: 12px; }
  .k-ic { width: 40px; height: 40px; flex: none; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--k) 22%, transparent); color: var(--k); }
  .k-t { display: grid; gap: 1px; flex: 1; min-width: 0; line-height: 1.3; }
  .k-t small { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: color-mix(in srgb, var(--k) 80%, var(--text-2)); }
  .k-t b { font-size: 1.04rem; color: var(--text); }
  .k-t em { font-style: normal; color: var(--text-2); font-size: .84rem; }
  .k-mehr { display: inline-flex; align-items: center; gap: 3px; flex: none; min-height: 36px; padding: 0 4px; color: var(--steel); font-size: .84rem; text-decoration: none; }
  .k-faecher { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .k-faecher a { display: grid; gap: 7px; padding: 9px 11px; border-radius: 13px; border: 1px solid color-mix(in srgb, var(--f) 35%, var(--line)); background: var(--bg-2); color: inherit; text-decoration: none; min-width: 0; }
  .k-f { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
  .k-f small { color: var(--f); font-weight: 700; font-size: .76rem; }
  .k-f b { color: var(--text); font-size: .95rem; }
  .k-seg { display: flex; gap: 2px; }
  .k-seg i { flex: 1; height: 5px; border-radius: 3px; background: linear-gradient(90deg, color-mix(in srgb, var(--f) 55%, transparent) calc(var(--w) * 100%), rgba(203, 215, 235, .1) calc(var(--w) * 100%)); }
  .k-seg i.sitzt { background: var(--f); }
  .k-a { display: flex; flex-wrap: wrap; gap: 8px; }
  .kern.leise { display: flex; align-items: center; gap: 12px; padding: 13px 16px; border-style: dashed; background: var(--panel); text-decoration: none; color: inherit; }
  .kern.leise > :global(svg:last-child) { flex: none; color: var(--steel); }
  @media (hover: hover) and (pointer: fine) { .k-faecher a:hover { border-color: color-mix(in srgb, var(--f) 60%, var(--line)); } }
  @media (max-width: 700px) { .k-faecher { grid-template-columns: repeat(2, minmax(0, 1fr)); } .k-a > :global(*) { flex: 1 1 auto; } }
</style>
