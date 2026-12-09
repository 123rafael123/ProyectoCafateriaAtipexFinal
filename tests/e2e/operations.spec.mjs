import { expect, test } from '@playwright/test';

const account = { id:'table-account', mesas:[3], abierta_en:'2026-12-07T15:00:00Z' };
const order = { id:'table-order', codigo:'QA-MESA', mesa_numero:3, tipo_entrega:'mesa', origen:'web', estado:'recibido', total:15, pagado_en:null, created_at:'2026-12-07T15:01:00Z' };
const user = { id:'test-admin', email:'admin@example.com', aud:'authenticated' };
const profile = { user_id:user.id, nombre:'Admin', rol:'admin', activo:true };

test.beforeEach(async ({ page }) => {
  await page.addInitScript((accountUser) => localStorage.setItem('sb-127-auth-token', JSON.stringify({
    access_token:'mock-access', refresh_token:'mock-refresh', token_type:'bearer', expires_at: Math.floor(Date.now()/1000)+3600, user:accountUser,
  })), user);
  await page.route('**/auth/v1/user', (route) => route.fulfill({ json:user }));
  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const resource = url.pathname.split('/').at(-1);
    if (resource === 'perfiles_web') return route.fulfill({ json:url.searchParams.has('user_id') ? profile : [profile] });
    if (resource === 'mesas_web') return route.fulfill({ json:[{numero:3,capacidad:4,activa:true}] });
    if (resource === 'web_cuentas_mesa_abiertas') return route.fulfill({ json:[account] });
    if (resource === 'pedidos') return route.fulfill({ json:[order] });
    if (resource === 'pedido_items_web') return route.fulfill({ json:[{id:1,pedido_id:order.id,nombre:'Brownie',cantidad:1,subtotal:15,extras_web:[{nombre:'Crema batida'}]}] });
    return route.fulfill({ json:[] });
  });
});

test('la cuenta muestra las rondas y explica cuándo se puede liberar la mesa', async ({ page }) => {
  await page.goto('/admin/mesas');
  await page.getByRole('button',{name:/Mesa 3 .*Ocupada/}).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByText('1 × Brownie')).toBeVisible();
  await expect(panel.getByText('Crema batida')).toBeVisible();
  await expect(panel.getByText('Pendiente de cobro Bs 15.00')).toBeVisible();
  await expect(panel.getByRole('button',{name:'Cerrar cuenta y liberar'})).toBeDisabled();
  await panel.getByRole('button',{name:'Agregar ronda'}).click();
  await expect(panel.getByRole('combobox',{name:'Mesa'})).toHaveValue('3');
});

test('cocina muestra pedidos y permite avanzar a preparación', async ({ page }) => {
  await page.goto('/admin/cocina');
  const queue = page.getByRole('region',{name:'Por preparar'});
  await expect(queue.getByText('#QA-MESA')).toBeVisible();
  const update = page.waitForRequest((request) => request.method() === 'PATCH' && new URL(request.url()).pathname.endsWith('/pedidos'));
  await queue.getByRole('button',{name:'Empezar preparación'}).click();
  expect((await update).postDataJSON()).toEqual({estado:'preparando'});
});

