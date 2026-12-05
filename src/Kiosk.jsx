import { assetPath } from './lib/sitePaths.js';
import { KioskVoice } from './KioskVoice';
import { KioskAttract } from './KioskAttract';
import { KioskWelcome } from './KioskWelcome';
import { catalogPhoto } from './lib/catalogPhotos';
import { Armchair, Banknote, QrCode, Pencil, ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Check, Coffee, IceCreamCone, Sandwich, CakeSlice, CupSoda, ShoppingBag, Plus, ArrowRight, Utensils } from 'lucide-react';
import { ProductDetails } from './ProductDetails';
import { adjustCart, cartLimit, cartTotal, money, normalizeCart } from './lib/format';
import { configuredProduct, initialProductExtras, productOptionGroups } from './lib/productOptions';
import { voiceExtraSuggestions } from './lib/kioskVoiceOrder';
import { loadAvailability } from './lib/sales';
import { supabase, unwrap } from './lib/supabase';
import './kiosk.css';

const icons = { 'Bebidas frías': CupSoda, Cafés: Coffee, Emparedados: Sandwich, Batidos: CupSoda, Postres: CakeSlice, Helados: IceCreamCone };

async function loadMenu() {
  if (!supabase) throw new Error('La conexión del kiosco todavía no está configurada.');
  const [products, categories, availability] = await Promise.all([
    unwrap(supabase.from('productos').select('*').eq('activo', true).order('nombre')),
    unwrap(supabase.from('categorias').select('id,nombre').eq('activo', true)),
    loadAvailability(),
  ]);
  const names = new Map(categories.map((category) => [category.id, category.nombre]));
  return products.map((product) => ({ ...product, imagen_url: assetPath(catalogPhoto(product)), categoria: names.get(product.categoria_id) || 'Cafetería',
    exhaustedOptions: availability.get(product.id) }));
}

