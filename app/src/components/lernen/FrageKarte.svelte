<script lang="ts">
  // Eine Abfrage: Multiple Choice, Richtig/Falsch, Rechenaufgabe, Buchungssatz, Zuordnung, Reihenfolge, Karteikarte, Freitext.
  // modus „lernen“: sofort Rückmeldung mit Erklärung. modus „pruefung“: Antwort wird nur gespeichert.
  // Im Lernmodus gibt es bei Rechen-, Buchungs- und Tabellenaufgaben gestufte Hilfe: erst ein Hinweis, dann der nächste Schritt,
  // die Lösung erst ganz am Ende. Wer Hilfe nimmt, bekommt die Aufgabe höchstens als „halb gewusst“ gewertet – sie kommt morgen wieder.
  import Icon from "../Icon.svelte";
  import TabelleFrage from "./TabelleFrage.svelte";
  import Baustein from "./Baustein.svelte";
  import { md, mdZeile } from "../../lib/lernen/md";
  import { bewerten, de, gewertet, loesungText, teilpunkte, toleranz, zufall, type Antwort } from "../../lib/lernen/pruefen";
  import { hatStufen, hilfeStufen } from "../../lib/lernen/hilfe";
  import type { Frage, KursId, Lektion } from "../../lib/lernen/typen";
  import { fachwoerter } from "../../lib/lernen/fachwort";
  import { lernen } from "../../lib/lernen/lernen.svelte";
  // lektion und kurs: woher die Frage stammt – daraus kommt der Ansatz für die erste Hilfestufe. onfertig bekommt als Drittes, wie viele Hilfen genutzt wurden.
  let { frage, modus = "lernen", seed = 1, lektion = null, kurs = null, onfertig }: { frage: Frage; modus?: "lernen" | "pruefung"; seed?: number; lektion?: Lektion | null; kurs?: KursId | null; onfertig: (anteil: number, a: Antwort, hilfe: number) => void } = $props();

  // gemischte Reihenfolge, stabil je Anzeige
  function mischen(n: number) { const z = zufall(seed * 7919 + n), a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(z.r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const ordnung = $derived(frage.typ === "mc" ? mischen(frage.optionen.length) : frage.typ === "reihe" ? mischen(frage.elemente.length) : []);

  let wahl = $state<number[]>([]);
  let wahrWahl = $state<boolean | null>(null);
  let text = $state("");
  let soll = $state<[string, string][]>([["", ""]]), haben = $state<[string, string][]>([["", ""]]);
  let zu = $state<(number | null)[]>([]);
  let folge = $state<number[]>([]);
  let aufgedeckt = $state(false), freiText = $state("");
  let tab = $state<string[]>([]);
  let ergebnis = $state<{ anteil: number; a: Antwort } | null>(null);
  let feld = $state<HTMLInputElement>();
  // Hilfe: gezeigte Stufen, in Tabellen aufgedeckte Felder; geloest = Lösung angefordert, mitHilfe = richtig, aber nicht allein
  const stufen = $derived(modus === "lernen" ? hilfeStufen(frage, lektion, kurs === "mathe") : []);
  let gezeigt = $state(0), tabHilfe = $state(0), tabVoll = $state(false), geloest = $state(false), mitHilfe = $state(false);
  // geraten: selbst angegeben, dass man unsicher war – richtig geraten zählt dann nur halb (kein Aufstieg im Kasten, kommt gleich nochmal)
  let geraten = $state(false);
  // Erst selbst denken: Bei Ankreuzfragen sind die Antworten zuerst verdeckt. Wer die Antwort im Kopf sucht, bevor er Auswahl sieht,
  // merkt sie sich viel besser – und kann nicht nur „wiedererkennen“ oder raten.
  let gedacht = $state(false);
  const erstDenken = $derived(modus === "lernen" && frage.typ === "mc" && frage.optionen.length >= 3 && !gedacht);
  let tabelle = $state<{ aufdecken: () => boolean }>();
  const gestuft = $derived(modus === "lernen" && hatStufen(frage));
  const genutzt = $derived(gezeigt + tabHilfe);

  $effect(() => {
    frage; tab = []; wahl = []; wahrWahl = null; text = ""; soll = [["", ""]]; haben = [["", ""]]; aufgedeckt = false; freiText = ""; ergebnis = null;
    gezeigt = 0; tabHilfe = 0; tabVoll = false; geloest = false; mitHilfe = false; geraten = false; gedacht = false;
    zu = frage.typ === "zuordnen" ? frage.elemente.map(() => null) : [];
    folge = frage.typ === "reihe" ? [...ordnung] : [];
    if (frage.typ === "buchung") { soll = frage.soll.map(() => ["", ""] as [string, string]); haben = frage.haben.map(() => ["", ""] as [string, string]); }
    if (frage.typ === "zahl") queueMicrotask(() => feld?.focus({ preventScroll: true }));
  });

  const mehrere = $derived(frage.typ === "mc" && frage.richtig.length > 1);
  const bereit = $derived.by(() => {
    switch (frage.typ) {
      case "mc": return wahl.length > 0;
      case "wahr": return wahrWahl != null;
      case "zahl": return text.trim().length > 0;
      case "buchung": return soll.some(([k, b]) => k && b) && haben.some(([k, b]) => k && b);
      case "zuordnen": return zu.every((x) => x != null);
      case "reihe": return true;
      case "tabelle": return tab.some((t) => t?.trim());
      default: return false;
    }
  });

  function antwortVon(): Antwort {
    switch (frage.typ) {
      case "mc": return { typ: "mc", wahl };
      case "wahr": return { typ: "wahr", wahl: !!wahrWahl };
      case "zahl": return { typ: "zahl", text };
      case "buchung": return { typ: "buchung", soll, haben };
      case "zuordnen": return { typ: "zuordnen", wahl: zu };
      case "reihe": return { typ: "reihe", folge };
      case "tabelle": return { typ: "tabelle", werte: [...tab] };
      default: return { typ: "selbst", note: 0 };
    }
  }
  function pruefen() {
    if (!bereit || ergebnis) return;
    const a = antwortVon(), anteil = modus === "pruefung" ? teilpunkte(frage, a) : bewerten(frage, a);
    if (modus === "pruefung") { onfertig(anteil, a, 0); return; }
    // mit Hilfe gelöst zählt höchstens als halb gewusst (ein einfacher Tipp bei Ankreuzaufgaben kostet nichts)
    mitHilfe = gestuft && genutzt > 0 && anteil >= 1;
    ergebnis = { anteil: (gestuft && genutzt > 0) || geraten ? Math.min(anteil, 0.5) : anteil, a };
  }
  function selbst(note: 0 | 1 | 2) { const a: Antwort = { typ: "selbst", note }; onfertig(bewerten(frage, a), a, 0); }
  function weiter() { if (ergebnis) onfertig(ergebnis.anteil, ergebnis.a, gestuft ? genutzt + (geloest ? 1 : 0) : 0); }
  function naechsteHilfe() { if (!ergebnis && gezeigt < stufen.length) gezeigt++; }
  function feldAufdecken() { if (ergebnis) return; if (!tabelle?.aufdecken()) tabVoll = true; }
  /** Lösung anfordern: die Aufgabe gilt als nicht gewusst und kommt gleich noch einmal */
  function loesungZeigen() { if (ergebnis) return; geloest = true; ergebnis = { anteil: 0, a: antwortVon() }; }
  function mcKlick(i: number) {
    if (ergebnis) return;
    if (mehrere) wahl = wahl.includes(i) ? wahl.filter((x) => x !== i) : [...wahl, i];
    else wahl = [i];
  }
  function schiebe(i: number, d: -1 | 1) { const j = i + d; if (j < 0 || j >= folge.length || ergebnis) return; const f = [...folge]; [f[i], f[j]] = [f[j], f[i]]; folge = f; }

  // Tastatur: 1–9 wählt, Enter prüft bzw. geht weiter
  $effect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (erstDenken && (e.key === "Enter" || e.key === " ") && !t?.closest?.("input, textarea, select")) { e.preventDefault(); gedacht = true; return; }
      if (e.key === "Enter" && !e.shiftKey && !t?.closest?.("textarea")) { if (ergebnis) { e.preventDefault(); weiter(); } else if (bereit) { e.preventDefault(); pruefen(); } return; }
      if (t?.closest?.("input, textarea, select")) return;
      if (e.key.toLowerCase() === "h" && !e.metaKey && !e.ctrlKey && !e.altKey && stufen.length) { naechsteHilfe(); return; }
      const n = Number(e.key);
      if (frage.typ === "mc" && !erstDenken && n >= 1 && n <= ordnung.length) mcKlick(ordnung[n - 1]);
      if (frage.typ === "wahr" && !ergebnis) { if (e.key === "1" || e.key.toLowerCase() === "r") wahrWahl = true; if (e.key === "2" || e.key.toLowerCase() === "f") wahrWahl = false; }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });

  const richtigText = $derived(loesungText(frage));
