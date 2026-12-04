// Wischbare Chip-Reihen (Fach wählen): Der aktive Chip soll beim Öffnen zu sehen sein, auch wenn er hinten in der Reihe steht.
export function inSicht(node: HTMLElement, aktiv: boolean) {
  const zeig = (a: boolean) => {
    const reihe = node.parentElement; if (!a || !reihe) return;
    requestAnimationFrame(() => { const d = node.getBoundingClientRect().left - reihe.getBoundingClientRect().left; if (d < 0 || d + node.offsetWidth > reihe.clientWidth) reihe.scrollLeft += d - 16; });
  };
  zeig(aktiv);
  return { update: zeig };
}
