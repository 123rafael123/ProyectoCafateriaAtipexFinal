import { expect, test } from '@playwright/test';

test('el administrador consulta el total, los productos y el detalle entre dos fechas', async ({ page }) => {
  const user = { id: 'test-admin', email: 'admin@example.com', aud: 'authenticated' };
  await page.addInitScript(({ user }) => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify({
      access_token: 'test-token', refresh_token: 'test-refresh', user,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }));
  }, { user });
  await page.route('**/auth/v1/user', (route) => route.fulfill({ json: user }));
  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/perfiles_web')) {
      const profile = { user_id: user.id, nombre: 'Admin', rol: 'admin', activo: true };
      return route.fulfill({ json: [profile] });
    }
    if (!url.pathname.endsWith('/ventas') || !url.searchParams.has('estado')) {
      return route.fulfill({ json: [] });
    }
    const dates = url.searchParams.getAll('fecha');
    if (!dates.includes('gte.2026-11-30T00:00:00-04:00') ||
        !dates.includes('lt.2026-12-02T00:00:00-04:00')) {
      return route.fulfill({ json: [] });
    }
    expect(url.searchParams.get('estado')).toBe('eq.completada');
    return route.fulfill({ json: [
      { id: 'sale-1', fecha: '2026-12-02T03:45:00Z', metodo_pago: 'qr', total: 24, venta_items_web: [
        { id: 1, producto_id: 'brownie', nombre: 'Brownie', cantidad: 2, precio_unitario: 12 },
      ] },
      { id: 'sale-2', fecha: '2026-11-30T04:00:00Z', metodo_pago: 'efectivo', total: 20, venta_items_web: [
        { id: 2, producto_id: 'brownie', nombre: 'Brownie', cantidad: 1, precio_unitario: 12 },
        { id: 3, producto_id: 'cafe', nombre: 'Café', cantidad: 1, precio_unitario: 8 },
      ] },
      { id: 'sale-3', fecha: '2026-12-01T10:00:00Z', metodo_pago: 'efectivo', total: 6, venta_items_web: [] },
    ] });
  });

  await page.goto('/admin/historial');
  const report = page.locator('.sales-report');
  await expect(report.getByText('No hay ventas cobradas en este período')).toBeVisible();
  await report.getByRole('button', { name: 'Elegir fechas' }).click();
  await report.getByLabel('Desde').fill('2026-11-30');
  await report.getByLabel('Hasta').fill('2026-12-01');
  await report.getByRole('button', { name: 'Ver ventas', exact: true }).click();
  await expect(report.getByText('Bs 50.00', { exact: true })).toBeVisible();
  await expect(report.getByRole('row', { name: /Brownie/ })).toContainText('Bs 36.00');
  await expect(report.getByText(/Hay ventas sin detalle guardado/)).toBeVisible();
  await report.locator('summary').filter({ hasText: 'QR bancario' }).click();
  await expect(report.getByText('2 × Brownie', { exact: true })).toBeVisible();
  await expect(report.getByRole('button', { name: 'Recibo Word' })).toBeVisible();
  await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await expect(report.getByText('Bs 50.00', { exact: true })).toBeVisible();

  await report.getByRole('button', { name: 'Ver ventas de prueba' }).click();
  await report.getByRole('button', { name: 'Hoy', exact: true }).click();
  await expect(report.getByText('Bs 54.00', { exact: true })).toBeVisible();
  await report.getByRole('button', { name: 'Últimos 7 días', exact: true }).click();
  await expect(report.getByText('Bs 162.00', { exact: true })).toBeVisible();
  await report.locator('summary').filter({ hasText: 'QR bancario' }).click();
  const download = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Recibo Word de prueba' }).click();
  expect((await download).suggestedFilename()).toBe('atipax-recibo-DEMO-1.docx');
  await report.getByRole('button', { name: 'Volver a ventas reales' }).click();
  await expect(report.getByText('No hay ventas cobradas en este período')).toBeVisible();
});
