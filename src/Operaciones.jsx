import { useEffect, useState } from 'react';
import { supabase, unwrap } from './lib/supabase';
import { money, dateTime } from './lib/format';
import { paymentMethods } from './AdminCash';

function useOperations(read, revision) {
  const [data, setData] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    try { setData(await read()); } catch (error) { setMessage(error.message); }
  };
  useEffect(() => { refresh(); }, [revision]);
  const run = async (operation, success, form) => {
    setBusy(true);
    setMessage('');
    try {
      await operation();
      form?.reset();
      setMessage(success);
      await refresh();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };
  return { data, message, busy, run };
}

export function Ingredients({ products }) {
  const { data, message, busy, run } = useOperations(() => Promise.all([
    unwrap(supabase.from('ingredientes_web').select('*').order('nombre')),
    unwrap(supabase.from('recetas_web').select('*')),
  ]));
  const [ingredients = [], recipes = []] = data;
  const [productId, setProductId] = useState('');
  const product = products.find((row) => row.id === productId);
  const saveIngredient = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    run(() => unwrap(supabase.from('ingredientes_web').insert({
      nombre: values.get('nombre').trim(), unidad: values.get('unidad'), stock: Number(values.get('stock')),
    })), 'Ingrediente agregado.', form);
  };
  const saveRecipe = (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    run(() => unwrap(supabase.from('recetas_web').upsert({
      producto_id: productId, ingrediente_id: values.get('ingrediente'),
      extra_id: values.get('extra'), cantidad: Number(values.get('cantidad')),
    })), 'Receta guardada.');
  };
  return <div className="operations-stack">
    <section className="panel">
      <h2>Ingredientes</h2>
      <form className="editor" onSubmit={saveIngredient}>
        <label>Nombre<input name="nombre" required /></label>
        <label>Unidad<select name="unidad"><option value="g">Gramos</option><option value="ml">Mililitros</option><option value="unidad">Unidades</option></select></label>
        <label>Stock inicial<input name="stock" required type="number" min="0" step=".001" /></label>
        <button className="primary-button" disabled={busy}>Agregar ingrediente</button>
      </form>
      {ingredients.map((ingredient) => <form className="editor" key={`${ingredient.id}-${ingredient.stock}`} onSubmit={(event) => {
        event.preventDefault();
        const stock = Number(new FormData(event.currentTarget).get('stock'));
        run(() => unwrap(supabase.from('ingredientes_web').update({ stock }).eq('id', ingredient.id)
          .eq('stock', ingredient.stock).select('id').single()), 'Stock actualizado.');
      }}>
        <label>{ingredient.nombre} ({ingredient.unidad})<input aria-label={`Stock de ${ingredient.nombre}`} name="stock" type="number" min="0" step=".001" required defaultValue={ingredient.stock} /></label>
        <button className="secondary-button" disabled={busy}>Actualizar stock</button>
      </form>)}
    </section>
    <section className="panel">
      <h2>Recetas y extras</h2>
      <label>Producto<select value={productId} onChange={(event) => setProductId(event.target.value)}>
        <option value="">Selecciona un producto</option>
        {products.map((row) => <option key={row.id} value={row.id}>{row.nombre}</option>)}
      </select></label>
      {product && <form className="editor" key={productId} onSubmit={saveRecipe}>
        <label>Ingrediente<select name="ingrediente" required><option value="">Selecciona</option>
          {ingredients.map((row) => <option key={row.id} value={row.id}>{row.nombre} ({row.unidad})</option>)}
        </select></label>
        <label>Parte de la receta<select name="extra"><option value="">Producto base</option>
          {(product.extras_web || []).map((extra) => <option key={extra.id} value={extra.id}>{extra.nombre}</option>)}
        </select></label>
        <label>Cantidad por producto<input name="cantidad" type="number" min=".001" step=".001" required /></label>
        <button className="primary-button" disabled={busy || !ingredients.length}>Guardar cantidad</button>
      </form>}
      <ul>{recipes.filter((row) => row.producto_id === productId).map((row) => {
        const ingredient = ingredients.find((item) => item.id === row.ingrediente_id);
        const extra = product?.extras_web?.find((item) => item.id === row.extra_id);
        return <li key={JSON.stringify(row)}>
          {extra?.nombre || row.extra_id || 'Producto base'} · {row.cantidad} {ingredient?.unidad} de {ingredient?.nombre}{' '}
          <button className="table-action" disabled={busy} onClick={() => run(() => unwrap(supabase.from('recetas_web').delete()
            .eq('producto_id', row.producto_id).eq('extra_id', row.extra_id).eq('ingrediente_id', row.ingrediente_id)),
          'Ingrediente retirado de la receta.')}>Quitar</button>
        </li>;
      })}</ul>
    </section>
    {message && <p role="status">{message}</p>}
  </div>;
}

