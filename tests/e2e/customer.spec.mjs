import { expect, test } from '@playwright/test';

const products = [
  { id: 'p1', nombre: 'Brownie', precio: 12, stock: 10, activo: true, categoria_id: 'postres' },
  { id: 'p2', nombre: 'Espresso', precio: 10, stock: 10, activo: true, categoria_id: 'cafes' },
  { id: 'p3', nombre: 'Latte agotado', precio: 14, stock: 0, activo: true, categoria_id: 'cafes' },
];
const answer = (route, body) => route.fulfill({ json: body });
test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (name === 'combos_web') return route.fulfill({ status: 404, json: { code: 'PGRST205' } });
    if (name === 'productos') return answer(route, products);
    if (name === 'categorias') return answer(route, [{id:'cafes',nombre:'Cafés'},{id:'postres',nombre:'Postres'}]);
    if (name === 'crear_pedido_kiosco') return answer(route, { code:'QA-123',total:12 });
    if (name === 'web_mesas_kiosco') return answer(route, [
      { numero: 3, capacidad: 4, estado: 'libre' },
      { numero: 4, capacidad: 4, estado: 'ocupada' },
      { numero: 5, capacidad: 2, estado: 'reservada', hasta: '2026-12-06T17:00:00-04:00' },
    ]);
    if (name === 'consultar_cobro_kiosco') return answer(route, { pagado: true });
    return answer(route, []);
  });
});
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
async function mode(page) {
  await page.goto('/kiosco');
  await button(page, 'Toca para comenzar').click();
}
async function menu(page, service = 'Para llevar') {
  await mode(page);
  await button(page, service).click();
  await expect(button(page, 'Pedir por voz')).toBeVisible();
}
async function cart(page, service) {
  await menu(page, service);
  await button(page, /Brownie/).click();
  await button(page, /Ver pedido/).click();
}
test('kiosco muestra pantalla de espera', async ({page}) => {
  await page.goto('/kiosco'); await expect(button(page,'Toca para comenzar')).toBeVisible();
});
test('pantalla inicial ofrece las dos modalidades', async ({page}) => {
  await mode(page); await expect(button(page,'Para llevar')).toBeVisible(); await expect(button(page,'Comer aquí')).toBeVisible();
});
test('selecciona recoger en el local', async ({page}) => {
  await menu(page); await expect(page.getByText('Para llevar',{exact:true})).toBeVisible();
});
test('selecciona atención en mesa', async ({page}) => {
  await menu(page,'Comer aquí'); await expect(page.getByText('Comer aquí',{exact:true})).toBeVisible();
});
test('filtra cafés', async ({page}) => {
  await menu(page); await button(page,'Cafés').click(); await expect(button(page,/Espresso/)).toBeVisible(); await expect(button(page,/Brownie/)).toHaveCount(0);
});
test('filtra postres', async ({page}) => {
  await menu(page); await button(page,'Postres').click(); await expect(button(page,/Brownie/)).toBeVisible(); await expect(button(page,/Espresso/)).toHaveCount(0);
});
test('impide agregar un producto agotado', async ({page}) => {
  await menu(page); await expect(button(page,/Latte agotado/)).toBeDisabled();
});
test('el carrito vacío queda deshabilitado', async ({page}) => {
  await menu(page); await expect(button(page,/Ver pedido/)).toBeDisabled();
});
test('agrega un artículo y muestra importe', async ({page}) => {
  await cart(page); await expect(page.getByText('Brownie',{exact:true})).toBeVisible(); await expect(page.locator('.kiosk-review-total')).toContainText('Bs 12.00');
});
test('aumenta cantidad y total', async ({page}) => {
  await cart(page); await button(page,'Agregar uno de Brownie').click(); await expect(page.locator('.kiosk-review-total')).toContainText('Bs 24.00');
});
test('quita la última unidad', async ({page}) => {
  await cart(page); await button(page,'Quitar uno de Brownie').click(); await expect(button(page,'Confirmar pedido')).toBeDisabled();
});
test('bloquea mesas ocupadas o reservadas y envía el número seleccionado', async ({page}) => {
  await cart(page,'Comer aquí');
  await expect(button(page,/Mesa 4 .*Ocupada/)).toBeDisabled();
  await expect(button(page,/Mesa 5 .*Reservada hasta/)).toBeDisabled();
  await expect(button(page,'Confirmar pedido')).toBeDisabled();
  await button(page,/Mesa 3 .*Libre/).click();
  const sent = page.waitForRequest((request) => request.url().endsWith('/rpc/crear_pedido_kiosco'));
  await button(page,'Confirmar pedido').click();
  expect((await sent).postDataJSON().p_mesa).toBe(3);
  await expect(page.getByText('QA-123')).toBeVisible();
});
test('si otro kiosco toma la mesa conserva el carrito y permite elegir otra', async ({page}) => {
  let taken = false;
  await page.route('**/rpc/web_mesas_kiosco', (route) => answer(route, [
    { numero: 3, capacidad: 4, estado: taken ? 'ocupada' : 'libre' },
    { numero: 4, capacidad: 4, estado: 'libre' },
  ]));
  await page.route('**/rpc/crear_pedido_kiosco', (route) => {
    if (route.request().postDataJSON().p_mesa !== 3) return answer(route, { code: 'QA-456', total: 12 });
    taken = true;
    return route.fulfill({ status: 400, json: { message: 'La mesa ya está ocupada o reservada' } });
  });
  await cart(page,'Comer aquí');
  await button(page,/Mesa 3 .*Libre/).click();
  await button(page,'Confirmar pedido').click();
  await expect(page.getByRole('alert')).toContainText('La mesa ya está ocupada');
  await expect(button(page,/Mesa 3 .*Ocupada/)).toBeDisabled();
  await expect(page.getByText('Brownie',{exact:true})).toBeVisible();
  await button(page,/Mesa 4 .*Libre/).click();
  await button(page,'Confirmar pedido').click();
  await expect(page.getByText('QA-456')).toBeVisible();
});
test('el kiosco muestra únicamente efectivo', async ({page}) => {
  await cart(page); await expect(page.getByText('Efectivo', {exact:true})).toBeVisible(); await expect(page.getByText('QR bancario')).toHaveCount(0);
});
test('confirma y muestra comprobante con pago simulado', async ({page}) => {
  await cart(page); await button(page,'Confirmar pedido').click();
  await expect(page.getByText('QA-123')).toBeVisible(); await expect(page.getByText('Pago registrado')).toBeVisible();
});
test('pide iniciar sesión para entrar a caja', async ({page}) => {
  await page.goto('/vendedor/resumen'); await expect(page.getByRole('heading',{name:'Inicia sesión para continuar'})).toBeVisible();
});
test('la pantalla de ingreso permite recuperar clave', async ({page}) => {
  await page.goto('/login'); await button(page,'Crear o recuperar mi contraseña').click(); await expect(button(page,'Enviar enlace')).toBeVisible();
});

