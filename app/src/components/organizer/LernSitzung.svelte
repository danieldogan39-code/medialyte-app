<script lang="ts">
  // Lernsitzung im Vollbild: starten (was, in welchem Rhythmus) – und während sie läuft: großer Ring, Pause, Weiter, Beenden.
  import Icon from "../Icon.svelte";
  import Ring from "./Ring.svelte";
  import { org } from "../../lib/organizer/org.svelte";
  import { sitzung, RHYTHMEN } from "../../lib/organizer/sitzung.svelte";
  import { vorschlaege, lernStart } from "../../lib/organizer/lernvorschlag";
  import { router } from "../../lib/router.svelte";
  import { dauer, MIN } from "../../lib/organizer/zeit";
  import { fade, scale } from "svelte/transition";

  const l = $derived(sitzung.lauf), e = $derived(sitzung.einst);
  const farbe = $derived(!l ? "#8E7CFF" : l.phase === "fokus" ? org.farbe(l.ziel.fach_id, "#8E7CFF") : "#4FC7D4");
  const vor = $derived(l ? [] : vorschlaege());
  const eigener = $derived(!RHYTHMEN.some((r) => r.fokus === e.fokus && r.pause === e.pause));
  let fach = $state<string | null>(null), thema = $state("");
  const zu = () => (sitzung.offen = false);
  $effect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (ev.key === "Escape") zu();
      if (ev.key === " " && sitzung.lauf) { ev.preventDefault(); if (sitzung.lauf.phase === "fokus") sitzung.umschalten(); else sitzung.weiter(); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });
  function frei() {
    const f = org.fach(fach);
    lernStart({ art: "frei", titel: thema.trim() || (f ? `${f.name}: freies Lernen` : "Freies Lernen"), fach_id: fach });
  }
  const status = $derived(!l ? "" : l.phase === "pause" ? (l.lang ? "Große Pause" : "Pause") : l.phase === "bereit" ? "Pause vorbei seit" : l.halt ? "Angehalten" : l.ziel.ohnePause ? "Simulation läuft" : `Runde ${l.runde} · noch`);
  const hier = $derived(!!l?.ziel.pfad && router.pfad === l.ziel.pfad);
  const aufgabe = $derived(l?.ziel.aufgabe_id ? org.aufgaben.find((a) => a.id === l.ziel.aufgabe_id && !a.erledigt) ?? null : null);
</script>