test('kiosco envia a caja y cocina solo puede preparar despues de cobrar', async ({ page, context }) => {
  const ticket = { ...order, codigo: 'QA-KIOSCO', id: 'kiosk-order', origen: 'kiosco', tipo_entrega: 'recoger' };
  let placed = false;
  let charged = 0;
  const checkout = async (route) => {
    const resource = new URL(route.request().url()).pathname.split('/').at(-1);
    if (resource === 'productos') return route.fulfill({ json: [{ id: 'p1', nombre: 'Brownie', precio: 15, stock: 10 }] });
    if (resource === 'crear_pedido_kiosco') {
      placed = true;
      return route.fulfill({ json: { code: ticket.codigo, total: ticket.total } });
    }
    if (resource === 'consultar_cobro_kiosco') return route.fulfill({ json: { pagado: Boolean(charged) } });
    if (resource === 'perfiles_web') return route.fulfill({ json: profile });
    if (resource === 'web_pedidos_pendientes_cobro') return route.fulfill({ json: placed && !charged ? [ticket] : [] });
    if (resource === 'web_cobrar_pedido') {
      expect(route.request().postDataJSON()).toEqual({ p_pedido: ticket.id, p_metodo: 'efectivo' });
      charged++;
      ticket.pagado_en = new Date().toISOString();
      return route.fulfill({ json: 'qa-sale' });
    }
    if (resource === 'pedidos') {
      if (route.request().method() === 'PATCH') ticket.estado = route.request().postDataJSON().estado;
      return route.fulfill({ json: placed ? [ticket] : [] });
    }
    return route.fulfill({ json: [] });
  };
  await page.route('**/rest/v1/**', checkout);
  const teamSession = { access_token: 'mock-access', refresh_token: 'mock-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now()/1000)+3600, user };
  const openTeamScreen = async (path) => {
    const screen = await context.newPage();
    await screen.addInitScript((session) => localStorage.setItem('sb-127-auth-token', JSON.stringify(session)), teamSession);
    await screen.route('**/auth/v1/user', (route) => route.fulfill({ json: user }));
    await screen.route('**/rest/v1/**', checkout);
    await screen.goto(path);
    return screen;
  };

  await page.goto('/kiosco');
  await page.getByRole('button', { name: 'Toca para comenzar' }).click();
  await page.getByRole('button', { name: 'Para llevar', exact: true }).click();
  await page.getByRole('button', { name: /Brownie/ }).click();
  await page.getByRole('button', { name: /Ver pedido/ }).click();
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  await expect(page.getByText('Pendiente de pago', { exact: true })).toBeVisible();

  const kitchen = await openTeamScreen('/admin/cocina');
  await expect(kitchen.getByText(/pedido de kiosco espera cobro/)).toBeVisible();
  await expect(kitchen.getByRole('button', { name: 'Empezar preparación' })).toHaveCount(0);
  const cashier = await openTeamScreen('/vendedor/pedidos/pendientes');
  await cashier.getByLabel('Método de pago').selectOption('efectivo');
  await cashier.getByRole('button', { name: 'Confirmar cobro' }).click();
  await expect(page.getByText('Pago registrado', { exact: true })).toBeVisible({ timeout: 10000 });
  expect(charged).toBe(1);

  await kitchen.getByRole('button', { name: 'Actualizar cocina' }).click();
  const queue = kitchen.getByRole('region', { name: 'Por preparar' });
  await queue.getByRole('button', { name: 'Empezar preparación' }).click();
  await expect(kitchen.getByRole('region', { name: 'En preparación' })).toContainText('#QA-KIOSCO');
});

test('el boton de ayuda entrega un aviso que caja puede marcar atendido', async ({ page, context }) => {
  let requests = [];
  await page.route('**/rpc/web_pedir_ayuda_kiosco', async (route) => {
    const id = route.request().postDataJSON().p_solicitud;
    requests = [{ id, creado_en: new Date().toISOString() }];
    await route.fulfill({ json: true });
  });
  await page.goto('/kiosco');
  await page.getByRole('button', { name: 'Necesito ayuda' }).click();
  await expect(page.getByText(/Solicitud enviada/)).toBeVisible();
  const cash = await context.newPage();
  await cash.route('**/auth/v1/user', (route) => route.fulfill({ json: user }));
  await cash.route('**/rest/v1/**', async (route) => {
    const resource = new URL(route.request().url()).pathname.split('/').at(-1);
    if (resource === 'perfiles_web') return route.fulfill({ json: profile });
    if (resource === 'ayuda_kiosco') {
      if (route.request().method() === 'PATCH') requests = [];
      return route.fulfill({ json: requests });
    }
    return route.fulfill({ json: [] });
  });
  await cash.goto('/admin/pedidos');
  const queue = cash.getByRole('region', { name: 'Ayuda del kiosco' });
  await expect(queue.getByText(/Solicitud de ayuda en el kiosco/)).toBeVisible();
  await queue.getByRole('button', { name: 'Marcar atendida' }).click();
  await expect(queue.getByText('Sin solicitudes pendientes')).toBeVisible();
});
