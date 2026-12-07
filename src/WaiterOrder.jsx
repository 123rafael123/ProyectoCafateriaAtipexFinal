import { useEffect, useRef, useState } from 'react';
import { ProductDetails } from './ProductDetails';
import { catalogPhoto } from './lib/catalogPhotos';
import { adjustCart, cartLimit, cartTotal, money, normalizeCart } from './lib/format';
import { loadAvailability } from './lib/sales';
import { supabase, unwrap } from './lib/supabase';

export function WaiterOrder({ onClose, onCreated, initialTable }) {
  const [menu, setMenu] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [mesa, setMesa] = useState(initialTable == null ? '' : String(initialTable));
  const [notes, setNotes] = useState('');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState([]);
  const [detail, setDetail] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  const submitLock = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadError('');
    Promise.all([
      unwrap(supabase.from('mesas_web').select('numero,capacidad').eq('activa', true).order('numero')),
      unwrap(supabase.from('productos').select('*').eq('activo', true).order('nombre')),
      loadAvailability(),
    ]).then(([tables, products, availability]) => {
      if (active) setMenu({ tables, products: products.map((product) => ({
        ...product, imagen_url: catalogPhoto(product), exhaustedOptions: availability.get(product.id),
      })) });
    }).catch(({ message }) => { if (active) setLoadError(message); });
    return () => { active = false; };
  }, [attempt]);

  const units = (product) => cart.reduce((count, item) => count + (item.id === product.id ? item.cantidad : 0), 0);
  function change(product, amount) {
    request.current = null;
    setCart((current) => adjustCart(current, product, amount));
  }

  async function submit(event) {
    event.preventDefault();
    if (submitLock.current || !mesa || !cart.length || detail) return;
    submitLock.current = true;
    setSending(true);
    setError('');
    try {
      if (!request.current) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
        request.current = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
      }
      const result = await unwrap(supabase.rpc('web_crear_pedido_mesero', {
        p_mesa: Number(mesa), p_notas: notes.trim(), p_items: normalizeCart(cart), p_solicitud: request.current,
      }), null);
      if (!result?.code) throw new Error('No recibimos el código del pedido. Reintenta el envío.');
      onCreated(result.code);
    } catch (failure) { setError(failure.message); }
    finally {
      submitLock.current = false;
      setSending(false);
    }
  }

  const visible = menu?.products.filter(({ nombre }) => nombre.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="panel waiter-order" aria-labelledby="waiter-order-title">
    <header><h2 id="waiter-order-title">{initialTable ? `Nueva ronda · Mesa ${initialTable}` : 'Nuevo pedido de mesa'}</h2>
      <button className="secondary-button" type="button" disabled={sending} onClick={onClose}>Volver</button>
    </header>
    {loadError && <><p role="alert">{loadError}</p><button className="secondary-button" type="button"
      onClick={() => setAttempt((current) => current + 1)}>Reintentar</button></>}
    {!menu && !loadError && <p role="status">Cargando mesas y carta…</p>}
    {menu && <form onSubmit={submit}>
      <fieldset disabled={sending}>
        <label>Mesa <select required value={mesa} onChange={(event) => {
          request.current = null;
          setMesa(event.target.value);
        }}>
          <option value="">Elige una mesa</option>
          {menu.tables.map(({ numero, capacidad }) => <option key={numero} value={numero}>Mesa {numero} · {capacidad} plazas</option>)}
        </select></label>
        {!menu.tables.length && <p>No hay mesas activas.</p>}
        <label>Buscar producto <input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="waiter-order__menu">{visible.map((product) => <button key={product.id} className="secondary-button"
          type="button" disabled={units(product) >= cartLimit(product)} onClick={() => {
            if (product.extras_web?.length) setDetail(product);
            else change(product, 1);
          }}>{product.nombre} · {money(product.precio)}</button>)}</div>
        {!visible.length && <p>No se encontraron productos.</p>}
        <h3>Pedido</h3>
        {!cart.length && <p>Toca un producto para agregarlo.</p>}
        <ul>{cart.map((item) => <li key={item.lineId || item.id}>
          <span>{item.cantidad} × {item.nombre}
            {!!item.extras?.length && <small>{item.extras.filter(({ unidades }) => unidades !== 0).map(({ nombre }) => nombre).join(', ')}</small>}
          </span>
          <button className="secondary-button" type="button" aria-label={'Quitar una unidad de ' + item.nombre}
            onClick={() => change(item, -1)}>−</button>
          <button className="secondary-button" type="button" aria-label={'Agregar una unidad de ' + item.nombre}
            disabled={units(item) >= cartLimit(item)} onClick={() => change(item, 1)}>+</button>
        </li>)}</ul>
        <label>Indicaciones <input maxLength={250} value={notes} onChange={(event) => {
          request.current = null;
          setNotes(event.target.value);
        }} /></label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="primary-button" disabled={!mesa || !cart.length || sending}>
          {sending ? 'Enviando…' : 'Enviar pedido · ' + money(cartTotal(cart))}
        </button>
      </fieldset>
    </form>}
    {detail && <ProductDetails product={detail} remaining={cartLimit(detail) - units(detail)}
      close={() => setDetail(null)} add={(item) => { change(item, 1); setDetail(null); }} />}
  </section>;
}