export function CashShifts({ userId, staff, revision }) {
  const { data, message, busy, run } = useOperations(() => Promise.all([
    unwrap(supabase.from('turnos_caja_web').select('*')
      .order('cierra_en', { nullsFirst: true, ascending: false })
      .order('abre_en', { ascending: false }).limit(100)),
    unwrap(supabase.rpc('web_previsualizar_mi_caja'), null),
    supabase.rpc('web_movimientos_mi_caja').then((response) => response.error?.code === 'PGRST202' ? [] : unwrap(response)),
  ]), revision);
  const [shifts = [], preview, movements = []] = data;
  const open = shifts.find((row) => row.vendedor_id === userId && !row.cierra_en);
  const submit = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    run(() => unwrap(supabase.rpc('web_turno_caja', {
      p_accion: open ? 'cerrar' : 'abrir', p_monto: Number(values.get('monto')), p_motivo: values.get('motivo'),
    })), open ? 'Turno cerrado.' : 'Turno abierto.', form);
  };
  return <div className="operations-stack">
    <section className="panel">
      <h2>{open ? 'Cerrar mi turno' : 'Abrir mi turno'}</h2>
      {open && <p>Fondo inicial {money(open.fondo)} · Abierto {dateTime(open.abre_en)}</p>}
      {open && preview?.id === open.id && <>
        <p><strong>Efectivo esperado en caja {money(preview.efectivo_esperado)}</strong></p>
        <ul className="admin-cash-methods">
          {paymentMethods.map(([id, label, Icon]) => <li key={id}><Icon aria-hidden="true" /><span>{label}</span>
            <strong>{money(preview.metodos[id])}</strong></li>)}
        </ul>
      </>}
      <form className="editor" key={open?.id || 'nuevo'} onSubmit={submit}>
        <label>{open ? 'Efectivo contado (Bs)' : 'Fondo inicial (Bs)'}<input name="monto" type="number" min="0" max="9999999999.99" step=".01" required /></label>
        {open && <label>Motivo si hay diferencia<input name="motivo" maxLength="500" /></label>}
        <button className="primary-button" disabled={busy}>{open ? 'Cerrar turno' : 'Abrir turno'}</button>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
    {open && <section className="panel">
      <h2>Movimientos de mi turno</h2>
      <p>Cajero: {staff.find(({ user_id }) => user_id === userId)?.nombre || 'Mi usuario'}. Últimos 50 movimientos.</p>
      {movements.length ? <div className="table-wrap"><table><thead><tr>
        <th>Fecha</th><th>Pedido</th><th>Método</th><th>Estado</th><th>Importe</th>
      </tr></thead><tbody>{movements.map((entry) => <tr key={entry.id}>
        <td>{dateTime(entry.fecha)}</td><td>{entry.codigo || 'Venta de caja'}</td>
        <td>{paymentMethods.find(([id]) => id === entry.metodo_pago)?.[1] || entry.metodo_pago}</td>
        <td>{entry.estado === 'anulada' ? 'Anulada' : entry.estado === 'completada' ? 'Cobrada' : entry.estado}</td><td>{money(entry.total)}</td>
      </tr>)}</tbody></table></div> : <p>El turno aún no tiene movimientos.</p>}
    </section>}
    <section className="panel">
      <h2>Historial de caja</h2>
      <div className="table-wrap"><table><thead><tr>
        <th>Persona</th><th>Apertura</th><th>Cierre</th><th>Efectivo</th><th>QR</th><th>Tarjeta</th><th>Transferencia</th><th>Efectivo esperado</th><th>Contado</th><th>Diferencia</th><th>Motivo</th>
      </tr></thead><tbody>{shifts.map((row) => <tr key={row.id}>
        <td>{row.vendedor_id === userId ? 'Mi turno' : staff.find((item) => item.user_id === row.vendedor_id)?.nombre || 'Equipo'}</td>
        <td>{dateTime(row.abre_en)}</td><td>{row.cierra_en ? dateTime(row.cierra_en) : 'Abierto'}</td>
        {['efectivo','qr','tarjeta','transferencia'].map((method) => <td key={method}>{row.cierra_en ? money(row.totales?.[method] ?? 0) : '—'}</td>)}
        <td>{row.cierra_en ? money(row.efectivo_esperado) : '—'}</td>
        <td>{row.cierra_en ? money(row.efectivo_contado) : '—'}</td>
        <td>{row.cierra_en ? money(row.diferencia) : '—'}</td><td>{row.motivo || '—'}</td>
      </tr>)}</tbody></table></div>
      {!shifts.length && <p>Aún no hay turnos registrados.</p>}
    </section>
  </div>;
}