<div class="ls" style="--f: {farbe}" transition:fade={{ duration: 200 }} role="dialog" aria-modal="true" aria-label="Lernsitzung">
  <div class="glut" aria-hidden="true"></div>
  <button class="zu btn btn--quiet btn--icon" aria-label={l ? "Verkleinern – der Timer läuft weiter" : "Schließen"} onclick={zu}><Icon name={l ? "down" : "x"} size={20} /></button>

  {#if l}
    <div class="mitte" in:scale={{ start: .94, duration: 380 }}>
      <small>{org.fach(l.ziel.fach_id)?.name ?? (l.phase === "fokus" ? "Fokus" : "Pause")}</small>
      <h2>{l.ziel.titel}</h2>
      <Ring wert={l.phase === "bereit" ? 1 : l.ziel.ohnePause ? 1 : 1 - sitzung.anteil} size={250} dicke={10} farbe={farbe}>
        <span class="zeit num">{l.ziel.ohnePause && l.phase === "fokus" ? sitzung.uhr(sitzung.abschnittMs) : (l.phase === "bereit" ? "+" : "") + sitzung.uhr()}</span>
        <span class="muted">{status}</span>
      </Ring>
      {#if !l.ziel.ohnePause}
        <div class="runden" aria-label="Runde {l.runde} von {e.runden} bis zur großen Pause">
          {#each Array(e.runden) as _, i}<i class:an={i < ((l.runde - 1) % e.runden) + (l.phase === "fokus" ? 0 : 1)} class:jetzt={l.phase === "fokus" && i === (l.runde - 1) % e.runden}></i>{/each}
        </div>
      {/if}
      {#if l.phase === "pause"}<p class="tipp">{sitzung.tipp}</p>{/if}

      <div class="knoepfe">
        {#if l.phase === "fokus"}
          <button class="btn btn--primary org-primary" onclick={() => sitzung.umschalten()}><Icon name={l.halt ? "play" : "pause"} size={16} fill={!!l.halt} />{l.halt ? "Weiter" : "Anhalten"}</button>
          {#if !l.ziel.ohnePause}<button class="btn" onclick={() => sitzung.pauseJetzt()}><Icon name="clock" size={16} />Pause jetzt</button>{/if}
        {:else}
          <button class="btn btn--primary org-primary" onclick={() => sitzung.weiter()}><Icon name="play" size={15} fill />{l.phase === "bereit" ? "Weiter lernen" : "Pause überspringen"}</button>
        {/if}
        {#if aufgabe}<button class="btn" onclick={async () => { await org.erledigen(aufgabe, true); sitzung.beenden(); }}><Icon name="check" size={16} />Erledigt</button>{/if}
        <button class="btn btn--quiet" onclick={() => sitzung.beenden()}>Beenden</button>
      </div>
      {#if l.ziel.pfad && !hier}<a class="hin" href={"#" + l.ziel.pfad} onclick={zu}>Zur {l.ziel.art === "lesen" ? "Lektion" : l.ziel.art === "arbeit" ? "Hausarbeit" : "Seite"}<Icon name="right" size={14} /></a>{/if}

      <div class="stand">
        <span><b class="num">{dauer(Math.floor(sitzung.gelerntMs / MIN))}</b><small>diese Sitzung</small></span>
        <span><b class="num">{dauer(Math.floor(sitzung.heuteMin))}</b><small>heute von {dauer(e.ziel)}</small></span>
        <span><b class="num">{sitzung.serie}</b><small>{sitzung.serie === 1 ? "Tag" : "Tage"} in Folge</small></span>
      </div>
    </div>
  {:else}
    <div class="start" in:scale={{ start: .96, duration: 320 }}>
      <small>Lerntimer</small>
      <h2>Was lernst du jetzt?</h2>
      <div class="seg" role="group" aria-label="Rhythmus">
        {#each RHYTHMEN as r (r.name)}
          <button class:on={e.fokus === r.fokus && e.pause === r.pause} onclick={() => sitzung.einstSpeichern({ ...e, fokus: r.fokus, pause: r.pause, lang: r.lang, runden: r.runden })}><b>{r.fokus} · {r.pause}</b><small>{r.name}</small></button>
        {/each}
        {#if eigener}<button class="on"><b>{e.fokus} · {e.pause}</b><small>Eigener</small></button>{/if}
      </div>
      <p class="muted klein">{e.fokus} Min. lernen, {e.pause} Min. Pause – nach {e.runden} Runden {e.lang} Min. große Pause. <a href="#/o/einstellungen" onclick={zu}>Ändern</a></p>

      {#if vor.length}
        <ul class="vor">
          {#each vor as v (v.id)}
            <li><button style="--f: {v.farbe}" onclick={() => lernStart(v.ziel)}>
              <span class="vi"><Icon name={v.icon} size={17} /></span>
              <span class="vt"><small>{v.kopf}</small><b>{v.titel}</b></span>
              <span class="vu">{v.unter}</span><Icon name="play" size={14} fill />
            </button></li>
          {/each}
        </ul>
      {/if}

      <div class="frei">
        <b>Frei lernen</b>
        <span class="muted klein">Für alles außerhalb der App: Skript, Übungsblatt, Hausarbeit.</span>
        {#if org.aktiveFaecher.length}
          <div class="chips">
            {#each org.aktiveFaecher as f (f.id)}<button class:on={fach === f.id} style="--f: {f.farbe}" onclick={() => (fach = fach === f.id ? null : f.id)}>{f.name}</button>{/each}
          </div>
        {/if}
        <div class="zeile">
          <input class="input" bind:value={thema} placeholder="Thema (optional)" maxlength="120" onkeydown={(ev) => { if (ev.key === "Enter") frei(); }}>
          <button class="btn btn--primary org-primary" onclick={frei}><Icon name="play" size={14} fill />Start</button>
        </div>
      </div>
      <p class="heute muted klein">Heute gelernt: <b class="num">{dauer(Math.floor(sitzung.heuteMin))}</b> von {dauer(e.ziel)}{sitzung.serie ? ` · ${sitzung.serie} ${sitzung.serie === 1 ? "Tag" : "Tage"} in Folge` : ""}</p>
    </div>
  {/if}
</div>

<style>
  .ls { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; background: #060B14; padding: calc(20px + env(safe-area-inset-top)) 18px calc(20px + env(safe-area-inset-bottom)); overflow-y: auto; overscroll-behavior: contain; }
  .glut { position: fixed; inset: 0; pointer-events: none; background: radial-gradient(620px circle at 50% 42%, color-mix(in srgb, var(--f) 20%, transparent), transparent 65%); animation: atmen 7s ease-in-out infinite; transition: background .8s ease; }
  @keyframes atmen { 50% { opacity: .55; transform: scale(1.06); } }
  .zu { position: fixed; top: calc(12px + env(safe-area-inset-top)); right: 12px; z-index: 1; }
  .mitte, .start { position: relative; display: grid; justify-items: center; gap: 16px; text-align: center; width: min(100%, 560px); }
  .mitte > small, .start > small { color: var(--f); font-weight: 600; letter-spacing: .08em; text-transform: uppercase; font-size: .78rem; }
  h2 { font-size: 1.4rem; max-width: 22ch; text-wrap: balance; }
  .zeit { font-size: 3.1rem; font-weight: 600; letter-spacing: -.03em; color: var(--text); line-height: 1; }
  .runden { display: flex; gap: 8px; }
  .runden i { width: 10px; height: 10px; border-radius: 50%; background: rgba(203, 215, 235, .16); transition: background-color .3s ease, box-shadow .3s ease; }
  .runden i.an { background: var(--f); }
  .runden i.jetzt { box-shadow: 0 0 0 2px var(--f) inset; }
  .tipp { color: var(--text-2); max-width: 34ch; }
  .knoepfe { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
  .hin { display: inline-flex; align-items: center; gap: 4px; color: var(--text-2); font-size: .9rem; min-height: 32px; }
  .stand { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: 100%; margin-top: 6px; padding-top: 16px; border-top: 1px solid var(--line); }
  .stand span { display: grid; gap: 2px; }
  .stand b { color: var(--text); font-size: 1.02rem; font-weight: 600; }
  .stand small { color: var(--steel); font-size: .76rem; }

  .start { justify-items: stretch; text-align: left; gap: 12px; }
  .start > small, .start h2 { justify-self: center; text-align: center; }
  .seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; }
  .seg button { display: grid; gap: 1px; padding: 10px 8px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text-2); font: inherit; cursor: pointer; transition: border-color .2s ease, background-color .2s ease; }
  .seg button b { color: var(--text); font-size: 1.05rem; }
  .seg button small { color: var(--steel); font-size: .76rem; }
  .seg button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 16%, var(--panel)); }
  .klein { font-size: .86rem; }
  .start > p.klein { text-align: center; }
  .vor { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 8px; }
  .vor button { width: 100%; display: grid; grid-template-columns: 38px minmax(0, 1fr) auto 16px; align-items: center; gap: 12px; padding: 10px 14px 10px 10px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel);
    color: var(--text-2); font: inherit; text-align: left; cursor: pointer; transition: border-color .2s ease, transform .4s var(--feder-schnell); }
  .vor button:active { transform: scale(.98); }
  .vi { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--f) 18%, transparent); color: var(--f); }
  .vt { display: grid; line-height: 1.3; min-width: 0; }
  .vt small { color: var(--steel); font-size: .76rem; }
  .vt b { color: var(--text); font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .vu { color: var(--steel); font-size: .8rem; white-space: nowrap; }
  .frei { display: grid; gap: 8px; padding: 14px; border-radius: 16px; border: 1px dashed var(--line-2); margin-top: 4px; }
  .frei > b { color: var(--text); font-weight: 600; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chips button { min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--text-2); font: inherit; font-size: .86rem; cursor: pointer; }
  .chips button.on { border-color: var(--f); background: color-mix(in srgb, var(--f) 20%, transparent); color: var(--text); }
  .zeile { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  .heute { text-align: center; margin-top: 2px; }
  .heute b { color: var(--text); }
  @media (hover: hover) and (pointer: fine) { .vor button:hover, .seg button:hover { border-color: color-mix(in srgb, var(--f) 55%, transparent); } }
  @media (max-width: 480px) { .zeit { font-size: 2.7rem; } h2 { font-size: 1.22rem; } .ls { place-items: start center; } .mitte, .start { margin-block: auto; } }
  @media (prefers-reduced-motion: reduce) { .glut { animation: none; } }
</style>
