<script lang="ts">
  // Eingebaute PDF-Ansicht für die ganze App: Seiten untereinander zum Blättern (wischen oder Pfeile),
  // zoomen mit zwei Fingern, Doppeltippen, Strg + Mausrad oder den Knöpfen, auf eine Seite springen,
  // herunterladen/teilen und drucken. Seiten werden erst gezeichnet, wenn sie in die Nähe kommen –
  // so bleiben auch Skripte mit 400 Folien flüssig.
  import Icon from "./Icon.svelte";
  import { pdfAnsicht } from "../lib/pdf.svelte";
  import { modalAuf, modalSanft, modalZu } from "../lib/bewegung";
  import { onDestroy, untrack } from "svelte";

  const NATIVE = typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.();
  const ABSTAND = 10, ZMIN = 0.5, ZMAX = 5;

  let dlg: HTMLDialogElement | undefined = $state();
  let box: HTMLDivElement | undefined = $state();
  let inhalt: HTMLDivElement | undefined = $state();

  const q = $derived(pdfAnsicht.offen);
  let doc: any = null, pdfjs: any = null;
  let fehler = $state(""), laedt = $state(true), anzahl = $state(0);
  /** Seitenverhältnis (Höhe/Breite) je Seite; unbekannte Seiten nehmen das der ersten */
  let verh = $state<number[]>([]);
  let zoom = $state(1), aktuell = $state(1), boxB = $state(0);
  let sprung = $state(""), druckt = $state(false), speichert = $state(false);
  const canvases: HTMLCanvasElement[] = [];
  const gezeichnet = new Map<number, number>();   // Seite → Breite in Bildpunkten, mit der sie gezeichnet ist
  const aufgaben = new Map<number, any>();

  const basisB = $derived(Math.max(200, Math.min(boxB - 16, 1100)));
  const seiteB = $derived(basisB * zoom);
  const hoehen = $derived(Array.from({ length: anzahl }, (_, i) => seiteB * (verh[i] ?? verh[0] ?? 1.414)));
  const oben = $derived.by(() => { const o: number[] = []; let y = ABSTAND; for (const h of hoehen) { o.push(y); y += h + ABSTAND; } return o; });

  // ---------- öffnen / schließen
  $effect(() => { if (!dlg) return; if (!dlg.open) modalAuf(dlg, "voll"); return modalSanft(dlg, "voll"); });
  $effect(() => { const quelle = q; if (quelle) untrack(() => laden(quelle)); });
  $effect(() => {
    if (!box) return;
    const ro = new ResizeObserver(() => { boxB = box!.clientWidth; });
    ro.observe(box); boxB = box.clientWidth;
    return () => ro.disconnect();
  });

  async function laden(quelle: NonNullable<typeof q>) {
    aufraeumen(); fehler = ""; laedt = true; anzahl = 0; verh = []; zoom = 1; aktuell = 1;
    try {
      if (!pdfjs) {
        pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        // eigener Hintergrund-Thread zum Lesen der PDFs (als normale .js-Datei, damit ihn auch die Android-App lädt)
        const W = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker")).default;
        pdfjs.GlobalWorkerOptions.workerPort = new W();
      }
      const quelleDaten = quelle.blob ? { data: new Uint8Array(await quelle.blob.arrayBuffer()) } : { url: quelle.url, disableAutoFetch: true };
      const d = await pdfjs.getDocument({ ...quelleDaten, isEvalSupported: false }).promise;
      if (pdfAnsicht.offen !== quelle) { d.destroy(); return; }
      doc = d; anzahl = d.numPages;
      const p1 = await d.getPage(1), v = p1.getViewport({ scale: 1 });
      verh = [v.height / v.width];
      laedt = false;
      await tick2();
      if (quelle.seite && quelle.seite > 1) zuSeite(quelle.seite, false);
      zeichnen();
    } catch (e: any) {
      laedt = false;
      fehler = /password/i.test(String(e?.name)) ? "Das PDF ist mit einem Passwort geschützt." : "Das PDF ließ sich nicht öffnen. Prüfe die Internetverbindung und versuch es noch einmal.";
    }
  }
  const tick2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  function aufraeumen() {
    for (const t of aufgaben.values()) try { t.cancel(); } catch { /* egal */ }
    aufgaben.clear(); gezeichnet.clear();
    for (const c of canvases) if (c) { c.width = 0; c.height = 0; }
    try { doc?.destroy(); } catch { /* egal */ }
    doc = null;
  }
  onDestroy(aufraeumen);
  const schliessen = () => modalZu(dlg, "voll");
  function zu() { aufraeumen(); pdfAnsicht.zu(); }

  // ---------- zeichnen: nur Seiten im Blick (± eine), weit entfernte wieder freigeben
  let geplant = 0;
  function zeichnen() { if (!geplant) geplant = requestAnimationFrame(() => { geplant = 0; sichtbareZeichnen(); }); }
  function sichtbarBereich() {
    if (!box || !anzahl) return [1, 0];
    const y0 = box.scrollTop, y1 = y0 + box.clientHeight;
    let a = 0; while (a < anzahl - 1 && oben[a] + hoehen[a] < y0) a++;
    let b = a; while (b < anzahl - 1 && oben[b + 1] < y1) b++;
    return [a + 1, b + 1];
  }
  function sichtbareZeichnen() {
    if (!doc || !box) return;
    const [a, b] = sichtbarBereich();
    const mitte = box.scrollTop + box.clientHeight / 3;
    let s = a; while (s < b && oben[s] <= mitte) s++;
    aktuell = s;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    for (let n = Math.max(1, a - 1); n <= Math.min(anzahl, b + 1); n++) seiteZeichnen(n, dpr);
    // weit weg: Speicher frei machen
    for (const n of [...gezeichnet.keys()]) if (n < a - 4 || n > b + 4) { const c = canvases[n - 1]; if (c) { c.width = 0; c.height = 0; } gezeichnet.delete(n); }
  }
  async function seiteZeichnen(n: number, dpr: number) {
    const c = canvases[n - 1]; if (!c || !doc) return;
    let pxB = Math.round(seiteB * dpr);
    const r = verh[n - 1] ?? verh[0] ?? 1.414;
    // Obergrenze je Seite (Handys schaffen keine riesigen Bilder): höchstens ~16 Mio. Bildpunkte
    const maxPx = 16_000_000; if (pxB * pxB * r > maxPx) pxB = Math.floor(Math.sqrt(maxPx / r));
    if (gezeichnet.get(n) === pxB || aufgaben.has(n)) return;
    try {
      const p = await doc.getPage(n);
      const v1 = p.getViewport({ scale: 1 });
      if (verh[n - 1] === undefined || Math.abs(verh[n - 1] - v1.height / v1.width) > 0.001) { verh[n - 1] = v1.height / v1.width; }
      const vp = p.getViewport({ scale: pxB / v1.width });
      // erst unsichtbar zeichnen, dann tauschen – so flackert beim Zoomen nichts
      const tmp = document.createElement("canvas");
      tmp.width = Math.floor(vp.width); tmp.height = Math.floor(vp.height);
      const t = p.render({ canvas: tmp, canvasContext: tmp.getContext("2d")!, viewport: vp });
      aufgaben.set(n, t);
      await t.promise;
      aufgaben.delete(n);
      const ziel = canvases[n - 1]; if (!ziel || !doc) return;
      ziel.width = tmp.width; ziel.height = tmp.height;
      ziel.getContext("2d")!.drawImage(tmp, 0, 0);
      tmp.width = 0;
      gezeichnet.set(n, pxB);
      // hat sich der Zoom in der Zwischenzeit geändert, gleich nachziehen
      if (Math.round(seiteB * dpr) !== pxB && pxB * pxB * r < maxPx) zeichnen();
    } catch { aufgaben.delete(n); }
  }
  $effect(() => { seiteB; anzahl; zeichnen(); });

  // ---------- blättern
  function zuSeite(n: number, weich = true) {
    if (!box || !anzahl) return;
    n = Math.max(1, Math.min(anzahl, Math.round(n)));
    box.scrollTo({ top: oben[n - 1] - ABSTAND, behavior: weich ? "smooth" : "auto" });
    aktuell = n; zeichnen();
  }
  function springen(e: SubmitEvent) { e.preventDefault(); const n = parseInt(sprung, 10); if (n) zuSeite(n); sprung = ""; (document.activeElement as HTMLElement)?.blur(); }
  function taste(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomen(zoom * 1.25); }
    else if (e.key === "-") { e.preventDefault(); zoomen(zoom / 1.25); }
    else if (e.key === "0") { e.preventDefault(); zoomen(1); }
    else if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); zuSeite(aktuell + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); zuSeite(aktuell - 1); }
  }

  // ---------- zoomen: der Punkt unter den Fingern (oder der Bildschirmmitte) bleibt, wo er ist
  function zoomen(neu: number, cx?: number, cy?: number) {
    if (!box) return;
    neu = Math.max(ZMIN, Math.min(ZMAX, neu));
    if (Math.abs(neu - zoom) < 0.001) return;
    const r = box.getBoundingClientRect();
    const px = cx === undefined ? box.clientWidth / 2 : cx - r.left, py = cy === undefined ? box.clientHeight / 2 : cy - r.top;
    const f = neu / zoom;
    const x = box.scrollLeft + px, y = box.scrollTop + py;
    const linksAlt = randLinks();
    zoom = neu;
    // nach dem Umbau des Layouts Bildlauf anpassen
    requestAnimationFrame(() => {
      if (!box) return;
      box.scrollLeft = (x - linksAlt) * f + randLinks() - px;
      box.scrollTop = y * f - py;
      zeichnen();
    });
  }
  /** Abstand der Seiten vom linken Rand (Seiten schmaler als das Fenster stehen mittig) */
  const randLinks = () => Math.max(8, ((box?.clientWidth ?? 0) - seiteB) / 2);

  // zwei Finger: während der Geste nur per CSS vergrößern (flüssig), danach scharf neu zeichnen
  let pinch: { d: number; cx: number; cy: number; z: number } | null = null, pinchF = $state(1), letzterTipp = 0;
  const abst = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  function touchStart(e: TouchEvent) {
    if (e.touches.length === 2) {
      pinch = { d: abst(e.touches), cx: (e.touches[0].clientX + e.touches[1].clientX) / 2, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2, z: zoom };
      pinchF = 1;
    } else if (e.touches.length === 1) {
      const jetzt = Date.now();
      if (jetzt - letzterTipp < 300) { e.preventDefault(); zoomen(zoom > 1.05 ? 1 : 2.2, e.touches[0].clientX, e.touches[0].clientY); letzterTipp = 0; }
      else letzterTipp = jetzt;
    }
  }
  function touchMove(e: TouchEvent) {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const f = Math.max(ZMIN / pinch.z, Math.min(ZMAX / pinch.z, abst(e.touches) / pinch.d));
    pinchF = f;
    if (inhalt && box) { const r = box.getBoundingClientRect(); inhalt.style.transformOrigin = `${pinch.cx - r.left + box.scrollLeft}px ${pinch.cy - r.top + box.scrollTop}px`; inhalt.style.transform = `scale(${f})`; }
  }
  function touchEnd(e: TouchEvent) {
    if (!pinch || e.touches.length >= 2) return;
    const p = pinch; pinch = null;
    if (inhalt) { inhalt.style.transform = ""; inhalt.style.transformOrigin = ""; }
    zoomen(p.z * pinchF, p.cx, p.cy);
  }
  function rad(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomen(zoom * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
  }
  // Touch-Ereignisse nicht passiv anmelden, damit das Zoomen der ganzen Seite unterbleibt
  $effect(() => {
    if (!box) return;
    const b = box, o = { passive: false } as AddEventListenerOptions;
    b.addEventListener("touchstart", touchStart, o); b.addEventListener("touchmove", touchMove, o);
    b.addEventListener("touchend", touchEnd); b.addEventListener("touchcancel", touchEnd); b.addEventListener("wheel", rad, o);
    return () => { b.removeEventListener("touchstart", touchStart); b.removeEventListener("touchmove", touchMove); b.removeEventListener("touchend", touchEnd); b.removeEventListener("touchcancel", touchEnd); b.removeEventListener("wheel", rad); };
  });

  // ---------- herunterladen / teilen
  async function datei(): Promise<Blob> {
    if (q?.blob) return q.blob;
    if (doc) { const d = await doc.getData(); return new Blob([d], { type: "application/pdf" }); }
    const r = await fetch(q!.url!); if (!r.ok) throw new Error(); return await r.blob();
  }
  async function speichern() {
    if (!q || speichert) return; speichert = true;
    try {
      const blob = await datei(), name = q.name;
      if (NATIVE) {
        // Android: über das Teilen-Menü („In Dateien speichern“, Drive, WhatsApp …)
        const C = (window as any).Capacitor, plugin = (n: string) => C.Plugins[n] ||= C.registerPlugin(n);
        const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });
        const w = await plugin("Filesystem").writeFile({ path: `pdf/${name}`, data, directory: "CACHE", recursive: true });
        try { await plugin("Share").share({ files: [w.uri], title: name, dialogTitle: "PDF speichern oder teilen" }); } catch (e: any) { if (!/cancel/i.test(String(e?.message || e))) throw e; }
        return;
      }
      const url = URL.createObjectURL(new File([blob], name, { type: "application/pdf" }));
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { fehlerKurz = "Speichern hat nicht geklappt."; setTimeout(() => (fehlerKurz = ""), 4000); }
    finally { speichert = false; }
  }
  let fehlerKurz = $state("");

  // ---------- drucken: alle Seiten als Bilder in einen eigenen Druckbereich, dann das normale Druckfenster
  async function drucken() {
    if (!doc || druckt) return;
    if (NATIVE) {
      // die Android-Webansicht kennt kein Druckfenster: im PDF-Programm des Handys öffnen, dort „Drucken“
      try {
        const blob = await datei(), C = (window as any).Capacitor, plugin = (n: string) => C.Plugins[n] ||= C.registerPlugin(n);
        const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });
        const w = await plugin("Filesystem").writeFile({ path: `pdf/${q!.name}`, data, directory: "CACHE", recursive: true });
        await plugin("FileOpener").open({ filePath: w.uri, contentType: "application/pdf", openWithDefault: true });
      } catch { fehlerKurz = "Kein PDF-Programm zum Drucken gefunden."; setTimeout(() => (fehlerKurz = ""), 4000); }
      return;
    }
    druckt = true;
    const bereich = document.createElement("div"); bereich.id = "pdf-druck";
    const urls: string[] = [];
    try {
      let breitePt = 595, hoehePt = 842;
      for (let n = 1; n <= anzahl; n++) {
        const p = await doc.getPage(n), v1 = p.getViewport({ scale: 1 });
        if (n === 1) { breitePt = v1.width; hoehePt = v1.height; }
        const vp = p.getViewport({ scale: 2 });   // 144 dpi: scharf genug, nicht zu schwer
        const c = document.createElement("canvas"); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        await p.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.92));
        c.width = 0;
        const u = URL.createObjectURL(blob); urls.push(u);
        const img = document.createElement("img"); img.src = u; bereich.append(img);
      }
      const stil = document.createElement("style"); stil.id = "pdf-druck-stil";
      stil.textContent = `#pdf-druck{display:none}@media print{@page{size:${breitePt}pt ${hoehePt}pt;margin:0}html,body{background:#fff!important}body>*:not(#pdf-druck){display:none!important}#pdf-druck{display:block}#pdf-druck img{display:block;width:100%;height:auto;break-after:page;page-break-after:always}#pdf-druck img:last-child{break-after:auto;page-break-after:auto}}`;
      document.head.append(stil); document.body.append(bereich);
      await Promise.all([...bereich.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
      // offenes Fenster (dialog) liegt in einer eigenen Ebene: zum Drucken kurz schließen
      dlg?.close();
      await new Promise((r) => setTimeout(r, 50));
      window.print();
    } catch { fehlerKurz = "Drucken hat nicht geklappt."; setTimeout(() => (fehlerKurz = ""), 4000); }
    finally {
      setTimeout(() => {
        bereich.remove(); document.getElementById("pdf-druck-stil")?.remove(); urls.forEach((u) => URL.revokeObjectURL(u));
        if (dlg && !dlg.open && pdfAnsicht.offen) { dlg.dataset.druck = "1"; dlg.showModal(); delete dlg.dataset.druck; }
        druckt = false;
      }, 500);
    }
  }
  function beimSchliessen() { if (dlg?.dataset.druck || druckt) return; zu(); }
