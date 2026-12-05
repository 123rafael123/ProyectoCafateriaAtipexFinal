export function productOptionGroups(product) {
  const groups = new Map();
  for (const option of product.extras_web || []) {
    if (!option.grupo) continue;
    const group = groups.get(option.grupo);
    if (group) group.push(option);
    else groups.set(option.grupo, [option]);
  }
  return groups;
}

export function initialProductExtras(product, selection = []) {
  const chosen = new Set(selection.map(({ id }) => id));
  const exhausted = new Set(product.exhaustedOptions || []);
  const available = (product.extras_web || []).filter(({ id }) => !exhausted.has(id));
  const extras = available.filter(({ id }) => chosen.has(id));

  for (const group of productOptionGroups(product).values()) {
    if (group.some((option) => extras.includes(option))) continue;
    const choices = group.filter(({ id }) => !exhausted.has(id));
    const fallback = choices.find(({ predeterminado }) => predeterminado) || choices[0];
    if (fallback) extras.push(fallback);
  }
  return extras;
}

export function configuredProduct(product, extras) {
  const precio = Number(product.precio) + extras.reduce((sum, extra) => sum + Number(extra.precio), 0);
  return { ...product, precio, extras, lineId: JSON.stringify([product.id, extras.map(({ id }) => id).sort()]) };
}
