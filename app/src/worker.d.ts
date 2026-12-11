// Vite: „?worker“ liefert eine Klasse, die den Hintergrund-Thread startet (hier für pdf.js)
declare module "*?worker" {
  const W: { new (): Worker };
  export default W;
}