test('aplica una promoción y envía el código para validarlo en el servidor', async ({page}) => {
  await page.route('**/promociones_web?*', (route) => answer(route, [{
    id: 'demo', titulo: 'Pausa Atipax', descripcion: 'Ejemplo', codigo: 'DEMOCAFE10', descuento: 10,
  }]));
  await page.route('**/rpc/web_cupon_kiosco', (route) => answer(route, 10));
  await page.route('**/rpc/web_crear_kiosco_con_cupon', (route) => answer(route, { code:'QA-PROMO', total:10.80 }));
  await menu(page);
  await button(page,/Aplicar DEMOCAFE10/).click();
  await button(page,/Brownie/).click();
  await button(page,/Ver pedido/).click();
  await expect(page.locator('.kiosk-review-total')).toContainText('Bs 10.80');
  const submitted = page.waitForRequest((request) => request.url().endsWith('/rpc/web_crear_kiosco_con_cupon'));
  await button(page,'Confirmar pedido').click();
  expect((await submitted).postDataJSON()).toMatchObject({ p_codigo:'DEMOCAFE10', p_descuento:10 });
  await expect(page.getByText('QA-PROMO')).toBeVisible();
});

test('la voz revisa el carrito y solo lo envía tras confirmar el resumen', async ({page}) => {
  await page.addInitScript(() => {
    window.voiceReplies = [];
    Object.defineProperty(window.speechSynthesis, 'speak', { value: (utterance) => {
      window.voiceReplies.push(utterance.text);
      setTimeout(() => utterance.onend?.(), 0);
    } });
  });
  await page.route('**/src/lib/kioskSpeech.js', (route) => route.fulfill({ contentType:'text/javascript', body: [
    'export function captureKioskSpeech({onStatus, onResult}) {',
    '  queueMicrotask(() => onStatus("listening"));',
    '  window.say = (phrase) => { delete window.say; onResult(phrase); };',
    '  return { cancel() { delete window.say; } };', '}',
  ].join('\n') }));
  const attempts = [];
  const writes = () => attempts.length;
  await page.route('**/rpc/crear_pedido_kiosco', (route) => {
    attempts.push(route.request().postDataJSON().p_solicitud);
    if (attempts.length === 1) return route.fulfill({ status:429, json:{ code:'PT429' } });
    return answer(route,{code:'QA-VOICE',total:12});
  });
  let paid = false;
  await page.route('**/rpc/consultar_cobro_kiosco', (route) => answer(route, { pagado:paid, cancelado:false }));
  const say = async (phrase) => {
    await page.waitForFunction(() => typeof window.say === 'function');
    await page.evaluate((word) => window.say(word), phrase);
  };
  await page.goto('/kiosco');
  await expect(button(page, 'Pedir por voz')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Pedir por voz')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('para llevar o comer aquí');
  await say('Comer aquí');
  await page.route('**/rpc/web_pedir_ayuda_kiosco', (route) => answer(route, true));
  await say('Necesito ayuda');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('Solicitud enviada');
  await say('Ayuda');
  await say('Repite');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.filter((line) => line.includes('Puedes decir dime la carta')).length)).toBe(2);
  await say('Qué mesas hay libres');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('Mesa 3, para 4 personas');
  await say('Mesa tres');
  await say('Un brownie');
  await say('Sí enviar');
  expect(writes()).toBe(0);
  await say('Enviar pedido');
  await say('No enviar');
  expect(writes()).toBe(0);
  await say('Pagar en efectivo');
  await say('Léeme mi pedido');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toMatch(/12\.00 bolivianos\. Pago en caja en efectivo/);
  await say('Enviar pedido');
  await say('Pagar con QR');
  await say('Sí enviar');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('Primero di');
  expect(writes()).toBe(0);
  await say('Enviar pedido');
  await say('Sí enviar');
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('Hay demasiados pedidos');
  await expect(button(page, 'Pedir por voz')).toBeEnabled();
  expect(writes()).toBe(1);
  await button(page, 'Pedir por voz').click();
  await say('Enviar pedido');
  await say('Sí enviar');
  await expect(page.getByText('QA-VOICE')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pedido recibido' })).toBeFocused();
  await button(page, 'Escuchar código y estado').click();
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('Pago pendiente');

  await expect(page.getByText(/paga .* en efectivo/)).toBeVisible();
  expect(writes()).toBe(2);
  expect(attempts[1]).toBe(attempts[0]);
  paid = true;
  await expect(page.getByText('Pago registrado', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.voiceReplies.join(' '))).toContain('Pago registrado');
});