</script>

<!-- Fachwörter zum Antippen: nur beim Lernen, nicht in der Prüfungssimulation -->
<div class="fk" use:fachwoerter={modus === "lernen" && kurs ? lernen.kurse[kurs]?.glossar : null} class:ok={ergebnis?.anteil === 1} class:halb={mitHilfe} class:geloest class:falsch={ergebnis && ergebnis.anteil < 1 && !mitHilfe && !geloest}>
  <div class="frage md">{@html md(frage.frage)}</div>
  {#if frage.material?.length}<div class="material">{#each frage.material as b}<Baustein {b} farbe="#8B7CF7" />{/each}</div>{/if}

  {#if frage.typ === "mc" && erstDenken}
    <div class="denken">
      <p><b>Erst selbst denken:</b> Sag dir die Antwort leise im Kopf, bevor du die Auswahl siehst. So bleibt sie viel besser hängen als durch Wiedererkennen.</p>
      <button class="btn btn--primary org-primary" onclick={() => (gedacht = true)}>Ich habe eine Antwort im Kopf – Auswahl zeigen</button>
    </div>
  {:else if frage.typ === "mc"}
    {#if mehrere}<p class="hinweis">Mehrere Antworten sind richtig – wähle alle.</p>{/if}
    <div class="opts">
      {#each ordnung as i, n}
        {@const gewaehlt = wahl.includes(i)}
        {@const istRichtig = frage.richtig.includes(i)}
        <button class="opt" class:an={gewaehlt} class:r={ergebnis && istRichtig} class:f={ergebnis && gewaehlt && !istRichtig} onclick={() => mcKlick(i)} disabled={!!ergebnis}>
          <span class="nr">{n + 1}</span><span class="md">{@html mdZeile(frage.optionen[i])}</span>
          {#if ergebnis && istRichtig}<Icon name="check" size={16} />{/if}
        </button>
      {/each}
    </div>
  {:else if frage.typ === "wahr"}
    <div class="zwei">
      <button class="opt" class:an={wahrWahl === true} class:r={ergebnis && frage.wahr} class:f={ergebnis && wahrWahl === true && !frage.wahr} onclick={() => !ergebnis && (wahrWahl = true)} disabled={!!ergebnis}><span class="nr">R</span>Richtig</button>
      <button class="opt" class:an={wahrWahl === false} class:r={ergebnis && !frage.wahr} class:f={ergebnis && wahrWahl === false && frage.wahr} onclick={() => !ergebnis && (wahrWahl = false)} disabled={!!ergebnis}><span class="nr">F</span>Falsch</button>
    </div>
  {:else if frage.typ === "zahl"}
    <label class="zahl">
      <input bind:this={feld} class="input num" inputmode="decimal" autocomplete="off" placeholder="Ergebnis" bind:value={text} disabled={!!ergebnis} />
      {#if frage.einheit}<span>{frage.einheit}</span>{/if}
    </label>
    <p class="hinweis">Komma oder Punkt, beides geht. Gewertet wird auf {de(toleranz(frage), 4)} genau.</p>
  {:else if frage.typ === "buchung"}
    <div class="bs">
      <div class="bs__s"><b>Soll</b>
        {#each soll as z, i}<div class="bs__z"><select class="input" bind:value={z[0]} disabled={!!ergebnis}><option value="">Konto …</option>{#each frage.konten as k}<option>{k}</option>{/each}</select><input class="input num" inputmode="decimal" placeholder="Betrag" bind:value={z[1]} disabled={!!ergebnis} /></div>{/each}
      </div>
      <span class="anw">an</span>
      <div class="bs__s"><b>Haben</b>
        {#each haben as z, i}<div class="bs__z"><select class="input" bind:value={z[0]} disabled={!!ergebnis}><option value="">Konto …</option>{#each frage.konten as k}<option>{k}</option>{/each}</select><input class="input num" inputmode="decimal" placeholder="Betrag" bind:value={z[1]} disabled={!!ergebnis} /></div>{/each}
      </div>
    </div>
    <p class="hinweis">{frage.soll.length} Soll- und {frage.haben.length} Habenbuchung{frage.haben.length > 1 ? "en" : ""}.</p>
  {:else if frage.typ === "zuordnen"}
    <div class="zo">
      {#each frage.elemente as [e, g], i}
        <div class="zo__z" class:r={ergebnis && zu[i] === g} class:f={ergebnis && zu[i] !== g}>
          <span class="md">{@html mdZeile(e)}</span>
          <div class="seg">{#each frage.gruppen as gr, j}<button class:an={zu[i] === j} onclick={() => { if (!ergebnis) { const z = [...zu]; z[i] = j; zu = z; } }} disabled={!!ergebnis}>{@html mdZeile(gr)}</button>{/each}</div>
        </div>
      {/each}
    </div>
  {:else if frage.typ === "reihe"}
    <ol class="rh">
      {#each folge as e, i (e)}
        <li class:r={ergebnis && e === i} class:f={ergebnis && e !== i}><span class="md">{@html mdZeile(frage.elemente[e])}</span>
          <span class="pf"><button aria-label="Nach oben" onclick={() => schiebe(i, -1)} disabled={i === 0 || !!ergebnis}><Icon name="left" size={14} /></button><button aria-label="Nach unten" onclick={() => schiebe(i, 1)} disabled={i === folge.length - 1 || !!ergebnis}><Icon name="right" size={14} /></button></span></li>
      {/each}
    </ol>
  {:else if frage.typ === "tabelle"}
    <TabelleFrage bind:this={tabelle} {frage} bind:werte={tab} bind:geholfen={tabHilfe} fertig={!!ergebnis} {seed} />
  {:else if frage.typ === "karte" || frage.typ === "frei"}
    {#if frage.typ === "frei" && !aufgedeckt}<textarea class="input" rows="5" placeholder="Schreib deine Antwort wie in der Klausur – dann vergleichen." bind:value={freiText}></textarea>{/if}
    {#if !aufgedeckt}
      <button class="btn btn--primary org-primary zeigen" onclick={() => (aufgedeckt = true)}>{frage.typ === "frei" ? "Mit Musterlösung vergleichen" : "Antwort zeigen"}</button>
    {:else}
      <div class="loes md">{@html md(frage.antwort)}</div>
      {#if frage.erkl}<div class="erkl md">{@html md(frage.erkl)}</div>{/if}
      <p class="hinweis">Sei ehrlich zu dir – davon hängt ab, wann die Frage wiederkommt.</p>
      <div class="selbst">
        <button class="btn s0" onclick={() => selbst(0)}>Nicht gewusst</button>
        <button class="btn s1" onclick={() => selbst(1)}>Teilweise</button>
        <button class="btn s2" onclick={() => selbst(2)}>Gewusst</button>
      </div>
    {/if}
  {/if}

  {#if frage.typ !== "karte" && frage.typ !== "frei"}
    {#if gezeigt > 0}
      <ol class="hilfen" aria-label="Hilfe">
        {#each stufen.slice(0, gezeigt) as st, i (i)}<li class={st.art}><small>{st.titel}</small><div class="md">{@html md(st.md)}</div></li>{/each}
      </ol>
    {/if}
    {#if !ergebnis}
      <div class="aktion">
        {#if modus === "lernen" && (stufen.length || gestuft)}
          <div class="hilfe-a">
            {#if gezeigt < stufen.length}<button class="btn btn--s hb" onclick={naechsteHilfe} title="Taste H"><Icon name="hilfe" size={15} />{!gestuft ? "Tipp" : gezeigt === 0 ? "Hilfe" : "Nächster Hinweis"}{#if stufen.length > 1}<span class="num">{gezeigt + 1}/{stufen.length}</span>{/if}</button>{/if}
            {#if frage.typ === "tabelle" && !tabVoll}<button class="btn btn--s hb" onclick={feldAufdecken}><Icon name="eye" size={15} />Ein Feld aufdecken</button>{/if}
            {#if gestuft && gezeigt >= stufen.length}<button class="btn btn--s btn--quiet" onclick={loesungZeigen}>Lösung zeigen</button>{/if}
          </div>
        {/if}
        {#if modus === "lernen"}<label class="geraten" title="Ehrlich sein lohnt sich: Geraten zählt nur halb, die Frage kommt gleich noch einmal."><input type="checkbox" bind:checked={geraten} />Unsicher / geraten</label>{/if}
        <button class="btn btn--primary org-primary" disabled={!bereit} onclick={pruefen}>{modus === "pruefung" ? "Antwort speichern" : "Prüfen"}</button>
      </div>
      {#if gestuft && genutzt > 0}<p class="hinweis hh">Mit Hilfe gelöst zählt als halb gewusst – die Aufgabe kommt morgen noch einmal.</p>{/if}
    {:else}
      <div class="rueck" role="status">
        <b class="titel">{#if geloest}<Icon name="eye" size={18} />Lösung{:else if geraten && bewerten(frage, ergebnis.a) >= 1}<Icon name="check" size={18} />Richtig – aber geraten{:else if mitHilfe}<Icon name="check" size={18} />Richtig – mit Hilfe{:else if ergebnis.anteil === 1}<Icon name="check" size={18} />Richtig{:else}<Icon name="x" size={18} />Noch nicht{/if}</b>
        {#if geraten && !mitHilfe && bewerten(frage, ergebnis.a) >= 1}<div class="md">Gut, dass du ehrlich warst: Es zählt als halb gewusst und kommt gleich noch einmal. Lies die Erklärung, damit du es beim nächsten Mal weißt.</div>
        {:else if mitHilfe}<div class="md">Zählt als halb gewusst. Die Aufgabe kommt morgen noch einmal – dann ohne Hilfe.</div>
        {:else if geloest}<div class="md">{#if frage.typ === "tabelle"}Die richtigen Einträge stehen grün unter deinen.{:else}<span class="muted">Richtig ist:</span> {@html mdZeile(richtigText)}{/if} Die Aufgabe kommt gleich noch einmal.</div>
        {:else if frage.typ === "tabelle"}
          {@const n = gewertet(frage)}
          {#if ergebnis.anteil < 1}<div class="md">{tabHilfe ? `${tabHilfe} ${tabHilfe === 1 ? "Feld" : "Felder"} aufgedeckt. ` : `${Math.round(ergebnis.anteil * n)} von ${n} Feldern richtig. `}Die richtigen Einträge stehen grün unter deinen.</div>{/if}
        {:else if ergebnis.anteil < 1}<div class="md"><span class="muted">Richtig ist:</span> {@html mdZeile(richtigText)}</div>{/if}
        {#if frage.erkl}<div class="md erkl">{@html md(frage.erkl)}</div>{/if}
        <button class="btn btn--primary org-primary" onclick={weiter}>Weiter <Icon name="right" size={15} /></button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .fk { display: grid; gap: 14px; }
  .md { color: var(--text-2); line-height: 1.6; }
  .md :global(p) { margin: 0 0 .6em; } .md :global(p:last-child) { margin: 0; }
  .md :global(b) { color: var(--text); }
  .md :global(ul), .md :global(ol) { margin: .2em 0 .6em; padding-left: 1.3em; }
  .frage { font-size: 1.08rem; color: var(--text); }
  .frage :global(b) { font-weight: 700; }
  .hinweis { margin: -4px 0 0; font-size: .8rem; color: var(--steel); }
  .opts { display: grid; gap: 8px; }
  .zwei { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .opt { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color .2s, background .2s, transform .2s var(--ease); }
  @media (hover: hover) and (pointer: fine) { .opt:hover:not(:disabled) { background: var(--panel-2); } }
  .opt:active:not(:disabled) { transform: scale(.985); }
  .opt:disabled { cursor: default; }
  .opt .md { flex: 1; color: var(--text); }
  .opt .md :global(.katex) { font-size: 1.22em; }
  .nr { width: 24px; height: 24px; flex: none; border-radius: 8px; display: grid; place-items: center; font-size: .76rem; font-weight: 700; background: var(--bg-2); color: var(--steel); }
  .opt.an { border-color: #A598FF; background: rgba(142, 124, 255, .12); }
  .opt.an .nr { background: #8E7CFF; color: #fff; }
  .opt.r, .zo__z.r, .rh li.r { border-color: rgba(76, 195, 138, .6); background: rgba(76, 195, 138, .1); }
  .opt.r :global(svg) { color: var(--ok); }
  .opt.f, .zo__z.f, .rh li.f { border-color: rgba(242, 122, 106, .6); background: rgba(242, 122, 106, .1); }
  .zahl { display: flex; align-items: center; gap: 10px; max-width: 320px; }
  .zahl .input { font-size: 1.15rem; min-height: 48px; }
  .zahl span { color: var(--text-2); font-weight: 600; }
  .bs { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: start; }
  .bs__s { display: grid; gap: 6px; }
  .bs__s > b { font-size: .76rem; text-transform: uppercase; letter-spacing: .06em; color: var(--steel); }
  .bs__z { display: grid; grid-template-columns: 1fr 110px; gap: 6px; }
  .anw { align-self: center; font-weight: 700; color: var(--text-2); padding-top: 18px; }
  .zo { display: grid; gap: 8px; }
  .zo__z { display: grid; gap: 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); }
  .seg { display: flex; flex-wrap: wrap; gap: 6px; }
  .seg button { padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text-2); font: inherit; font-size: .84rem; cursor: pointer; }
  .seg button.an { background: rgba(142, 124, 255, .2); border-color: #A598FF; color: var(--text); }
  .rh { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; counter-reset: r; }
  .rh li { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); counter-increment: r; }
  .rh li::before { content: counter(r); width: 22px; height: 22px; flex: none; border-radius: 7px; display: grid; place-items: center; background: var(--bg-2); color: var(--steel); font-size: .76rem; font-weight: 700; }
  .rh .md { flex: 1; color: var(--text); }
  .pf { display: flex; gap: 4px; }
  .pf button { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text-2); display: grid; place-items: center; cursor: pointer; }
  .pf button :global(svg) { transform: rotate(90deg); }
  .pf button:disabled { opacity: .35; cursor: default; }
  .aktion { display: flex; justify-content: flex-end; align-items: center; gap: 12px; flex-wrap: wrap; }
  .hilfe-a { display: flex; flex-wrap: wrap; gap: 8px; margin-right: auto; }
  .hb { border-color: rgba(231, 185, 74, .5); color: #F0CC74; gap: 7px; }
  .hb .num { font-weight: 500; opacity: .75; font-size: .8rem; }
  .hilfen { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .hilfen li { display: grid; gap: 4px; padding: 11px 14px; border-radius: 14px; border: 1px solid rgba(231, 185, 74, .35); background: rgba(231, 185, 74, .07); animation: hrein .35s var(--ease) both; }
  .hilfen small { color: #F0CC74; font-size: .72rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
  .hilfen .md { color: var(--text); font-size: .95rem; overflow-x: auto; }
  .hilfen .md :global(.fb) { margin: .3em 0; overflow-x: auto; }
  .hh { margin: -6px 0 0; text-align: right; }
  @keyframes hrein { from { opacity: 0; transform: translateY(6px); } }
  @media (prefers-reduced-motion: reduce) { .hilfen li { animation: none; } }
  .geloest .titel { color: var(--text-2); }
  .halb .rueck { border-color: rgba(231, 185, 74, .5); background: rgba(231, 185, 74, .08); }
  .halb .titel { color: #F0CC74; }
  .rueck { display: grid; gap: 10px; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--panel); }
  .ok .rueck { border-color: rgba(76, 195, 138, .45); background: rgba(76, 195, 138, .08); }
  .falsch .rueck { border-color: rgba(242, 122, 106, .45); background: rgba(242, 122, 106, .07); }
  .titel { display: flex; align-items: center; gap: 8px; font-size: 1.02rem; }
  .ok .titel { color: var(--ok); } .falsch .titel { color: #F27A6A; }
  .rueck .btn { justify-self: end; }
  .erkl { font-size: .94rem; }
  .zeigen { justify-self: start; }
  .loes { padding: 14px 16px; border-radius: 14px; background: rgba(76, 195, 138, .08); border: 1px solid rgba(76, 195, 138, .35); color: var(--text); }
  .selbst { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .s0 { border-color: rgba(242, 122, 106, .5); } .s1 { border-color: rgba(231, 185, 74, .5); } .s2 { border-color: rgba(76, 195, 138, .6); }
  textarea.input { min-height: 120px; resize: vertical; font: inherit; line-height: 1.5; }
  @media (max-width: 560px) { .bs { grid-template-columns: 1fr; } .anw { padding: 0; } .bs__z { grid-template-columns: 1fr 96px; } .hilfe-a { width: 100%; } .aktion > .btn--primary { flex: 1 1 auto; justify-content: center; } .hh { text-align: left; } }
  /* Angaben zur Aufgabe (z. B. Saldenliste): kompakt, damit Aufgabe und Eingabe nah beieinander bleiben */
  .material { display: grid; gap: 10px; font-size: .92em; }
  .denken { display: grid; gap: 10px; justify-items: start; padding: 14px; border: 1px dashed var(--line, #ccc); border-radius: 12px; }
  .denken p { margin: 0; font-size: 14px; line-height: 1.5; }
  .geraten { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; opacity: .8; cursor: pointer; user-select: none; margin-left: auto; }
  .geraten input { accent-color: var(--accent, #9b8cff); }
</style>
