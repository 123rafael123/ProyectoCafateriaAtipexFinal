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
    if (name === 'productos') return answer(route, products);
    if (name === 'categorias') return answer(route, [{id:'cafes',nombre:'Cafés'},{id:'postres',nombre:'Postres'}]);
    if (name === 'crear_pedido_kiosco') return answer(route, { code:'QA-123',total:12 });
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
test('identifica mesa en modalidad salón', async ({page}) => {
  await cart(page,'Comer aquí'); await expect(page.getByLabel(/Número de mesa/)).toBeVisible();
});
test('permite seleccionar efectivo', async ({page}) => {
  await cart(page); await page.getByRole('radio',{name:/Efectivo/}).check(); await expect(page.getByRole('radio',{name:/Efectivo/})).toBeChecked();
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