test('la portada carga su foto y filtra la carta desde el acceso de postres en móvil', async ({page}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const hero = page.locator('.atipax-hero');
  await expect(hero.getByRole('heading', { level: 1 })).toContainText('Cafe para volar.');
  await expect.poll(() => hero.locator('img').first().evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  const heroPhoto = await hero.locator('img').boundingBox();
  expect(heroPhoto.width / heroPhoto.height).toBeCloseTo(4 / 3);
  const menu = page.locator('#menu');
  await expect(menu.getByRole('button', { name: 'Postres', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Categorias de la carta' }).getByRole('link', { name: 'Postres' }).click();
  await expect(menu.getByRole('heading', { name: 'Brownie', exact: true })).toBeVisible();
  await expect(menu.getByRole('heading', { name: 'Espresso', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('la tienda móvil desliza favoritos, cambia de video y muestra sugerencias en el carrito', async ({page}) => {
  await page.setViewportSize({ width:390,height:844 });
  await page.goto('/');
  const favorites = page.getByRole('region', { name:'Favoritos de la casa' });
  await favorites.getByRole('button', { name:'Siguiente favorito' }).click();
  await expect.poll(() => favorites.locator('#favorites-track').evaluate((track) => track.scrollLeft)).toBeGreaterThan(0);
  const videos = page.getByRole('region', { name:'De la barra a tu mesa' });
  await videos.getByRole('button',{name:'De la carta',exact:true}).click();
  await expect(videos.locator('video')).toHaveAttribute('src', /kiosco-productos\.mp4/);
  const item = page.locator('#menu .product-card').filter({has:page.getByRole('heading',{name:'Brownie',exact:true})});
  await item.getByRole('button',{name:'Agregar',exact:true}).click();
  const dock = page.getByRole('button', { name: /Ver mi pedido.*1 producto.*Bs 12/ });
  await expect(dock).toHaveCSS('position', 'fixed');
  await dock.click();
  const cart = page.getByRole('dialog',{name:'Mi pedido'});
  await cart.getByRole('region',{name:'Para acompañar'}).getByRole('button',{name:/Espresso/}).click();
  await expect(cart.locator('.order-cart__total')).toContainText('Bs 22.00');
  await cart.getByRole('button',{name:'Continuar pedido'}).click();
  await expect(page.getByRole('dialog',{name:'Datos del pedido'}).getByText('Para recoger')).toBeVisible();
});

test('la portada muestra fotos del combo y agrega ambos productos juntos', async ({ page }) => {
  await page.route('**/rest/v1/productos?*', (route) => answer(route, [
    ...products,
    { id: 'cap', nombre: 'Capuchino', precio: 16, stock: 10, categoria_id: 'cafes' },
  ]));
  await page.route('**/rest/v1/promociones_web?*', (route) => answer(route, [
    { id: 'promo', titulo: 'Pausa Atipax', codigo: 'DEMOCAFE10', descuento: 10 },
  ]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('navigation', {name:'Navegacion principal'}).getByRole('link', {name:'Promos y combos'}).click();
  const combo = page.getByRole('article', { name: 'Pausa dulce' });
  await expect(combo.getByRole('img')).toHaveCount(2);
  const promo = page.locator('.atipax-promo').filter({ hasText: 'Pausa Atipax' });
  await expect(promo.locator('img')).toHaveAttribute('src', /atipax-capuchino/);
  await expect(promo.getByText('10% de descuento')).toBeVisible();
  await page.getByRole('button', { name: /Agregar Pausa dulce/ }).click();
  const cart = page.getByRole('dialog');
  await expect(cart.getByText('Capuchino', { exact: true })).toBeVisible();
  await expect(cart.getByText('Brownie', { exact: true })).toBeVisible();
  await expect(cart.getByText('Bs 28.00', { exact: true }).first()).toBeVisible();
});

test('la ficha de café muestra su perfil y abre el acompañamiento sugerido', async ({ page }) => {
  await page.route('**/rest/v1/productos?*', (route) => answer(route, [
    ...products,
    { id: 'cap', nombre: 'Capuchino', precio: 16, stock: 10, categoria_id: 'cafes' },
  ]));
  await page.goto('/');
  await page.locator('#menu').getByRole('button', { name: 'Ver informacion de Capuchino' }).click();
  const details = page.getByRole('dialog');
  await expect(details.getByText('Espuma de leche')).toBeVisible();
  await details.getByRole('button', { name: /Queda bien con Brownie/ }).click();
  await expect(details.getByRole('heading', { name: 'Brownie' })).toBeVisible();
  await expect(page.locator('.atipax-gallery figure')).toHaveCount(3);
});

test('la carta móvil guarda favoritos al recargar y busca aunque falten tildes', async ({ page }) => {
  await page.route('**/rest/v1/productos?*', (route) => answer(route, [
    ...products, { id: 'tiramisu', nombre: 'Tiramisú en vaso', precio: 23, stock: 6, categoria_id: 'postres' },
  ]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.locator('#menu');
  await menu.getByRole('textbox', { name: 'Buscar en la carta' }).fill('  tiramisu   vaso  ');
  await expect(menu.getByRole('heading', { name: 'Tiramisu en vaso' })).toBeVisible();
  await expect(menu.getByRole('heading', { name: 'Brownie' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Favorito: Tiramisu en vaso' }).click();
  await page.reload();
  await menu.getByRole('button', { name: 'Mis favoritos 1' }).click();
  await expect(menu.getByRole('button', { name: 'Favorito: Tiramisu en vaso' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('heading', { name: 'Brownie' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Favorito: Tiramisu en vaso' }).click();
  await expect(menu.getByText('Toca el corazon de un producto para guardarlo aqui.')).toBeVisible();
});

test('el pedido web muestra un QR y un enlace privado para seguirlo', async ({ page }) => {
  const token = '10000000-0000-4000-8000-000000000001';
  const requests = [];
  await page.route('**/rest/v1/rpc/web_enviar_pedido_carta', (route) => {
    requests.push(route.request().postDataJSON().p_solicitud);
    return requests.length === 1
      ? route.fulfill({ status: 429, json: { code: 'PT429' } })
      : answer(route, { code: 'QA-WEB', token, total: 13 });
  });
  await page.route('**/rest/v1/rpc/consultar_pedido_web', (route) => {
    expect(route.request().postDataJSON()).toEqual({p_token: token});
    return answer(route, { code:'QA-WEB', estado:'preparando', entrega:'recoger', total:12 });
  });
  await page.goto('/');
  await page.locator('#menu article').filter({hasText:'Brownie'}).getByRole('button', {name:'Agregar', exact:true}).click();
  await button(page, /Abrir pedido con 1/).click();
  await button(page, 'Continuar pedido').click();
  await page.getByLabel('Nombre', {exact:true}).fill('Cliente de prueba');
  await page.getByLabel('Telefono', {exact:true}).fill('00000000');
  await button(page, 'Confirmar pedido').click();
  await expect(page.getByRole('alert')).toContainText('Hay demasiados pedidos');
  await button(page, 'Confirmar pedido').click();
  await expect(page.getByRole('dialog').getByText('Bs 13.00')).toBeVisible();
  expect(requests[0]).toMatch(/^[a-f0-9]{32}$/);
  expect(requests[1]).toBe(requests[0]);
  await expect(page.getByRole('img', {name:/Escanea este QR/})).toHaveAttribute('src', /^data:image\/png/);
  await page.getByRole('dialog').getByRole('link', {name:'Seguir mi pedido'}).click();
  await expect(page.getByRole('heading', {name:'Estado de tu pedido'})).toBeVisible();
  await expect(page.getByText('QA-WEB', {exact:false})).toBeVisible();
  await expect(page.locator('[aria-current=step]')).toHaveText('Preparando');
});

test('la navegación principal sigue visible en un celular estrecho y respeta movimiento reducido', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/');
  const nav = page.getByRole('navigation', {name:'Navegacion principal'});
  for (const name of ['Menu','Promos y combos','Nosotros','Ubicacion']) {
    await expect(nav.getByRole('link', { name, exact:true })).toBeVisible();
  }
  await expect(page.locator('.atipax-hero-photo')).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await expect(page.locator('.atipax-hero-photo')).toHaveCSS('animation-name', 'atipax-photo-enter');
  await nav.getByRole('link', { name:'Menu', exact:true }).click();
  await expect(page).toHaveURL(/#menu$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('la carta ordena precios y la galería amplía fotos en móvil', async ({ page }) => {
  await page.setViewportSize({ width:390,height:844 });
  await page.goto('/');
  const menu = page.locator('#menu');
  await menu.getByLabel('Ordenar').selectOption('high');
  await expect(menu.locator('.product-card h3').first()).toHaveText('Latte agotado');
  await page.getByRole('button',{name:'Ampliar: La barra'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('img',{name:'La barra'})).toBeVisible();
  await dialog.getByRole('button',{name:'Siguiente foto'}).click();
  await expect(dialog.getByRole('img',{name:'Cafe recien servido'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('las tarjetas, la ficha y el carrito animan sus cambios con movimiento habilitado', async ({ page }) => {
  await page.setViewportSize({ width:390,height:844 });
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.goto('/');
  const menu = page.locator('#menu');
  const card = menu.locator('.product-card').filter({has:page.getByRole('heading',{name:'Brownie',exact:true})});
  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveCSS('animation-name','atipax-intro');
  await card.getByRole('button',{name:'Ver informacion de Brownie'}).click();
  await expect(page.getByRole('dialog')).toHaveCSS('animation-name','atipax-modal-enter');
  await page.keyboard.press('Escape');
  await card.getByRole('button',{name:'Agregar',exact:true}).click();
  await page.getByRole('button',{name:/Abrir pedido con 1/}).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.locator('.order-cart__surface')).toHaveCSS('animation-name','atipax-drawer-in');
  await drawer.getByRole('button',{name:'Continuar pedido'}).click();
  await expect(drawer.locator('.order-cart__form')).toHaveCSS('animation-name','atipax-intro');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await expect(drawer.locator('.order-cart__form')).toHaveCSS('animation-name','none');
});

test('el combo de portada cambia con las flechas y agrega la seleccion', async ({ page }) => {
  await page.route('**/rest/v1/productos?*', (route) => answer(route, [
    ...products,
    { id: 'cap', nombre: 'Capuchino', precio: 16, stock: 10, categoria_id: 'cafes' },
    { id: 'tiramisu', nombre: 'Tiramisú en vaso', precio: 23, stock: 6, categoria_id: 'postres' },
  ]));
  await page.setViewportSize({ width:390,height:844 });
  await page.goto('/');
  const hero = page.locator('.atipax-hero');
  await hero.getByRole('button', { name:'Siguiente combo' }).click();
  await expect(hero.getByRole('status')).toHaveText('2 / 2');
  await hero.getByRole('button', { name:/Agregar Tarde italiana/ }).click();
  const cart = page.getByRole('dialog');
  await expect(cart.getByText('Espresso', { exact:true })).toBeVisible();
  await expect(cart.getByText('Tiramisu en vaso', { exact:true })).toBeVisible();
});

test('muestra la taza mientras llega la aplicacion y luego mientras carga la carta', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let releaseScript;
  let releaseProducts;
  const scriptGate = new Promise((resolve) => { releaseScript = resolve; });
  const productGate = new Promise((resolve) => { releaseProducts = resolve; });
  await page.route('**/src/main.jsx', async (route) => {
    await scriptGate;
    await route.continue();
  });
  await page.route('**/rest/v1/productos?**', async (route) => {
    await productGate;
    await answer(route, products);
  });
  try {
    await page.goto('/', { waitUntil: 'commit' });
    const boot = page.locator('#atipax-boot');
    await expect(boot).toBeVisible();
    await expect(boot.locator('.atipax-coffee')).toHaveCSS('animation-name', 'atipax-cup-brew');
    releaseScript();
    await expect(boot).toHaveCount(0);
    await expect(page.getByText('Cargando la carta…')).toBeVisible();
    releaseProducts();
    await expect(page.getByText('Cargando la carta…')).toHaveCount(0);
    await expect(page.locator('#menu .product-card')).toHaveCount(3);
  } finally {
    releaseScript();
    releaseProducts();
  }
});

test('anima el cambio de pagina y omite la transicion con movimiento reducido', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const transition = page.locator('.atipax-route-transition');
  await button(page, 'Equipo').click();
  await expect(page).toHaveURL(/login$/);
  await expect(transition).toHaveCSS('animation-name', 'atipax-page-dissolve');
  await expect(page.getByRole('heading', { name: 'Bienvenido' })).toBeVisible();
  await expect(transition).toHaveCount(0);

  await page.goBack();
  await expect(transition).toHaveCSS('animation-name', 'atipax-page-dissolve');
  await expect(transition).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button(page, 'Equipo').click();
  await expect(page).toHaveURL(/login$/);
  await expect(transition).toHaveCount(0);
});

test('reintenta la carta sin perder el pedido tras un error de conexion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const brownie = page.locator('#menu .product-card').filter({ has: page.getByRole('heading', { name: 'Brownie' }) });
  await brownie.getByRole('button', { name: 'Agregar', exact: true }).click();
  await expect(page.getByRole('button', { name: /Ver mi pedido.*1 producto/ })).toBeVisible();
  let offline = true;
  await page.route('**/rest/v1/productos?**', (route) => offline
    ? route.fulfill({ status: 503, json: { message: 'Servicio temporalmente no disponible' } })
    : answer(route, products));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Tu pedido sigue guardado', { timeout: 15000 });
  const dock = page.getByRole('button', { name: /Ver mi pedido.*1 producto.*Bs 12/ });
  await expect(dock).toBeVisible();
  offline = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(brownie).toBeVisible();
  await dock.click();
  await expect(page.getByRole('dialog', { name: 'Mi pedido' }).locator('.order-cart__total')).toContainText('Bs 12.00');
});

test('el kiosco mantiene fijo el pago en pantalla pequena y despliega el cupon al pedirlo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 710 });
  await cart(page, 'Comer aquí');
  const dock = page.locator('.kiosk-pay-dock');
  const confirm = button(page, 'Confirmar pedido');
  await expect(dock).toHaveCSS('position', 'fixed');
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await expect(confirm).toBeDisabled();
  await button(page, /Mesa 3 .*Libre/).click();
  await expect(confirm).toBeEnabled();
  await expect(page.getByText('Efectivo', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Cupon' })).toBeHidden();
  await page.getByText('Tengo un cupon', { exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Cupon' })).toBeVisible();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await confirm.click();
  await expect(page.getByText('QA-123')).toBeVisible();
});

test('al desconectar el kiosco conserva el pedido y reusa el identificador si se pierde la respuesta', async ({ page, context }) => {
  const attempts = [];
  await page.route('**/rpc/crear_pedido_kiosco', (route) => {
    attempts.push(route.request().postDataJSON());
    return attempts.length === 1 ? route.abort('internetdisconnected') : answer(route, { code: 'QA-REINTENTO', total: 12 });
  });
  await cart(page);
  const confirm = button(page, 'Confirmar pedido');
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: 'Sin internet' })).toBeVisible();
  await expect(confirm).toBeDisabled();
  await expect(page.locator('.kiosk-review-total')).toContainText('Bs 12.00');
  expect(attempts).toHaveLength(0);

  await context.setOffline(false);
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('Tu carrito sigue aqui');
  await expect(page.locator('.kiosk-review-total')).toContainText('Bs 12.00');
  await confirm.dblclick();
  await expect(page.getByText('QA-REINTENTO', { exact: true })).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
});

test('el kiosco libera la pantalla para el siguiente cliente cuando abandonan el carrito', async ({ page }) => {
  await page.clock.install();
  await cart(page);
  await page.clock.fastForward(90_000);
  await expect(button(page, 'Continuar pedido')).toBeVisible();
  await page.clock.fastForward(15_000);
  await button(page, 'Toca para comenzar').click();
  await button(page, 'Para llevar').click();
  await expect(button(page, /Ver pedido/)).toBeDisabled();
});

test('el aviso de pago y el boton quedan juntos en horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1040, height: 640 });
  await cart(page, 'Comer aquí');
  await button(page, /Mesa 3 .*Libre/).click();
  await expect(page.getByText('Pago en caja', { exact: true })).toBeInViewport();
  await expect(button(page, 'Confirmar pedido')).toBeInViewport({ ratio: 1 });
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 640 }]) {
  test('las acciones del kiosco permanecen visibles a ' + viewport.width + ' px', async ({ page }) => {
    await page.setViewportSize(viewport);
    const choices = Array.from({ length: 10 }, (_, index) => [
      { id: 'sin-' + index, grupo: 'Opción ' + index, nombre: 'Sin extra ' + index, precio: 0, predeterminado: true },
      { id: 'extra-' + index, grupo: 'Opción ' + index, nombre: 'Extra ' + index, precio: 1 },
    ]).flat();
    const brownie = { ...products[0], imagen_url: '/assets/atipax-brownie.jpg', extras_web: choices };
    await page.route(/\/rest\/v1\/productos(?:\?|$)/, (route) => answer(route, [brownie, ...products.slice(1)]));
    await page.route('**/rpc/web_mesas_kiosco', (route) => answer(route, Array.from({ length: 18 }, (_, index) => ({
      numero: index + 1, capacidad: 4, estado: 'libre',
    }))));

    await mode(page);
    await expect(button(page, 'Para llevar')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Comer aquí')).toBeInViewport({ ratio: 1 });
    await button(page, 'Comer aquí').click();
    await button(page, /Brownie/).click();
    const panel = page.getByRole('dialog', { name: 'Brownie' });
    const add = panel.getByRole('button', { name: /^Agregar al pedido/ });
    await expect(add).toBeInViewport({ ratio: 1 });
    await panel.getByRole('button', { name: /^Extra 9/ }).click();
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(add).toContainText('Bs 13.00');
    await add.click();

    await button(page, /Ver pedido/).click();
    const confirm = button(page, 'Confirmar pedido');
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await expect(confirm).toBeDisabled();
    await button(page, /^Mesa 18 .*Libre/).click();
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await expect(confirm).toBeEnabled();
    await expect(page.locator('.kiosk-review-total')).toContainText('Bs 13.00');
  });
}

test('el kiosco reintenta el mismo pedido tras recargar y termina sin dejar un carrito guardado', async ({ page }) => {
  const submissions = [];
  await page.route('**/rpc/crear_pedido_kiosco', (route) => {
    submissions.push(route.request().postDataJSON());
    return submissions.length === 1
      ? route.abort('connectionreset')
      : answer(route, { code: 'QA-RECUPERADO', total: 12 });
  });
  await cart(page);
  await button(page, 'Confirmar pedido').click();
  await expect(page.getByRole('alert')).toContainText('Tu carrito sigue aqui');
  await page.reload();
  await expect(page.locator('.kiosk-review-total')).toContainText('Bs 12.00');

  await button(page, 'Confirmar pedido').click();
  await expect(page.getByText('QA-RECUPERADO')).toBeVisible();
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toEqual(submissions[0]);

  await page.reload();
  await expect(page.getByText('QA-RECUPERADO')).toBeVisible();
  await button(page, 'Terminar').click();
  await page.reload();
  await expect(button(page, 'Toca para comenzar')).toBeVisible();
  expect(submissions).toHaveLength(2);
});
