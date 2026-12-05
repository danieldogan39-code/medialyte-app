<script lang="ts">
  // Vorbereitung auf ein Zwischenziel (z. B. einen Bonustest): was verlangt wird, was mitzubringen ist,
  // der Stoff der betroffenen Kapitel mit Stand je Lektion und der Kurztest im Format des Tests.
  import Icon from "../../../components/Icon.svelte";
  import { lernen } from "../../../lib/lernen/lernen.svelte";
  import { KURSE, type KursId } from "../../../lib/lernen/typen";
  import { md } from "../../../lib/lernen/md";
  import { org } from "../../../lib/organizer/org.svelte";
  import { dm, tagKey, wt } from "../../../lib/organizer/zeit";
  import { lies } from "../../../lib/speicher";

  let { kurs: kid, ziel: zid }: { kurs: KursId; ziel: string } = $props();
  const kopf = KURSE.find((k) => k.id === kid)!;
  const kurs = $derived(lernen.kurse[kid] ?? null);
  const z = $derived(kurs?.ziele?.find((x) => x.id === zid) ?? null);
  const heute = $derived(tagKey(org.jetzt));
  const tage = $derived(z ? Math.round((new Date(z.wann + "T12:00:00").getTime() - new Date(heute + "T12:00:00").getTime()) / 86_400_000) : 0);
  const wann = $derived(!z ? "" : tage < 0 ? "vorbei" : tage === 0 ? "heute" : tage === 1 ? "morgen" : `in ${tage} Tagen`);
  const kapitel = $derived(kurs && z ? kurs.kapitel.filter((c) => z.kapitel.includes(c.id)) : []);
  const stand = $derived(kapitel.map((c) => {
    const lek = c.lektionen.filter((l) => l.art !== "uebung");
    const zeilen = lek.map((l) => ({ l, g: lernen.gelesen(kid, l.id), w: lernen.lektionStand(kurs!, l) }));
    return { c, zeilen, sitzt: zeilen.filter((x) => x.g && x.w >= 0.75).length, offen: zeilen.filter((x) => !x.g).length, min: zeilen.filter((x) => !x.g).reduce((n, x) => n + x.l.dauer_min, 0) };
  }));
  const gesamt = $derived({ lek: stand.reduce((n, s) => n + s.zeilen.length, 0), sitzt: stand.reduce((n, s) => n + s.sitzt, 0), offen: stand.reduce((n, s) => n + s.offen, 0), min: stand.reduce((n, s) => n + s.min, 0) });
  // Weg für Einsteiger: Etappen mit ganz einfacher Erklärung und den Lektionen in der richtigen Reihenfolge
  const lekVon = $derived(new Map((kurs?.kapitel ?? []).flatMap((c) => c.lektionen.map((l) => [l.id, l] as const))));
  const weg = $derived((z?.weg ?? []).map((w) => ({ w, schritte: w.schritte.flatMap((x) => { const l = lekVon.get(x.l); return l ? [{ x, l, g: lernen.gelesen(kid, l.id), st: lernen.lektionStand(kurs!, l) }] : []; }) })));
  const wegSchritte = $derived(weg.filter((e) => !e.w.optional).flatMap((e) => e.schritte));
  const wegMin = $derived({ kern: wegSchritte.filter((s) => s.x.kern && !s.g).reduce((n, s) => n + s.l.dauer_min, 0), alle: wegSchritte.filter((s) => !s.g).reduce((n, s) => n + s.l.dauer_min, 0),
    kernZahl: wegSchritte.filter((s) => s.x.kern).length, kernDa: wegSchritte.filter((s) => s.x.kern && s.g).length, zahl: wegSchritte.length, da: wegSchritte.filter((s) => s.g).length });
  const wegWeiter = $derived(wegSchritte.find((s) => !s.g) ?? null);
  const etappeJetzt = $derived(weg.findIndex((e) => e.schritte.some((s) => !s.g)));
  const weiter = $derived(stand.flatMap((s) => s.zeilen).find((x) => !x.g) ?? stand.flatMap((s) => s.zeilen).find((x) => x.w < 0.75) ?? null);
  // Ergebnisse der Kurztests auf diesem Gerät (Pruefung.svelte schreibt sie)
  const laeufe = $derived(lies<{ t: string; r: number; n: number; s: number }[]>(`lern:kurz:${kid}:${zid}`, []));
  const std = (min: number) => (min >= 60 ? `${(Math.round(min / 6) / 10).toLocaleString("de-DE")} Std.` : `${min} Min.`);
