const catalogPhotos = new Map([
  ["Batido de chocolate y banana", '/assets/productos/batido-chocolate-banana.jpg'],
  ["Batido de frutilla", '/assets/productos/batido-frutilla.jpg'],
  ["Batido de mango y maracuyá", '/assets/productos/batido-mango.jpg'],
  ["Caramel macchiato", '/assets/productos/caramel-macchiato.jpg'],
  ["Cold brew", '/assets/productos/cold-brew.jpg'],
  ["Copa de chocolate", '/assets/productos/copa-chocolate.jpg'],
  ["Copa de vainilla y caramelo", '/assets/productos/copa-vainilla.jpg'],
  ["Cortado Atipax", '/assets/productos/cortado.jpg'],
  ["Emparedado caprese", '/assets/productos/caprese.jpg'],
  ["Emparedado de jamón y queso", '/assets/productos/jamon-queso.jpg'],
  ["Emparedado de pollo al pesto", '/assets/productos/pollo-pesto.jpg'],
  ["Galleta con chispas de chocolate", '/assets/productos/galleta.jpg'],
  ["Latte a tu gusto", '/assets/productos/latte.jpg'],
  ["Latte de vainilla", '/assets/productos/latte-vainilla.jpg'],
  ["Sorbete de maracuyá", '/assets/productos/sorbete.jpg'],
  ["Tiramisú en vaso", '/assets/productos/tiramisu.jpg'],
  ["Tres leches", '/assets/productos/tres-leches.jpg'],
]);

export function catalogPhoto(product) {
  return product.imagen_url || catalogPhotos.get(product.nombre);
}
