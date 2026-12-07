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