</script>

<div class="zs" style="--f: {kopf.farbe}">
  <a class="zurueck" href="#/o/lernen"><Icon name="left" size={15} />Lernen</a>
  {#if !kurs}
    <p class="muted">Kurs wird geladen …</p>
  {:else if !z}
    <p class="muted">Dieses Zwischenziel gibt es nicht (mehr).</p>
  {:else}
    <header class="kopf card">
      <span class="ic"><Icon name="target" size={24} /></span>
      <div>
        <small>{kopf.titel}</small>
        <h1>{z.titel}</h1>
        <p class="wann"><b>{wt(z.wann + "T12:00:00")}, {dm(z.wann + "T12:00:00")}</b> · {wann} · {z.punkte} {z.punkte === 1 ? "Punkt" : "Punkte"} Bonus</p>
      </div>
    </header>

    {#if z.text}<section class="card text md">{@html md(z.text)}</section>{/if}

    {#if z.mitbringen?.length}
      <section class="card">
        <h2><Icon name="check" size={16} />Mitbringen</h2>
        <ul class="mit">{#each z.mitbringen as m}<li class="md">{@html md(m)}</li>{/each}</ul>
      </section>
    {/if}

    {#if weg.length}
      <section class="card wegkopf">
        <h2><Icon name="sparkles" size={16} />Dein Weg – Start bei null</h2>
        <p class="muted">Geh die Etappen der Reihe nach durch. Jede beginnt mit einer Erklärung in ganz einfachen Worten; danach liest du die Lektion und übst mit leichten Fragen. <b>★ = das Mindeste</b>, wenn die Zeit knapp wird.</p>
        <p class="zeit"><span><b class="num">{wegMin.kernDa}/{wegMin.kernZahl}</b> ★-Lektionen gelesen{wegMin.kern ? ` · noch etwa ${std(wegMin.kern)}` : ""}</span><span><b class="num">{wegMin.da}/{wegMin.zahl}</b> vom ganzen Weg{wegMin.alle ? ` · noch etwa ${std(wegMin.alle)}` : ""}</span></p>
        {#if wegWeiter}<a class="weiter" href={`#/o/lernen/${kid}/${wegWeiter.l.id}`}><span><small>Hier geht es weiter</small><b>{wegWeiter.l.titel}</b></span><Icon name="right" size={16} /></a>{/if}
      </section>
      {#each weg as e, i (i)}
        <section class="card etappe" class:optional={e.w.optional} class:jetzt={i === etappeJetzt}>
          <h2><span class="nr num">{e.w.optional ? "+" : i + 1}</span>{e.w.titel}{#if e.schritte.length && e.schritte.every((s) => s.g)}<em class="ok"><Icon name="check" size={13} />gelesen</em>{/if}</h2>
          {#if e.w.text}
            <details open={i === etappeJetzt || (etappeJetzt < 0 && i === 0)}><summary>Ganz einfach erklärt</summary><div class="md einfach">{@html md(e.w.text)}</div></details>
          {/if}
          <ol class="lek">
            {#each e.schritte as s (s.l.id)}
              <li class:fertig={s.g && s.st >= 0.75} class:halb={s.g && s.st < 0.75}>
                <a href={`#/o/lernen/${kid}/${s.l.id}`}>
                  <span class="pkt">{#if s.g && s.st >= 0.75}<Icon name="check" size={13} />{/if}</span>
                  <span class="lt">{#if s.x.kern}<em class="stern" title="Gehört zum kürzesten Weg">★</em>{/if}{s.l.titel}{#if s.x.warum}<small class="md">{@html md(s.x.warum)}</small>{/if}</span>
                  <span class="lw num">{s.g ? Math.round(s.st * 100) + " %" : `${s.l.dauer_min} Min.`}</span>
                </a>
                <a class="ueb" href={`#/o/lernen/abfrage/lektion/${kid}/${s.l.id}`} title="Fragen zu dieser Lektion, die leichten zuerst">Leicht üben</a>
              </li>
            {/each}
          </ol>
        </section>
      {/each}
    {/if}

    <section class="card test">
      <div>
        <h2><Icon name="clock" size={16} />Üben wie im Test</h2>
        <p class="muted">{z.test ? `${z.test.fragen} Fragen mit je einer richtigen Antwort, ${z.test.minuten} Minuten, ${z.test.punkteJe.toLocaleString("de-DE")} Punkte je richtiger Antwort.` : "Kurztest mit Fragen aus genau diesen Kapiteln."} Rechenaufgaben kommen als Auswahl aus vier Ergebnissen – rechne auf Papier, dann wähle.</p>
        {#if laeufe.length}<p class="laeufe">Bisher: {#each laeufe.slice(-6) as l, i}<span class="num" class:gut={l.r / l.n >= 0.7}>{l.r}/{l.n}</span>{/each}</p>{/if}
      </div>
      <a class="btn btn--primary org-primary" href={`#/o/lernen/pruefung/${kid}/kurz/${zid}`}><Icon name="play" size={14} fill />Kurztest öffnen</a>
    </section>

    {#if !weg.length}
    <section class="card">
      <h2><Icon name="buch" size={16} />Der Stoff</h2>
      <p class="muted">{gesamt.sitzt} von {gesamt.lek} Lektionen sitzen{gesamt.offen ? ` · ${gesamt.offen} noch nicht gelesen (etwa ${std(gesamt.min)})` : ""}.</p>
      {#if weiter}<a class="weiter" href={`#/o/lernen/${kid}/${weiter.l.id}`}><span><small>{weiter.g ? "Festigen" : "Hier geht es weiter"}</small><b>{weiter.l.titel}</b></span><Icon name="right" size={16} /></a>{/if}
      {#each stand as s (s.c.id)}
        <h3>{s.c.titel} <span class="num">{s.sitzt}/{s.zeilen.length}</span></h3>
        <ol class="lek">
          {#each s.zeilen as x (x.l.id)}
            <li class:fertig={x.g && x.w >= 0.75} class:halb={x.g && x.w < 0.75}>
              <a href={`#/o/lernen/${kid}/${x.l.id}`}>
                <span class="pkt">{#if x.g && x.w >= 0.75}<Icon name="check" size={13} />{/if}</span>
                <span class="lt">{#if x.l.art === "lerncheck"}<em>Lerncheck</em>{/if}{x.l.titel}</span>
                <span class="lw num">{x.g ? Math.round(x.w * 100) + " %" : `${x.l.dauer_min} Min.`}</span>
              </a>
            </li>
          {/each}
        </ol>
      {/each}
    </section>

    {:else}
      <details class="card alles"><summary>Alle {gesamt.lek} Lektionen der beiden Kapitel ({gesamt.sitzt} sitzen)</summary>
        {#each stand as s (s.c.id)}
          <h3>{s.c.titel} <span class="num">{s.sitzt}/{s.zeilen.length}</span></h3>
          <ol class="lek">
            {#each s.zeilen as x (x.l.id)}
              <li class:fertig={x.g && x.w >= 0.75} class:halb={x.g && x.w < 0.75}>
                <a href={`#/o/lernen/${kid}/${x.l.id}`}><span class="pkt">{#if x.g && x.w >= 0.75}<Icon name="check" size={13} />{/if}</span><span class="lt">{x.l.titel}</span><span class="lw num">{x.g ? Math.round(x.w * 100) + " %" : `${x.l.dauer_min} Min.`}</span></a>
              </li>
            {/each}
          </ol>
        {/each}
      </details>
    {/if}
    <section class="mehr">
      <a class="btn" href={`#/o/lernen/formeln/${kid}`}><Icon name="sigma" size={15} />Formelblatt</a>
      <a class="btn" href="#/o/lernen/notfall" title="Dort kannst du diese Kapitel bis zum Termin im Lernplan vorziehen"><Icon name="target" size={15} />Im Lernplan vorziehen</a>
      <a class="btn" href={`#/o/lernen/${kid}`}><Icon name="right" size={15} />Zum Kurs</a>
    </section>
  {/if}
</div>

<style>
  .zs { max-width: 760px; margin: 0 auto; display: grid; gap: 14px; }
  .zurueck { display: inline-flex; align-items: center; gap: 6px; color: var(--steel); font-size: 14px; text-decoration: none; justify-self: start; }
  .card { padding: 18px; }
  .kopf { display: flex; gap: 14px; align-items: flex-start; border-color: color-mix(in srgb, var(--f) 45%, transparent); background: color-mix(in srgb, var(--f) 7%, var(--panel)); }
  .kopf .ic { flex: none; width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--f); }
  .kopf small { color: var(--steel); font-size: 13px; }
  h1 { margin: 2px 0 4px; font-size: 22px; line-height: 1.25; }
  .wann { margin: 0; color: var(--text-2); font-size: 15px; }
  h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 16px; }
  h3 { display: flex; justify-content: space-between; gap: 10px; margin: 16px 0 6px; font-size: 14px; color: var(--text-2); }
  h3 span { color: var(--steel); font-weight: 500; }
  .text :global(p) { margin: 0 0 8px; } .text :global(p:last-child) { margin-bottom: 0; }
  .mit { margin: 0; padding-left: 20px; display: grid; gap: 4px; } .mit :global(p) { margin: 0; }
  .test { display: flex; gap: 16px; align-items: center; justify-content: space-between; }
  .test p { margin: 0; } .test .btn { flex: none; }
  .laeufe { margin-top: 8px !important; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; color: var(--steel); font-size: 13.5px; }
  .laeufe span { padding: 2px 8px; border-radius: 999px; background: var(--hover); color: var(--text-2); } .laeufe span.gut { color: var(--ok); }
  .weiter { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; padding: 12px 14px; border-radius: 14px; border: 1px solid color-mix(in srgb, var(--f) 45%, transparent); background: color-mix(in srgb, var(--f) 8%, transparent); color: var(--text); text-decoration: none; }
  .weiter span { display: grid; min-width: 0; } .weiter small { color: var(--steel); font-size: 12.5px; }
  .lek { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .lek a { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 9px 8px; border-radius: 10px; color: var(--text); text-decoration: none; font-size: 14.5px; }
  .lek .pkt { width: 18px; height: 18px; border-radius: 999px; border: 1.5px solid var(--line-2); display: grid; place-items: center; }
  .lek li.halb .pkt { border-color: var(--warn); } .lek li.fertig .pkt { border-color: var(--ok); background: color-mix(in srgb, var(--ok) 22%, transparent); color: var(--ok); }
  .lek em { font-style: normal; font-size: 11.5px; color: var(--steel); margin-right: 6px; text-transform: uppercase; letter-spacing: .04em; }
  .lek .lw { color: var(--steel); font-size: 13px; }
  .mehr { display: flex; flex-wrap: wrap; gap: 8px; }
  .wegkopf .zeit { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 10px 0 0; color: var(--text-2); font-size: 14px; }
  .etappe h2 { gap: 10px; } .etappe .nr { flex: none; width: 26px; height: 26px; border-radius: 9px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--f); font-size: 14px; }
  .etappe.jetzt { border-color: color-mix(in srgb, var(--f) 55%, transparent); }
  .etappe.optional { opacity: .92; } .etappe.optional .nr { background: var(--hover); color: var(--steel); }
  .etappe h2 .ok { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; font-style: normal; font-size: 12.5px; font-weight: 500; color: var(--ok); }
  details > summary { cursor: pointer; color: var(--f); font-size: 14px; font-weight: 600; padding: 4px 0; list-style-position: inside; }
  .alles > summary { color: var(--text-2); font-weight: 500; }
  .einfach { margin: 6px 0 10px; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--f) 7%, transparent); font-size: 15px; line-height: 1.55; }
  .einfach :global(p) { margin: 0 0 8px; } .einfach :global(p:last-child) { margin-bottom: 0; } .einfach :global(ul), .einfach :global(ol) { margin: 0 0 8px; padding-left: 20px; }
  .etappe .lek li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px; }
  .lek .lt small { display: block; color: var(--steel); font-size: 12.5px; margin-top: 1px; } .lek .lt small :global(p) { margin: 0; }
  .lek .stern { color: var(--warn); margin-right: 5px; font-size: 13px; text-transform: none; letter-spacing: 0; }
  .lek .ueb { display: inline-block; padding: 6px 10px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--text-2); font-size: 12.5px; white-space: nowrap; }
  @media (hover: hover) and (pointer: fine) { .lek a:hover { background: var(--hover); } .lek .ueb:hover { color: var(--text); border-color: var(--f); } }
  @media (max-width: 640px) { .etappe .lek li { grid-template-columns: minmax(0, 1fr); gap: 0; } .lek .ueb { justify-self: start; margin: 0 0 8px 38px; } }
  @media (max-width: 640px) { .test { flex-direction: column; align-items: stretch; } .test .btn { justify-content: center; } .mehr .btn { flex: 1 1 100%; justify-content: center; } h1 { font-size: 20px; } }
</style>