export function Kiosk() {
  const [products, setProducts] = useState([]);
  const [stage, setStage] = useState('videos');
  const [category, setCategory] = useState('Todo');
  const [mode, setMode] = useState('recoger');
  const [table, setTable] = useState('');
  const [cart, setCart] = useState([]);
  const [detail, setDetail] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('qr');
  const [paymentStatus, setPaymentStatus] = useState('pendiente');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [idle, setIdle] = useState(false);
  const [voiceTarget, setVoiceTarget] = useState(null);
  const registerActivity = useRef(null);
  const request = useRef(null);
  const busy = useRef(false);
  const menuHeading = useRef(null);
  const checkoutHeading = useRef(null);

  useEffect(() => {
    if (stage === 'menu' && !loading) menuHeading.current?.focus();
    if (stage === 'confirmar') checkoutHeading.current?.focus();
  }, [stage, loading]);

  const refresh = async () => {
    setLoading(true);
    setError('');
    try { setProducts(await loadMenu()); }
    catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);

  const reset = (nextStage = 'videos') => {
    setStage(nextStage); setCart([]); setDetail(null); setReceipt(null); setVoiceTarget(null);
    setCategory('Todo'); setTable(''); setPaymentMethod('qr'); setPaymentStatus('pendiente'); setError(''); setIdle(false); request.current = null;
  };
  useEffect(() => {
    if (stage === 'videos' || sending) return;
    let timer;
    let expiry;
    const touch = () => {
      clearTimeout(timer); clearTimeout(expiry); setIdle(false);
      if (stage === 'listo') timer = setTimeout(reset, paymentStatus === 'pendiente' ? 120000 : 25000);
      else if (stage === 'inicio') timer = setTimeout(reset, 30000);
      else timer = setTimeout(() => { setIdle(true); expiry = setTimeout(reset, 15000); }, 90000);
    };
    registerActivity.current = touch;
    touch();
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => { registerActivity.current = null; clearTimeout(timer); clearTimeout(expiry); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, [stage, sending, paymentStatus]);
  useEffect(() => {
    if (stage !== 'listo' || paymentStatus !== 'pendiente') return;
    const token = request.current;
    let active = true;
    let timer;
    const check = async () => {
      try {
        const { data, error } = await supabase.rpc('consultar_cobro_kiosco', { p_solicitud: token }).maybeSingle();
        if (!active) return;
        if (!error && (data?.cancelado || data?.pagado)) {
          setPaymentStatus(data.cancelado ? 'cancelado' : 'pagado');
          return;
        }
      } catch {
        // Reintentar tras una desconexión temporal.
      }
      if (active) timer = setTimeout(check, 4000);
    };
    check();
    return () => { active = false; clearTimeout(timer); };
  }, [stage, paymentStatus]);

  const openMenu = (delivery) => {
    setMode(delivery); setStage('menu'); refresh();
  };
  const units = (id) => cart.reduce((total, row) => total + (row.id === id ? row.cantidad : 0), 0);
  const change = (item, amount) => {
    if ((item.lineId || item.id) === voiceTarget?.lineId) setVoiceTarget(null);
    request.current = null;
    setCart((current) => adjustCart(current, item, amount));
  };
  const choose = (product) => {
    if (product.extras_web?.length) setDetail({ product });
    else change(product, 1);
  };
  const saveOptions = (product) => {
    request.current = null;
    const row = detail.editing;
    setCart((current) => row
      ? adjustCart(adjustCart(current, row, -row.cantidad), product, row.cantidad)
      : adjustCart(current, product, 1));
    if (row && (row.lineId || row.id) === voiceTarget?.lineId) setVoiceTarget(null);
    setDetail(null);
  };

  const lastVoiceItem = cart.find((item) => item.lineId === voiceTarget?.lineId && item.lineId);
  const lastVoiceProduct = products.find(({ id }) => id === lastVoiceItem?.id);
  const addVoiceOrder = ({ product, extras, quantity, updating }) => {
    registerActivity.current?.();
    const target = updating ? lastVoiceItem : null;
    if (updating && (!target || target.id !== product.id)) {
      return { warning: 'Ese producto ya no está en tu pedido. Dime qué quieres agregar.' };
    }
    const unitsToAdd = updating ? voiceTarget.quantity : quantity;
    const available = updating ? target.cantidad : cartLimit(product) - units(product.id);
    if (unitsToAdd > available) return {
      warning: available > 0
        ? 'Quedan ' + available + ' unidades de ' + product.nombre + '.'
        : 'Ese producto está agotado.',
    };
    if (extras.some((extra) => product.exhaustedOptions?.includes(extra.id))) {
      return { warning: 'Esa opción está agotada. Puedes elegir otra.' };
    }

    const previousExtras = (target?.extras || []).filter((current) => !extras.some((extra) =>
      extra.id === current.id || (extra.grupo && extra.grupo === current.grupo)));
    const requested = [...previousExtras, ...extras];
    const selected = initialProductExtras(product, requested);
    const missing = Array.from(productOptionGroups(product)).some(([group, choices]) => {
      const option = selected.find(({ grupo }) => grupo === group);
      return !option || (!requested.includes(option) && !option.predeterminado && Number(option.precio) > 0
        && choices.some((choice) => choice.predeterminado));
    });
    if (missing) return { warning: 'La preparación habitual está agotada. Mira las opciones en la carta.' };

    const item = configuredProduct(product, selected);
    request.current = null;
    setCart((current) => adjustCart(target ? adjustCart(current, target, -unitsToAdd) : current, item, unitsToAdd));
    setVoiceTarget({ lineId: item.lineId, quantity: unitsToAdd });
    return { suggestions: voiceExtraSuggestions(product, selected), units: unitsToAdd, total: item.precio * unitsToAdd };
  };
  const openCheckout = () => {
    if (!cart.length) return false;
    setError('');
    setStage('confirmar');
    return true;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy.current || !cart.length) return;
    busy.current = true;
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
      const result = await unwrap(supabase.rpc('crear_pedido_kiosco', {
        p_tipo_entrega: mode, p_mesa: mode === 'mesa' && table ? Number(table) : null,
        p_items: normalizeCart(cart), p_solicitud: request.current,
      }), null);
      if (!result?.code) throw new Error('No recibimos el número de pedido. Intenta otra vez.');
      setReceipt(result); setCart([]); setStage('listo');
    } catch (failure) { setError(failure.message); }
    finally { busy.current = false; setSending(false); }
  };

  const tabs = ['Todo', ...new Set(products.map((product) => product.categoria))];
  const menuSections = Map.groupBy(
    products.filter((product) => category === 'Todo' || product.categoria === category),
    ({ categoria }) => categoria,
  );
  const featuredCoffee = products.find(({ nombre }) => nombre === 'Capuchino');
  const featuredDessert = products.find(({ nombre }) => nombre === 'Brownie');
  const showPairing = !loading && !error && category === 'Todo' && featuredCoffee && featuredDessert;
  const count = cart.reduce((total, item) => total + item.cantidad, 0);
  if (stage === 'videos') return <main className="kiosk"><KioskAttract onWake={() => setStage('inicio')} /></main>;
  return <main className="kiosk">
    <header className="kiosk-header">
      <span className="kiosk-brand-icon" aria-hidden="true"><Coffee /></span><strong>ATIPAX <span>CAFETERÍA</span></strong>
      {(stage === 'menu' || stage === 'confirmar') && <button type="button" disabled={sending} onClick={() => {
        if (!cart.length || window.confirm('¿Vaciar el pedido y volver al inicio?')) reset('inicio');
      }}>Volver al inicio</button>}
    </header>
    {stage === 'inicio' && <KioskWelcome onStart={openMenu} />}
    {stage === 'menu' && <section className="kiosk-menu">
      <header className="kiosk-menu-heading">
        <h1 ref={menuHeading} tabIndex={-1}>La carta<em>.</em></h1>
        <span className="kiosk-menu-mode">{mode === 'mesa' ? <Utensils aria-hidden="true" /> : <ShoppingBag aria-hidden="true" />}
          {mode === 'mesa' ? 'Comer aquí' : 'Para llevar'}</span>
      </header>
      {!loading && !error && <KioskVoice products={products} recentProduct={lastVoiceProduct}
        onOrder={addVoiceOrder} onCheckout={openCheckout} onActivity={() => registerActivity.current?.()} paused={Boolean(detail)} />}
      <nav className="kiosk-tabs" aria-label="Categorías">
        {tabs.map((name) => { const Icon = icons[name] || Coffee; return <button key={name} aria-pressed={category === name} onClick={() => setCategory(name)}><Icon />{name}</button>; })}
      </nav>
      {showPairing && <aside className="kiosk-offer" aria-label="Sugerencia de la carta">
        <div className="kiosk-offer-photos" aria-hidden="true">
          <img src={featuredCoffee.imagen_url} alt="" />
          <img src={featuredDessert.imagen_url} alt="" />
        </div>
        <div className="kiosk-offer-copy"><h2>Café y algo dulce</h2><p>Capuchino con brownie</p></div>
        <button type="button" onClick={() => choose(featuredCoffee)}
          disabled={units(featuredCoffee.id) >= cartLimit(featuredCoffee)}>
          Elegir capuchino <ArrowRight aria-hidden="true" />
        </button>
      </aside>}
      {loading && <p role="status">Cargando carta…</p>}
      {!loading && error && <div role="alert"><p>{error}</p><button onClick={refresh}>Reintentar</button></div>}
      {!loading && !error && <div className="kiosk-catalog">
        {Array.from(menuSections, ([name, items]) => <section className="kiosk-catalog-section" key={name} aria-label={name}>
          <h2>{name}</h2>
          <ul className="kiosk-grid">{items.map((product) => {
            const Icon = icons[product.categoria] || Coffee;
            const full = units(product.id) >= cartLimit(product);
            return <li key={product.id}><button className="kiosk-product" disabled={full} onClick={() => choose(product)}>
              <span className="kiosk-product-image">{product.imagen_url
                ? <img src={product.imagen_url} alt="" loading="lazy" decoding="async" />
                : <Icon aria-hidden="true" />}</span>
              <span className="kiosk-product-info"><b>{product.nombre}</b>
                <span className="kiosk-product-price">{full ? 'Agotado' : money(product.precio)}</span>
              </span>
              {!full && <span className="kiosk-product-add" aria-hidden="true"><Plus /></span>}
            </button></li>;
          })}</ul>
        </section>)}
      </div>}
      <footer className="kiosk-dock"><button disabled={!count} onClick={openCheckout}>
        <ShoppingBag /> Ver pedido · {count}<strong>{money(cartTotal(cart))}</strong>
      </button></footer>
    </section>}
    {stage === 'confirmar' && <section className="kiosk-checkout kiosk-review">
      <button className="kiosk-back" type="button" disabled={sending} onClick={() => { setError(''); setStage('menu'); }}>
        <ChevronLeft aria-hidden="true" /> Volver a la carta
      </button>
      <header className="kiosk-review-heading">
        <span className="kiosk-service">{mode === 'mesa' ? <Armchair /> : <ShoppingBag />}{mode === 'mesa' ? 'Comer aquí' : 'Para llevar'}</span>
        <h1 ref={checkoutHeading} tabIndex={-1}>Tu pedido</h1>
      </header>
      <div className="kiosk-review-layout">
        <div className="kiosk-review-items">
          <h2>En tu pedido <small>{count} {count === 1 ? 'producto' : 'productos'}</small></h2>
          {!count && <p>Tu pedido está vacío.</p>}
          <ul>{cart.map((item) => {
            const extras = (item.extras || []).filter((extra) => extra.unidades !== 0 && !/^sin /i.test(extra.nombre));
            return <li key={item.lineId || item.id}>
              <div className="kiosk-item-photo">{item.imagen_url ? <img src={item.imagen_url} alt="" /> : <Coffee aria-hidden="true" />}</div>
              <div className="kiosk-item-copy"><b>{item.nombre}</b>
                {extras.length > 0 && <div className="kiosk-item-extras">{extras.map((extra) =>
                  <span key={extra.id}>{extra.nombre.replace(/^.*? · /, '')}</span>)}</div>}
                {item.extras_web?.length > 0 && <button className="kiosk-edit" type="button" disabled={sending} onClick={() =>
                  setDetail({ product: products.find((product) => product.id === item.id) || item, editing: item })}>
                  <Pencil aria-hidden="true" /> Editar opciones
                </button>}
              </div>
              <div className="kiosk-item-cost">
                <strong>{money(item.precio * item.cantidad)}</strong>
                <div className="kiosk-quantity">
                  <button type="button" disabled={sending} aria-label={'Quitar uno de ' + item.nombre} onClick={() => change(item, -1)}>−</button>
                  <b>{item.cantidad}</b>
                  <button type="button" disabled={sending || units(item.id) >= cartLimit(item)} aria-label={'Agregar uno de ' + item.nombre} onClick={() => change(item, 1)}>+</button>
                </div>
              </div>
            </li>;
          })}</ul>
        </div>
        <form className="kiosk-review-summary" onSubmit={submit}>
          {mode === 'mesa' && <div className="kiosk-table-card">
            <span className="kiosk-choice-icon"><Armchair aria-hidden="true" /></span>
            <div><label htmlFor="kiosk-table">Número de mesa <small>Opcional</small></label>
              <input id="kiosk-table" type="number" min="1" max="999" inputMode="numeric" placeholder="Ej. 4" value={table} disabled={sending}
                onChange={(event) => { request.current = null; setTable(event.target.value); }} />
            </div>
          </div>}
          <fieldset className="kiosk-payment-options" disabled={sending}>
            <legend>Pago en caja</legend>
            {[
              { id: 'qr', title: 'QR bancario', description: 'Escanea el QR del negocio', Icon: QrCode },
              { id: 'efectivo', title: 'Efectivo', description: 'Paga al presentar tu código', Icon: Banknote },
            ].map(({ id, title, description, Icon }) => <label className="kiosk-payment-option" key={id}>
              <input type="radio" name="payment" checked={paymentMethod === id} onChange={() => setPaymentMethod(id)} />
              <span className="kiosk-choice-icon"><Icon aria-hidden="true" /></span>
              <span><b>{title}</b><small>{description}</small></span>
              <span className="kiosk-payment-check" aria-hidden="true"><Check /></span>
            </label>)}
          </fieldset>
          <div className="kiosk-review-total"><span>Total a pagar</span><strong>{money(cartTotal(cart))}</strong></div>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="kiosk-primary" disabled={sending || !count}>{sending ? 'Enviando…' : 'Confirmar pedido'}</button>
        </form>
      </div>
    </section>}
    {stage === 'listo' && <section className="kiosk-receipt"><Check /><h1>Pedido recibido</h1>
      <p>Tu número</p><strong>{receipt.code}</strong>
      <div aria-live="polite">
        {paymentStatus === 'pendiente' && <><b>Pendiente de pago</b><p>Presenta este código en caja y paga {money(receipt.total)} {paymentMethod === 'qr' ? 'con el QR del negocio' : 'en efectivo'}.</p></>}
        {paymentStatus === 'pagado' && <><b>Pago registrado</b><p>Ya puedes esperar tu pedido. Conserva tu número.</p></>}
        {paymentStatus === 'cancelado' && <p>Pedido cancelado. Consulta en caja si necesitas ayuda.</p>}
      </div>
      <button className="kiosk-primary" onClick={() => reset()}>Terminar</button></section>}
    {detail && <ProductDetails product={detail.product} editing={detail.editing}
      remaining={cartLimit(detail.product) - units(detail.product.id) + (detail.editing?.cantidad || 0)}
      close={() => setDetail(null)} add={saveOptions} />}
    {idle && <aside className="kiosk-idle" role="status">El kiosco volverá al inicio en 15 segundos.<button onClick={() => registerActivity.current?.()}>Continuar pedido</button></aside>}
  </main>;
}
