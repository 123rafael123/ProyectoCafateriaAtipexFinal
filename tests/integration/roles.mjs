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
  await db.exec('reset role');

  await db.exec("insert into reservas_mesas_web(mesas,inicio,fin,ocupada,liberada) values (array[994]::smallint[],now()-interval '1 hour',now()+interval '1 hour',false,null),(array[995]::smallint[],now()+interval '1 hour',now()+interval '2 hours',false,null),(array[996]::smallint[],now()-interval '2 hours',now()-interval '1 hour',true,now())");
  await assume(2);
  await check('Mesero solo ve reservas activas, sin datos de cliente', async () => {
    const salon = await rows('select * from web_reservas_activas_mesero()');
    assert.equal(salon.length, 1);
    assert.deepEqual(salon[0].mesas, [994]);
    assert.deepEqual(Object.keys(salon[0]).sort(), ['fin','inicio','mesas','ocupada']);
  });
  await assume(3);
  await check('Repartidor no ve reservas de salón', async () => assert.deepEqual(await rows('select * from web_reservas_activas_mesero()'), []));
  await db.exec('reset role; set role anon');
  await check('Anónimo no puede consultar reservas de salón', () => assert.rejects(rows('select * from web_reservas_activas_mesero()'), /permission denied/));
  await assume(5);
  await check('Cliente ve la entrega confirmada', async () => assert.equal((await rows('select estado from mobile_mis_pedidos()'))[0].estado, 'entregado'));

  const checkout = (id, method = 'efectivo') => rows('select web_cobrar_pedido($1,$2) as id', [id, method]);
  const amount = Number(product.precio) * 2;
  await check('Cliente no registra pagos de caja', () => assert.rejects(checkout(clientOrder.id), /no autorizado/i));
  await assume(1);
  await check('La cola incluye pedidos de mesa y delivery aunque ya estén entregados', async () => {
    const pending = await rows('select id from web_pedidos_pendientes_cobro');
    assert.ok(pending.some((row) => row.id === order.id));
    assert.ok(pending.some((row) => row.id === clientOrder.id));
    assert.ok(!pending.some((row) => row.id === kiosk.id));
  });
  const [tableSale] = await checkout(order.id);
  await check('Mesa tiene una sola venta y los reintentos no cambian el método', async () => {
    assert.deepEqual(await checkout(order.id, 'tarjeta'), [tableSale]);
    const [sale] = await rows('select metodo_pago,total,turno_id from ventas where pedido_id=$1', [order.id]);
    assert.equal(sale.metodo_pago, 'efectivo');
    assert.equal(Number(sale.total), amount);
    assert.ok(sale.turno_id);
    assert.deepEqual(await rows('select cantidad from venta_items_web where venta_id=$1', [tableSale.id]), [{cantidad:2}]);
  });
  await check('Un pedido cobrado no se puede cancelar', () => assert.rejects(
    rows("update pedidos set estado='cancelado' where id=$1", [order.id]), /ya fue cobrado/));
  await checkout(clientOrder.id, 'tarjeta');
  await check('La vista previa y el cierre cuadran efectivo, QR y tarjeta', async () => {
    const [{ preview }] = await rows('select web_previsualizar_mi_caja() as preview');
    assert.deepEqual(preview.metodos, { efectivo: amount, qr: amount, tarjeta: amount });
    assert.equal(preview.efectivo_esperado, amount);
    await assert.rejects(rows("select web_turno_caja('cerrar',0)"), /motivo/);
    await rows("select web_turno_caja('cerrar',$1)", [amount]);
    const [shift] = await rows('select diferencia,totales from turnos_caja_web where id=$1', [preview.id]);
    assert.equal(Number(shift.diferencia), 0);
    assert.deepEqual(shift.totales, preview.metodos);
  });
  await check('Vendedor no abre el resumen global', () => assert.rejects(rows('select web_resumen_caja()'), /no autorizado/i));
  await assume(0);
  await check('El resumen concilia ventas por método y la bitácora identifica al cajero', async () => {
    const [{ summary }] = await rows('select web_resumen_caja() as summary');
    assert.equal(summary.cobrado, amount * 3);
    assert.equal(summary.pedidos_pendientes, 0);
    assert.deepEqual(summary.metodos, { efectivo: amount, qr: amount, tarjeta: amount });
    assert.deepEqual(await rows("select actor_id from auditoria_web where accion='cobro_pedido' and entidad_id=$1", [order.id]),
      [{ actor_id: user(1) }]);
  });

  await db.exec(`
    reset role;
    insert into mesas_web(numero,capacidad) values (981,4),(982,4),(983,4),(984,2);
    insert into reservas_mesas_web(mesas,inicio,fin,ocupada) values
      (array[981,982]::smallint[], now()-interval '1 hour', now()+interval '1 hour', false),
      (array[983]::smallint[], now()-interval '2 hours', now()-interval '1 hour', true),
      (array[984]::smallint[], now()+interval '1 hour', now()+interval '2 hours', false);
    set role anon;
  `);
  const tableRequest = '30000000-0000-4000-8000-000000000008';
  const kioskTableOrder = (table, key = tableRequest) =>
    rows("select crear_pedido_kiosco('mesa',$1,$2,$3) as result", [table, items, key]);
  const kioskStates = () => rows('select numero,estado,hasta,proxima_reserva from web_mesas_kiosco() where numero between 981 and 984');
  await check('El kiosco distingue horario actual, siguiente reserva y ocupación que continúa', async () => {
    const list = await kioskStates();
    assert.deepEqual(list.map(({estado}) => estado), ['reservada','reservada','ocupada','libre']);
    assert.ok(list[0].hasta);
    assert.ok(list[3].proxima_reserva);
    await assert.rejects(kioskTableOrder(null), /Elige una mesa/);
    await assert.rejects(kioskTableOrder(995), /mesa no está disponible/);
    await assert.rejects(kioskTableOrder(982), /ocupada o reservada/);
    await assert.rejects(kioskTableOrder(983), /ocupada o reservada/);
  });
  await db.exec(`
    reset role;
    update reservas_mesas_web set inicio=now()-interval '2 hours',fin=now()-interval '1 hour' where 981=any(mesas);
    update reservas_mesas_web set ocupada=false,liberada=now() where 983=any(mesas);
    set role anon;
  `);
  await check('La reserva vencida y la ocupación liberada vuelven a quedar libres', async () =>
    assert.deepEqual((await kioskStates()).map(({estado}) => estado), ['libre','libre','libre','libre']));
  const [salonOrder] = await kioskTableOrder(981);
  await check('Otro kiosco ve la mesa ocupada y un reintento conserva la comanda original', async () => {
    assert.equal((await kioskStates())[0].estado, 'ocupada');
    await assert.rejects(kioskTableOrder(981, '30000000-0000-4000-8000-000000000009'), /ocupada o reservada/);
    assert.deepEqual(await kioskTableOrder(981), [salonOrder]);
  });
  await assume(2);
  await check('Mesero recibe la comanda del kiosco en la mesa indicada', async () =>
    assert.deepEqual(await rows('select mesa_numero from web_pedidos_mesero() where codigo=$1', [salonOrder.result.code]),
      [{ mesa_numero: 981 }]));
  await assume(1);
  await check('Cancelar el pedido pendiente de kiosco libera la mesa', async () => {
    await rows("update pedidos set estado='cancelado' where codigo=$1", [salonOrder.result.code]);
    assert.equal((await kioskStates())[0].estado, 'libre');
  });

  await assume(2);
  await check('El mesero ocupa la mesa individual y el kiosco la bloquea', async () => {
    await rows('select web_ocupar_mesa(981::smallint,true)');
    assert.equal((await kioskStates())[0].estado, 'ocupada');
    await assert.rejects(kioskTableOrder(981, '30000000-0000-4000-8000-000000000010'), /ocupada o reservada/);
  });
  await check('El mesero libera la ocupación individual y queda auditada', async () => {
    await rows('select web_ocupar_mesa(981::smallint,false)');
    assert.equal((await kioskStates())[0].estado, 'libre');
    await assume(0);
    assert.equal((await rows("select id from auditoria_web where accion='liberar_mesa' and entidad_id='981'")).length, 1);
  });
  await db.exec(`
    reset role;
    insert into pedidos(tipo_entrega,estado,created_at,mesa_numero)
      select 'mesa','entregado',now(),981 from generate_series(1,125);
    insert into promociones_web(titulo,codigo,descuento,empieza_en,termina_en) values
      ('Prueba vigente','ATIPAX10',10,now()-interval '1 day',now()+interval '1 day'),
      ('Prueba vencida','VENCIDO',15,now()-interval '2 days',now()-interval '1 day');
  `);
  await assume(2);
  await check('Más de 100 servidos no ocultan una comanda activa anterior', async () => {
    const active = await rows("select codigo from web_pedidos_mesero() where estado in ('recibido','preparando','listo') order by created_at desc,id limit 100");
    assert.ok(active.some((row) => row.codigo === saved.result.code));
  });
  await assume(5);
  await check('El cupón valida vigencia, espacios y mayúsculas en el servidor', async () => {
    assert.equal(Number((await rows("select mobile_cupon_vigente(' atipax10 ') as value"))[0].value), 10);
    assert.equal((await rows("select mobile_cupon_vigente('VENCIDO') as value"))[0].value, null);
  });

  const lastRequest = '30000000-0000-4000-8000-000000000011';
  await db.exec('reset role; set role anon');
  const [fullOrder] = await rows(
    "select web_crear_kiosco_con_cupon('mesa',981,$1,$2,'ATIPAX10',10) as result", [items,lastRequest]);
  assert.equal(Number(fullOrder.result.total), Math.round(Number(product.precio)*90)*2/100);
  let lastOrderId;
  await assume(2);
  await check('Flujo completo: la comanda de kiosco aparece en sesión de mesero', async () => {
    const [created] = await rows('select id,mesa_numero from web_pedidos_mesero() where codigo=$1', [fullOrder.result.code]);
    assert.equal(created.mesa_numero, 981);
    lastOrderId = created.id;
  });
  await assume(1);
  await check('Flujo completo: caja registra un solo cobro y cuadra el turno', async () => {
    const [{ id: shift }] = await rows("select web_turno_caja('abrir',50) as id");
    const [first] = await checkout(lastOrderId);
    assert.deepEqual(await checkout(lastOrderId), [first]);
    const [sale] = await rows('select id,turno_id,total from ventas where pedido_id=$1', [lastOrderId]);
    assert.equal(sale.turno_id, shift);
    assert.equal(Number(sale.total), Number(fullOrder.result.total));
    assert.equal((await rows('select cantidad from venta_items_web where venta_id=$1', [first.id]))[0].cantidad, 2);
    await rows("select web_turno_caja('cerrar',$1)", [50 + Number(sale.total)]);
    assert.equal(Number((await rows('select diferencia from turnos_caja_web where id=$1', [shift]))[0].diferencia), 0);
  });

  await check('Una cuenta con rondas sin entregar no puede cerrarse', async () => {
    const [{cuenta_mesa_id: account}] = await rows('select cuenta_mesa_id from pedidos where id=$1',[lastOrderId]);
    await assert.rejects(rows('select web_cerrar_cuenta_mesa($1)',[account]), /Entrega todos/);
    await rows("update pedidos set estado='preparando' where id=$1",[lastOrderId]);
    await rows("update pedidos set estado='listo' where id=$1",[lastOrderId]);
    await assume(2);
    assert.deepEqual(await rows("select estado from web_pedidos_mesero() where id=$1",[lastOrderId]),[{estado:'listo'}]);
    await rows("select web_avanzar_pedido_mesero($1,'entregado')",[lastOrderId]);
    await assume(1);
    assert.equal((await kioskStates())[0].estado,'ocupada');
    await rows('select web_cerrar_cuenta_mesa($1)',[account]);
    assert.equal((await kioskStates())[0].estado,'libre');
  });
  await check('Caja y mesero agregan rondas a la misma cuenta', async () => {
    await rows('select web_crear_pedido_mesero($1,$2,$3,$4)', [981,'Ronda de caja',items,'40000000-0000-4000-8000-000000000001']);
    await assume(2);
    await rows('select web_crear_pedido_mesero($1,$2,$3,$4)', [981,'Ronda de mesero',items,'40000000-0000-4000-8000-000000000002']);
    const [account] = await rows('select mesas from web_cuentas_mesa_abiertas() where 981=any(mesas)');
    assert.deepEqual(account.mesas,[981]);
    await assume(1);
    const rounds = await rows("select cuenta_mesa_id from pedidos where notas in ('Ronda de caja','Ronda de mesero')");
    assert.equal(rounds.length,2);
    assert.equal(rounds[0].cuenta_mesa_id,rounds[1].cuenta_mesa_id);
  });
  await db.exec('reset role; set role anon');
  await check('El kiosco valida el cupón y mantiene el precio al reintentar', async () => {
    const id='40000000-0000-4000-8000-000000000003';
    const apply=(code, discount) => rows("select web_crear_kiosco_con_cupon('recoger',null,$1,$2,$3,$4) as receipt",[items,id,code,discount]);
    await assert.rejects(apply('DEMOCAFE10',10),/cambió o venció/);
    await assert.rejects(apply('ATIPAX10',15),/cambió o venció/);
    const [discounted] = await apply('ATIPAX10',10);
    assert.equal(Number(discounted.receipt.total), Math.round(Number(product.precio)*90)*2/100);
    assert.deepEqual(await apply('ATIPAX10',10),[discounted]);
  });

  await check('El QR de seguimiento expone solo el estado y la venta en efectivo conserva el detalle', async () => {
    const submit = () => rows(
      "select web_enviar_pedido_carta('Cliente ficticio','00000000','recoger','Prueba de integración',$1,$2) result",
      [JSON.stringify([{ producto_id: product.id, cantidad: 1 }]), '40200000-0000-4000-8000-000000000001'],
    );
    const [{ result }] = await submit();
    assert.equal(Number(result.total), Number(product.precio));
    assert.deepEqual(await submit(), [{ result }]);
    await assert.rejects(rows('select * from solicitudes_carta_web'), /permission denied/);
    const track = async () => (await rows('select consultar_pedido_web($1) as result', [result.token]))[0].result;
    assert.deepEqual(await track(), {code:result.code, estado:'recibido', total:Number(product.precio), entrega:'recoger'});
    await assume(1);
    const [incoming] = await rows('select id from pedidos where codigo=$1', [result.code]);
    await rows("update pedidos set estado='preparando' where id=$1", [incoming.id]);
    await rows("update pedidos set estado='listo' where id=$1", [incoming.id]);
    await rows("select web_turno_caja('abrir',0)");
    const [sale] = await checkout(incoming.id);
    assert.deepEqual(await checkout(incoming.id), [sale]);
    assert.deepEqual(await rows('select cantidad from venta_items_web where venta_id=$1', [sale.id]), [{cantidad:1}]);
    await db.exec('reset role; set role anon');
    assert.equal((await track()).estado, 'listo');
    await assert.rejects(rows('select * from seguimiento_web'), /permission denied/);
  });
  await check('Solo el administrador modifica los combos y archivar los oculta de la carta', async () => {
    await assume(0);
    const [combo] = await rows(
      "insert into combos_web(titulo,producto_1,producto_2) select 'Combo de prueba',$1,id from productos where id<>$1 limit 1 returning id",
      [product.id],
    );
    assert.ok(combo?.id);
    await db.exec('reset role; set role anon');
    assert.deepEqual(await rows('select id from combos_web where id=$1', [combo.id]), [combo]);
    await assert.rejects(rows('update combos_web set activo=false where id=$1', [combo.id]), /permission denied/);
    await assume(1);
    assert.deepEqual(await rows('update combos_web set activo=false where id=$1 returning id', [combo.id]), []);
    await assume(0);
    assert.deepEqual(await rows('update combos_web set activo=false where id=$1 returning id', [combo.id]), [combo]);
    await db.exec('reset role; set role anon');
    assert.deepEqual(await rows('select id from combos_web where id=$1', [combo.id]), []);
  });
  assert.equal(checks, 56);
  await db.exec('reset role; set role anon');
  const helpId = '30000000-0000-4000-8000-000000000089';
  const help = (id = helpId) => rows('select web_pedir_ayuda_kiosco($1) as sent', [id]);
  await check('El aviso de ayuda es idempotente y limita solicitudes seguidas', async () => {
    assert.deepEqual(await help(), [{ sent: true }]);
    assert.deepEqual(await help(), [{ sent: true }]);
    assert.deepEqual(await help('30000000-0000-4000-8000-000000000090'), [{ sent: false }]);
    await assert.rejects(rows('select id from ayuda_kiosco'), /permission denied/);
  });
  await assume(3);
  await check('Delivery no tiene acceso a los avisos del kiosco', async () => assert.deepEqual(await rows('select id from ayuda_kiosco'), []));
  await assume(1);
  await check('Caja puede leer y atender el aviso', async () => {
    assert.deepEqual(await rows('select id from ayuda_kiosco where atendido_en is null'), [{ id: helpId }]);
    await rows('update ayuda_kiosco set atendido_en = now() where id = $1 returning id', [helpId]);
    assert.deepEqual(await rows('select id from ayuda_kiosco where atendido_en is null'), []);
  });

  const orderAtLimit = (phone, key) => rows(
    "select web_enviar_pedido_carta('Cliente de prueba',$1,'recoger',null,$2,$3) as result",
    [phone, items, key],
  );
  const limitKey = '30000000-0000-4000-8000-000000000095';
  const nextLimitKey = '30000000-0000-4000-8000-000000000096';
  const assumePublicNetwork = (ip) => db.exec(
    'reset role; reset request.jwt.claim.sub; set role anon; set request.headers = \'{"cf-connecting-ip":"' + ip + '"}\'',
  );
  const rateLimited = (error) => error.code === 'PT429';
  await check('Los creadores internos y el registro de cuotas no están expuestos', async () => {
    await assumePublicNetwork('203.0.113.54');
    await assert.rejects(rows("select crear_pedido_web('Cliente','71234567','recoger',null,$1)", [items]), /permission denied/);
    await assert.rejects(rows("select crear_pedido_web_seguible('Cliente','71234567','recoger',null,$1)", [items]), /permission denied/);
    await assert.rejects(rows('select * from private.atipax_cuota_pedidos'), /permission denied/);
  });
  await check('Carta y kiosco comparten el límite de red y permiten recuperar un pedido ya creado', async () => {
    await db.exec('reset role');
    await db.exec("insert into private.atipax_cuota_pedidos(creado_en,red) select now(),md5('203.0.113.54/32') from generate_series(1,11)");
    await assumePublicNetwork('203.0.113.54');
    const savedOrder = await orderAtLimit('71234567', limitKey);
    assert.ok(savedOrder[0].result.code);
    await assert.rejects(orderAtLimit('72234567', nextLimitKey), rateLimited);
    await assert.rejects(rows("select crear_pedido_kiosco('recoger',null,$1,$2)", [items, nextLimitKey]), rateLimited);
    assert.deepEqual(await orderAtLimit('71234567', limitKey), savedOrder);
    await assumePublicNetwork('203.0.113.55');
    assert.ok((await orderAtLimit('72234567', nextLimitKey))[0].result.code);
  });
  await check('El límite del teléfono reconoce el prefijo de Bolivia y el cupo global protege frente a varias redes', async () => {
    await db.exec('reset role');
    await db.exec("insert into private.atipax_cuota_pedidos(creado_en,telefono) select now(),md5('73456789') from generate_series(1,4)");
    await assumePublicNetwork('203.0.113.58');
    await assert.rejects(orderAtLimit('+591 73456789', '30000000-0000-4000-8000-000000000097'), rateLimited);
    await db.exec('reset role');
    await db.exec("insert into private.atipax_cuota_pedidos(creado_en) select now() from generate_series(1,40)");
    await assumePublicNetwork('203.0.113.59');
    await assert.rejects(orderAtLimit('74567890', '30000000-0000-4000-8000-000000000098'), rateLimited);
    await db.exec('reset role');
    await rows("update private.atipax_cuota_pedidos set creado_en = now() - interval '11 minutes'");
    await assumePublicNetwork('203.0.113.59');
    assert.ok((await orderAtLimit('74567890', '30000000-0000-4000-8000-000000000098'))[0].result.code);
  });
} finally {
  await db.close();
}
