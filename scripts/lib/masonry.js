// Distribución en 2 columnas para los mosaicos de listado (secciones 5.3 y
// 5.6). Reparte los proyectos EN ORDEN entre columnas con el algoritmo
// "shortest column first": cada elemento va a la columna con menor altura
// acumulada hasta el momento. Mantiene el orden de lectura dentro de cada
// columna y balancea la altura total sin usar column-count ni masonry JS.
/**
 * @param {{aspectRatio:number}[]} items
 * @param {{columns?:number, columnWidth:number}} opts
 * @returns {{aspectRatio:number}[][]} un array por columna
 */
export function distributeColumns(items, { columns = 2, columnWidth }) {
  const cols = Array.from({ length: columns }, () => ({ items: [], height: 0 }));

  for (const item of items) {
    const target = cols.reduce((shortest, col) => (col.height < shortest.height ? col : shortest), cols[0]);
    target.items.push(item);
    target.height += columnWidth / item.aspectRatio;
  }

  return cols.map((c) => c.items);
}
