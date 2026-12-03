// Layout de filas justificadas (tipo Flickr/justified-layout) para el
// collage de proyecto (sección 5.5). Se calcula en build a partir de las
// proporciones reales de cada foto: cada fila comparte altura, las fotos
// varían de ancho, y la fila completa el ancho disponible.
//
// La altura "objetivo" de cada fila varía (rowScales) para que el collage
// no repita siempre el mismo alto de fila: cada fila arranca en
// baseTargetHeight * escala y luego se ajusta (como siempre) para encajar
// el ancho exacto del contenedor. `scale` en el resultado es relativo a
// baseTargetHeight, así el llamador puede reescalarlo de forma fluida
// (clamp/vw) sin depender de containerWidth en píxeles absolutos.
const ROW_SCALES = [1, 0.72, 1.22, 0.85, 1.3, 0.65, 1.08];

/**
 * @param {{aspectRatio:number}[]} items
 * @param {{containerWidth:number, targetRowHeight:number, gap:number}} opts
 * @returns {{rowHeight:number, scale:number, items:{width:number}[]}[]} filas con el ancho final (px) de cada foto
 */
export function justifyRows(items, { containerWidth, targetRowHeight, gap }) {
  const rows = [];
  let current = [];

  const widthAt = (aspectRatio, height) => aspectRatio * height;

  const rowWidthFor = (rowItems, height) =>
    rowItems.reduce((sum, it) => sum + widthAt(it.aspectRatio, height), 0) + gap * Math.max(0, rowItems.length - 1);

  // Fila que ocupa exactamente el ancho disponible: la altura se ajusta a
  // las proporciones de sus fotos.
  const stretchRow = (rowItems) => {
    const totalGap = gap * (rowItems.length - 1);
    const sumRatios = rowItems.reduce((s, it) => s + it.aspectRatio, 0);
    const rowHeight = (containerWidth - totalGap) / sumRatios;
    return {
      rowHeight,
      scale: rowHeight / targetRowHeight,
      stretched: true,
      sourceItems: rowItems,
      items: rowItems.map((it) => ({ ...it, width: it.aspectRatio * rowHeight, height: rowHeight })),
    };
  };

  for (const item of items) {
    current.push(item);
    const rowTarget = targetRowHeight * ROW_SCALES[rows.length % ROW_SCALES.length];
    if (rowWidthFor(current, rowTarget) >= containerWidth) {
      rows.push(stretchRow(current));
      current = [];
    }
  }

  if (current.length) {
    // Última fila incompleta: también ocupa todo el ancho (nunca más, nunca
    // menos). Si se quedaría con una sola foto, se une a la fila anterior
    // para que esa foto no salga sola a pantalla completa.
    if (current.length === 1 && rows.length) current = [...rows.pop().sourceItems, ...current];
    rows.push(stretchRow(current));
  }

  return rows;
}
