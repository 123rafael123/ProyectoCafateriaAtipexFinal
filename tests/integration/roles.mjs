import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = await PGlite.create({ extensions: { pgcrypto } });
let checks = 0;
const check = async (name, execute) => {
  await execute();
  console.log('✓ ' + name);
  checks++;
};
const rows = async (sql, args) => (await db.query(sql, args)).rows;
const user = (index) => '10000000-0000-4000-8000-00000000000' + index;
const assume = (index) => db.exec("reset role; set role authenticated; set request.jwt.claim.sub = '" + user(index) + "'");
const request = '30000000-0000-4000-8000-000000000001';
const migrations = new URL('../../supabase/migrations/', import.meta.url);
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
  `);
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  for (const [index, role] of ['admin', 'vendedor', 'mesero', 'delivery', 'delivery'].entries()) {
    await db.query('insert into auth.users(id) values($1)', [user(index)]);
    await db.query('insert into perfiles_web(user_id,nombre,rol) values($1,$2,$3)', [user(index), role + index, role]);
  }
  await db.exec('insert into mesas_web(numero,capacidad,activa) values (994,4,true),(995,4,false)');
  const [product] = await rows("select id,precio from productos where activo and stock >= 2 and jsonb_array_length(coalesce(extras_web,'[]'::jsonb))=0 limit 1");
  const items = JSON.stringify([{ producto_id: product.id, cantidad: 2, precio_unitario: 1 }]);
  const create = (table = 994) => rows('select web_crear_pedido_mesero($1,$2,$3,$4) as result', [table, 'Indicación', items, request]);
  await db.exec('set role anon');
  await check('Anónimo no lista pedidos de mesa', () => assert.rejects(rows('select * from web_pedidos_mesero()'), /permission denied/));
  await check('Anónimo no crea pedidos como mesero', () => assert.rejects(create(), /permission denied/));
  await assume(3);
  await check('Delivery no puede crear comandas', () => assert.rejects(create(), /no autorizado/i));
  await check('Delivery no ve mesas del salón', async () => assert.deepEqual(await rows('select numero from mesas_web'), []));
  await assume(2);
  await check('Mesero ve mesas activas', async () => assert.deepEqual(await rows('select numero from mesas_web where numero in (994,995)'), [{numero:994}]));
  await check('Mesero no usa una mesa inactiva', () => assert.rejects(create(995), /no está disponible/));
  let saved;
  await check('La comanda se crea con código', async () => { [saved] = await create(); assert.ok(saved.result.code); });
  await check('El servidor calcula el total', () => assert.equal(Number(saved.result.total), 2 * Number(product.precio)));
  await check('Reintento conserva el código', async () => assert.deepEqual(await create(), [saved]));
  const [order] = await rows('select id,mesa_numero,estado from web_pedidos_mesero() where codigo=$1', [saved.result.code]);
  await check('El salón recibe la mesa correcta', () => assert.equal(order.mesa_numero, 994));
  await check('El pedido entra como recibido', () => assert.equal(order.estado, 'recibido'));
  await check('El mesero ve la cantidad', async () => assert.deepEqual(await rows('select cantidad from web_items_pedido_mesero($1)',[order.id]), [{cantidad:2}]));
  await check('El mesero no cambia un pedido recibido a entregado', () => assert.rejects(rows("select web_avanzar_pedido_mesero($1,'entregado')",[order.id]), /ya no está listo/));
  await assume(1);
  await check('Caja ve una sola fila por comanda', async () => assert.equal((await rows('select id from pedidos where codigo=$1',[saved.result.code])).length, 1));
  await check('Caja recibe la nota', async () => assert.deepEqual(await rows('select notas from pedidos where id=$1',[order.id]), [{notas:'Indicación'}]));
  await assume(0);
  await check('El alta queda auditada', async () => assert.equal((await rows("select id from auditoria_web where accion='pedido_mesero_creado' and entidad_id=$1",[order.id])).length,1));
  const kioskRequest = '30000000-0000-4000-8000-000000000002';
  await db.exec('reset role; set role anon');
  const [{receipt}] = await rows("select crear_pedido_kiosco('recoger',null,$1,$2) as receipt",[items,kioskRequest]);
  await check('El kiosco comienza pendiente de pago', async () => assert.deepEqual(await rows('select * from consultar_cobro_kiosco($1)',[kioskRequest]), [{pagado:false,cancelado:false}]));
  await assume(1);
  const [kiosk] = await rows('select id from pedidos where codigo=$1',[receipt.code]);
  const charge = () => rows("select cobrar_pedido_kiosco($1,'qr') as venta",[kiosk.id]);
  await check('Caja requiere turno para cobrar', () => assert.rejects(charge(), /Abre un turno/));
  await rows("select web_turno_caja('abrir',0)");
  const [{venta}] = await charge();
  await check('Reintentar el cobro conserva la misma venta', async () => assert.deepEqual(await charge(), [{venta}]));
  await check('El detalle del recibo tiene la cantidad registrada', async () => assert.deepEqual(await rows('select cantidad from venta_items_web where venta_id=$1',[venta]), [{cantidad:2}]));
  await db.exec('reset role; set role anon');
  await check('El kiosco recibe el estado pagado desde la base', async () => assert.deepEqual(await rows('select * from consultar_cobro_kiosco($1)',[kioskRequest]), [{pagado:true,cancelado:false}]));

  await db.exec('reset role');
  await db.query('insert into auth.users(id) values($1),($2)', [user(5), user(6)]);
  const mobileRequest = '30000000-0000-4000-8000-000000000003';
  const mobile = (address = 'Avenida de prueba 123') => rows(
    "select mobile_crear_pedido('77700000','delivery',$1,'',$2,$3) as result", [address, items, mobileRequest]);
  await assume(5);
  await rows("select mobile_crear_perfil('Cliente 5')");
  await check('Cliente no puede ingresar un domicilio incompleto', () => assert.rejects(mobile('x'), /dirección/));
  const [newOrder] = await mobile();
  await check('El pedido móvil usa el precio de la base y es idempotente', async () => {
    assert.equal(Number(newOrder.result.total), 2 * Number(product.precio));
    assert.deepEqual(await mobile(), [newOrder]);
  });
  const [clientOrder] = await rows('select * from mobile_mis_pedidos()');
  await check('Cliente ve sus productos y tipo de entrega', () => {
    assert.equal(clientOrder.tipo_entrega, 'delivery');
    assert.equal(clientOrder.items[0].cantidad, 2);
  });
  await assume(6);
  await rows("select mobile_crear_perfil('Cliente 6')");
  await check('El historial excluye pedidos de otras cuentas', async () => assert.deepEqual(await rows('select * from mobile_mis_pedidos()'), []));
  await check('Una cuenta no puede reutilizar la solicitud de otro cliente', () => assert.rejects(mobile(), /solicitud inválida/i));
  await assume(2);
  await rows("select mobile_crear_perfil('Intento de reemplazo')");
  await check('El alta pública conserva el rol existente y no habilita pedidos de cliente', () => assert.rejects(mobile(), /no autorizado/i));
  await assume(1);
  await rows('select web_asignar_delivery($1,$2,null)', [clientOrder.id, user(3)]);
  await db.query("update pedidos set estado='preparando' where id=$1", [clientOrder.id]);
  await db.query("update pedidos set estado='listo' where id=$1", [clientOrder.id]);
  await assume(4);
  await check('Un repartidor ajeno no ve el domicilio ni cambia la entrega', async () => {
    assert.deepEqual(await rows('select * from web_pedidos_delivery()'), []);
    await assert.rejects(rows("select web_avanzar_pedido_delivery($1,'en_camino')", [clientOrder.id]), /no está disponible/);
  });
  await assume(3);
  await check('Repartidor asignado recoge y entrega desde su cuenta', async () => {
    assert.equal((await rows('select direccion_entrega from web_pedidos_delivery()'))[0].direccion_entrega, 'Avenida de prueba 123');
    await rows("select web_avanzar_pedido_delivery($1,'en_camino')", [clientOrder.id]);
    await rows("select web_avanzar_pedido_delivery($1,'entregado')", [clientOrder.id]);
    assert.equal((await rows('select direccion_entrega from web_pedidos_delivery()'))[0].direccion_entrega, null);
  });
  await assume(5);
  await check('Cliente ve la entrega confirmada', async () => assert.equal((await rows('select estado from mobile_mis_pedidos()'))[0].estado, 'entregado'));

  assert.equal(checks, 30);
} finally {
  await db.close();
}