</script>

{#if q}
  <dialog class="pa" bind:this={dlg} aria-label={q.name} onclose={beimSchliessen} onkeydown={taste}>
    <div class="pa__k">
      <button class="btn btn--quiet btn--icon" onclick={schliessen} aria-label="Schließen" title="Schließen (Esc)"><Icon name="x" /></button>
      <b class="pa__t" title={q.name}>{q.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ")}</b>
      <span class="sp"></span>
      <button class="btn btn--s btn--quiet" onclick={speichern} disabled={speichert || laedt || !!fehler} title={NATIVE ? "Speichern oder teilen" : "Herunterladen"} aria-label={NATIVE ? "Speichern oder teilen" : "Herunterladen"}><Icon name="download" size={16} /><span class="weg">{NATIVE ? "Teilen" : "Herunterladen"}</span></button>
      <button class="btn btn--s btn--quiet" onclick={drucken} disabled={druckt || laedt || !!fehler} title="Drucken" aria-label="Drucken"><Icon name="drucker" size={16} /><span class="weg">{druckt ? "Bereitet vor …" : "Drucken"}</span></button>
    </div>

    <!-- svelte-ignore a11y_autofocus, a11y_no_noninteractive_tabindex -->
    <div class="pa__box" bind:this={box} onscroll={zeichnen} tabindex="0" autofocus aria-label="Seiten">
      {#if laedt}<div class="pa__leer"><span class="pa__spin" aria-hidden="true"></span>PDF wird geladen …</div>
      {:else if fehler}<div class="pa__leer"><b>{fehler}</b><button class="btn btn--s" onclick={() => q && laden(q)}>Noch einmal</button></div>
      {:else}
        <div class="pa__in" bind:this={inhalt} style="width: {seiteB + 16}px; min-width: 100%">
          {#each hoehen as h, i (i)}
            <div class="pa__s" style="width: {seiteB}px; height: {h}px; margin-top: {ABSTAND}px" data-seite={i + 1}>
              <canvas {@attach (el) => { canvases[i] = el; return () => { if (canvases[i] === el) delete canvases[i]; }; }} aria-label="Seite {i + 1}"></canvas>
            </div>
          {/each}
          <div style="height: {ABSTAND}px"></div>
        </div>
      {/if}
    </div>

    {#if !laedt && !fehler}
      <div class="pa__f">
        <div class="grp">
          <button class="btn btn--quiet btn--icon" onclick={() => zuSeite(aktuell - 1)} disabled={aktuell <= 1} aria-label="Vorige Seite"><Icon name="left" size={18} /></button>
          <form class="seite" onsubmit={springen}>
            <input class="input" inputmode="numeric" enterkeyhint="go" bind:value={sprung} placeholder={String(aktuell)} aria-label="Zu Seite springen" style="width: {String(anzahl).length + 2}ch">
            <span class="muted">/ {anzahl}</span>
          </form>
          <button class="btn btn--quiet btn--icon" onclick={() => zuSeite(aktuell + 1)} disabled={aktuell >= anzahl} aria-label="Nächste Seite"><Icon name="right" size={18} /></button>
        </div>
        <div class="grp">
          <button class="btn btn--quiet btn--icon" onclick={() => zoomen(zoom / 1.25)} disabled={zoom <= ZMIN} aria-label="Verkleinern"><span class="zz">−</span></button>
          <button class="btn btn--quiet btn--s zp" onclick={() => zoomen(1)} title="Auf Breite einpassen">{Math.round(zoom * 100)} %</button>
          <button class="btn btn--quiet btn--icon" onclick={() => zoomen(zoom * 1.25)} disabled={zoom >= ZMAX} aria-label="Vergrößern"><Icon name="plus" size={18} /></button>
        </div>
      </div>
    {/if}
    {#if fehlerKurz}<div class="pa__hinweis" role="status">{fehlerKurz}</div>{/if}
  </dialog>
{/if}

<style>
  .pa::backdrop { background: rgba(4, 8, 16, .7); }
  .pa { position: fixed; inset: 0; width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0;
    background: #2a2f38; color: var(--text); display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; }
  .pa__k { display: flex; align-items: center; gap: 6px; padding: calc(8px + env(safe-area-inset-top)) 10px 8px; background: var(--panel); border-bottom: 1px solid var(--line); min-width: 0; }
  .pa__t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1 1 auto; font-size: 15px; }
  .sp { flex: 0 0 4px; }
  .pa__box { outline: none; overflow: auto; overscroll-behavior: contain; touch-action: pan-x pan-y; -webkit-overflow-scrolling: touch; position: relative; }
  .pa__in { margin: 0 auto; display: flex; flex-direction: column; align-items: center; padding: 0 8px; box-sizing: border-box; will-change: auto; }
  .pa__s { background: #fff; box-shadow: 0 2px 10px rgba(0, 0, 0, .35); flex: none; border-radius: 2px; overflow: hidden; }
  .pa__s canvas { width: 100%; height: 100%; display: block; }
  .pa__leer { height: 100%; display: grid; place-content: center; justify-items: center; gap: 12px; color: #e6e9ef; text-align: center; padding: 24px; }
  .pa__spin { width: 28px; height: 28px; border-radius: 50%; border: 3px solid rgba(255, 255, 255, .25); border-top-color: #fff; animation: dreh 0.9s linear infinite; }
  @keyframes dreh { to { transform: rotate(360deg); } }
  .pa__f { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 10px calc(6px + env(safe-area-inset-bottom)); background: var(--panel); border-top: 1px solid var(--line); }
  .grp { display: flex; align-items: center; gap: 2px; }
  .seite { display: flex; align-items: center; gap: 6px; margin: 0 2px; }
  .seite .input { text-align: center; padding: 6px 4px; min-width: 3ch; font-variant-numeric: tabular-nums; }
  .zp { min-width: 62px; font-variant-numeric: tabular-nums; }
  .zz { font-size: 22px; line-height: 1; width: 18px; display: inline-block; text-align: center; }
  .pa__hinweis { position: absolute; left: 50%; bottom: calc(70px + env(safe-area-inset-bottom)); transform: translateX(-50%); background: var(--panel); border: 1px solid var(--line); padding: 8px 14px; border-radius: 10px; box-shadow: 0 6px 20px rgba(0, 0, 0, .3); }
  @media (max-width: 520px) { .weg { display: none; } }
</style>
