import { assetPath, publicDemo, sitePath } from './lib/sitePaths.js';
import { discountedCartTotal, fetchPromotions } from './lib/promotions';
import { KioskVoice, preferredSpanishVoice } from './KioskVoice';
import { KioskAttract } from './KioskAttract';
import { KioskWelcome } from './KioskWelcome';
import { catalogPhoto } from './lib/catalogPhotos';
import { Armchair, Banknote, Pencil, ChevronLeft, ChevronDown, TicketPercent } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Coffee, IceCreamCone, Sandwich, CakeSlice, CupSoda, ShoppingBag, Plus, ArrowRight, Utensils } from 'lucide-react';
import { ProductDetails } from './ProductDetails';
import { adjustCart, cartLimit, cartTotal, money, normalizeCart, orderRateLimitMessage } from './lib/format';
import { configuredProduct, initialProductExtras, productOptionGroups } from './lib/productOptions';
import { voiceExtraSuggestions } from './lib/kioskVoiceOrder';
import { loadAvailability } from './lib/sales';
import { supabase, unwrap } from './lib/supabase';
import './kiosk.css';

const icons = { 'Bebidas frías': CupSoda, Cafés: Coffee, Emparedados: Sandwich, Batidos: CupSoda, Postres: CakeSlice, Helados: IceCreamCone };
const salonTime = new Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/La_Paz' });

function KioskTablePicker({ tables, selected, choose, sending }) {
  return <fieldset className="kiosk-table-card kiosk-table-picker" disabled={sending}>
    <legend><Armchair aria-hidden="true" /> Número de mesa</legend>
    <p>Elige una mesa libre. Horarios de Bolivia.</p>
    <div className="kiosk-table-options">
      {tables.map(({ numero, capacidad, estado, hasta, proxima_reserva }) => {
        const label = estado === 'ocupada' ? 'Ocupada'
          : estado === 'reservada' ? 'Reservada hasta ' + salonTime.format(new Date(hasta)) : 'Libre';
        return <button key={numero} type="button" disabled={estado !== 'libre'} aria-pressed={selected === numero}
          onClick={() => choose(numero)}>
          <b>Mesa {numero}</b><small>{capacidad} {capacidad === 1 ? 'persona' : 'personas'}</small>
          <small>{label}</small>
          {estado === 'libre' && proxima_reserva && <small>Reserva a las {salonTime.format(new Date(proxima_reserva))}</small>}
        </button>;
      })}
    </div>
  </fieldset>;
}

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

const storedMenuKey = 'atipax-kiosk-catalog-v1';

function readStoredMenu() {
  try {
    const menu = JSON.parse(localStorage.getItem(storedMenuKey));
    return Array.isArray(menu) ? menu : [];
  } catch { return []; }
}

const storedOrderKey = 'atipax-kiosk-order-v1';

function readStoredOrder() {
  try {
    const draft = JSON.parse(localStorage.getItem(storedOrderKey));
    if (!draft || !Array.isArray(draft.cart) || Date.now() >= draft.expiresAt) return null;
    if (draft.receipt?.code && draft.request) return draft;
    if (draft.cart.length && ['menu', 'confirmar'].includes(draft.stage)) return draft;
  } catch { /* Storage can be blocked or contain invalid data. */ }
  return null;
}

function storeOrder(draft) {
  try {
    if (!draft.cart.length && !draft.receipt) {
      localStorage.removeItem(storedOrderKey);
      return;
    }
    const expiresAt = Date.now() + (draft.receipt ? 120_000 : 30 * 60_000);
    localStorage.setItem(storedOrderKey, JSON.stringify({ ...draft, expiresAt }));
  } catch { /* Keep the current session working if storage is unavailable. */ }
}

async function prepareOfflineKiosk(products) {
  if (!import.meta.env.PROD || publicDemo || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(sitePath('/kiosk-worker.js'));
    const { active } = await navigator.serviceWorker.ready;
    const urls = products.filter(({ imagen_url }) => imagen_url)
      .map(({ imagen_url }) => new URL(imagen_url, location.href).href);
    active?.postMessage({ type: 'cache-kiosk-photos', urls });
  } catch {
    // The kiosk still works online when the browser blocks offline storage.
  }
}

export function Kiosk() {
  const [savedOrder] = useState(readStoredOrder);
  const [products, setProducts] = useState(readStoredMenu);
  const [promotions, setPromotions] = useState([]);
  const [coupon, setCoupon] = useState(savedOrder?.coupon ?? null);
  const [couponCode, setCouponCode] = useState(savedOrder?.coupon?.code ?? '');
  const [couponError, setCouponError] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const speakingReceipt = useRef(false);
  const couponVersion = useRef(0);
  const [stage, setStage] = useState(savedOrder?.stage ?? 'videos');
  const [category, setCategory] = useState('Todo');
  const [mode, setMode] = useState(savedOrder?.mode ?? 'recoger');
  const [table, setTable] = useState(savedOrder?.table ?? null);
  const [tableStatus, setTableStatus] = useState(null);
  const [tableRefresh, setTableRefresh] = useState(0);
  const [cart, setCart] = useState(savedOrder?.cart ?? []);
  const [detail, setDetail] = useState(null);
  const [receipt, setReceipt] = useState(savedOrder?.receipt ?? null);
  const [paymentStatus, setPaymentStatus] = useState('pendiente');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [sending, setSending] = useState(false);
  const [idle, setIdle] = useState(false);
  const [voiceTarget, setVoiceTarget] = useState(null);
  const [voiceSession, setVoiceSession] = useState(0);
  const registerActivity = useRef(null);
  const request = useRef(savedOrder?.request ?? null);
  const busy = useRef(false);
  const menuRequest = useRef(0);
  const menuHeading = useRef(null);
  const checkoutHeading = useRef(null);
  const kioskRoot = useRef(null);
  const checkoutDock = useRef(null);
  const receiptHeading = useRef(null);
  const helpId = useRef(null);
  const helpPending = useRef(null);
  const lastHelpSent = useRef(0);
  const [helpStatus, setHelpStatus] = useState('');

  function requestHelp() {
    if (helpPending.current) return helpPending.current;
    if (Date.now() - lastHelpSent.current < 30_000) {
      return Promise.resolve('Ya avise al personal. Espera unos segundos.');
    }
    if (offline || !supabase) {
      const message = 'Sin conexion. No pude avisar al personal. Intenta de nuevo cuando vuelva la conexion.';
      setHelpStatus(message);
      return Promise.resolve(message);
    }
    helpId.current ??= crypto.randomUUID();
    const id = helpId.current;
    setHelpStatus('Avisando al personal…');
    const pending = (async () => {
      let message;
      try {
        const sent = await unwrap(supabase.rpc('web_pedir_ayuda_kiosco', { p_solicitud: id }), false);
        if (sent && helpId.current === id) lastHelpSent.current = Date.now();
        message = sent ? 'Solicitud enviada. El personal puede ver tu aviso.'
          : 'Hay un aviso reciente en el kiosco. Espera unos segundos y vuelve a intentar.';
      } catch {
        message = 'No pude avisar al personal. Puedes volver a intentar.';
      }
      if (helpId.current === id) {
        setHelpStatus(message);
        if (Date.now() - lastHelpSent.current < 30_000) helpId.current = null;
      }
      if (helpPending.current === pending) helpPending.current = null;
      return message;
    })();
    helpPending.current = pending;
    return pending;
  }

  useLayoutEffect(() => {
    storeOrder({ stage, cart, mode, table, coupon, receipt, request: request.current });
  }, [stage, cart, mode, table, coupon, receipt]);

  useEffect(() => {
    if (stage === 'menu' && !loading) menuHeading.current?.focus();
    if (stage === 'confirmar') checkoutHeading.current?.focus();
    if (stage === 'listo') receiptHeading.current?.focus();
  }, [stage, loading]);
  useLayoutEffect(() => {
    const root = kioskRoot.current;
    const dock = checkoutDock.current;
    if (!root || !dock) return;
    const reserveSpace = () => root.style.setProperty('--kiosk-pay-dock-height', dock.offsetHeight + 'px');
    reserveSpace();
    const observer = new ResizeObserver(reserveSpace);
    observer.observe(dock);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--kiosk-pay-dock-height');
    };
  }, [stage]);

  const refresh = async () => {
    const revision = ++menuRequest.current;
    setLoading(true);
    try {
      const menu = await loadMenu();
      if (revision !== menuRequest.current) return;
      setProducts(menu);
      setCatalogError('');
      try { localStorage.setItem(storedMenuKey, JSON.stringify(menu)); } catch { /* Storage can be blocked. */ }
      void prepareOfflineKiosk(menu);
    } catch {
      if (revision === menuRequest.current) setCatalogError('No pudimos actualizar la carta.');
    } finally {
      if (revision === menuRequest.current) setLoading(false);
    }
  };
  useEffect(() => {
    const connected = () => {
      setLoading(true);
      setOffline(false);
    };
    const disconnected = () => {
      setTableStatus(null);
      setOffline(true);
    };
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    return () => {
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
    };
  }, []);
  useEffect(() => {
    if (offline) {
      setLoading(false);
      return;
    }
    refresh();
    fetchPromotions(supabase).then(setPromotions).catch(() => {});
  }, [offline]);

  const choosingTable = stage === 'confirmar' && mode === 'mesa';
  const checkingTables = mode === 'mesa' && (stage === 'menu' || stage === 'confirmar');
  useEffect(() => {
    if (!checkingTables || !supabase || offline) return;
    const controller = new AbortController();
    async function loadTables() {
      try {
        const rows = await unwrap(supabase.rpc('web_mesas_kiosco').abortSignal(controller.signal));
        if (!controller.signal.aborted) setTableStatus({ rows });
      } catch {
        if (!controller.signal.aborted) setTableStatus({ error: true });
      }
    }
    loadTables();
    const timer = setInterval(loadTables, 10000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [checkingTables, tableRefresh, offline]);

  const tables = tableStatus?.rows ?? [];
  const tableAvailable = tables.some(({ numero, estado }) => numero === table && estado === 'libre');

  const reset = (nextStage = 'videos') => {
    helpId.current = null;
    lastHelpSent.current = 0;
    helpPending.current = null;
    setHelpStatus('');
    speakingReceipt.current = false;
    setVoiceSession((value) => value + 1);
    couponVersion.current++;
    setCoupon(null); setCouponCode(''); setCouponError(''); setCheckingCoupon(false);
    setStage(nextStage); setCart([]); setDetail(null); setReceipt(null); setVoiceTarget(null);
    setCategory('Todo'); setTable(null); setTableStatus(null); setPaymentStatus('pendiente'); setError(''); setIdle(false); request.current = null;
    storeOrder({ cart: [] });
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

  function readReceipt() {
    if (!receipt || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const code = String(receipt.code).split('').join(' ');
    const state = paymentStatus === 'pagado' ? 'Pago registrado. Guarda tu número y espera tu pedido.'
      : paymentStatus === 'cancelado' ? 'Pedido cancelado. Consulta en caja.'
      : 'Pago pendiente. Presenta este código en caja y paga ' + Number(receipt.total).toFixed(2) + ' bolivianos en efectivo.';
    const utterance = new window.SpeechSynthesisUtterance('Tu código de pedido es ' + code + '. ' + state);
    const voice = preferredSpanishVoice(window.speechSynthesis.getVoices());
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'es';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  useEffect(() => {
    if (stage !== 'listo' || !speakingReceipt.current || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    readReceipt();
    return () => window.speechSynthesis.cancel();
  }, [stage, receipt, paymentStatus]);

  const openMenu = (delivery) => {
    setMode(delivery); setStage('menu');
    if (!offline) refresh();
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
  const addVoiceOrder = ({ product, extras, quantity, updating, replacing }) => {
    registerActivity.current?.();
    const target = updating || replacing ? lastVoiceItem : null;
    if ((updating || replacing) && (!target || (updating && target.id !== product.id))) {
      return { warning: 'Ese producto ya no está en tu pedido. Dime qué quieres agregar.' };
    }
    const unitsToAdd = updating ? voiceTarget.quantity : quantity;
    const unitsToRemove = target ? Math.min(target.cantidad, voiceTarget.quantity) : 0;
    const available = updating ? target.cantidad : cartLimit(product) - units(product.id)
      + (target?.id === product.id ? unitsToRemove : 0);
    if (unitsToAdd > available) return {
      warning: available > 0
        ? 'Quedan ' + available + ' unidades de ' + product.nombre + '.'
        : 'Ese producto está agotado.',
    };
    if (extras.some((extra) => product.exhaustedOptions?.includes(extra.id))) {
      return { warning: 'Esa opción está agotada. Puedes elegir otra.' };
    }

    const previousExtras = (updating ? target.extras || [] : []).filter((current) => !extras.some((extra) =>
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
    setCart((current) => adjustCart(target ? adjustCart(current, target, -unitsToRemove) : current, item, unitsToAdd));
    setVoiceTarget({ lineId: item.lineId, quantity: unitsToAdd });
    return { suggestions: voiceExtraSuggestions(product, selected, { withPrices: true }), units: unitsToAdd, total: item.precio * unitsToAdd, replaced: replacing ? target.nombre : null };
  };
  const openCheckout = () => {
    if (!cart.length) return false;
    setError('');
    setStage('confirmar');
    return true;
  };

  const chooseTable = (number) => {
    if (!checkingTables || offline || !tables.some(({ numero, estado }) => numero === number && estado === 'libre')) return false;
    if (number !== table) request.current = null;
    setTable(number); setError('');
    return true;
  };
  const removeVoice = () => {
    if (!lastVoiceItem || busy.current) return null;
    const amount = Math.min(lastVoiceItem.cantidad, voiceTarget.quantity);
    change(lastVoiceItem, -amount);
    return (amount > 1 ? amount + " de " : "") + lastVoiceItem.nombre;
  };
  const applyCoupon = async (value) => {
    const code = value.trim().toUpperCase();
    if (!code || busy.current || offline) return;
    const revision = ++couponVersion.current;
    setCouponCode(code); setCouponError(''); setCheckingCoupon(true);
    try {
      const rate = await unwrap(supabase.rpc('web_cupon_kiosco', { p_codigo: code }), null);
      if (revision !== couponVersion.current) return;
      if (rate == null) throw new Error('Este cupón no está vigente.');
      request.current = null;
      setCoupon({ code, rate: Number(rate) });
    } catch (failure) {
      if (revision === couponVersion.current) setCouponError(failure.message);
    } finally { if (revision === couponVersion.current) setCheckingCoupon(false); }
  };
  const subtotal = cartTotal(cart);
  const total = discountedCartTotal(cart, coupon?.rate);
  const checkoutProblem = offline ? 'No hay conexión. Tu pedido queda guardado. Reintenta al reconectar.'
    : catalogError || loading ? 'La carta todavía no está actualizada. Espera y vuelve a intentar.'
    : checkingCoupon ? 'Todavía estamos comprobando el cupón. Espera unos segundos.'
    : mode === 'mesa' && (!table || (!tableAvailable && !request.current))
      ? 'Elige una mesa libre antes de enviar. Puedes decir qué mesas hay libres.'
      : '';
  const submit = async (event, voice = false) => {
    event?.preventDefault();
    if (busy.current) return { sent: false, message: 'Tu pedido ya se está enviando.' };
    if (checkoutProblem || !cart.length) {
      return { sent: false, message: checkoutProblem || 'Tu pedido está vacío.' };
    }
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
      storeOrder({ stage: 'confirmar', cart, mode, table, coupon, request: request.current });
      const result = await unwrap(supabase.rpc(coupon ? 'web_crear_kiosco_con_cupon' : 'crear_pedido_kiosco', {
        p_tipo_entrega: mode, p_mesa: mode === 'mesa' ? table : null,
        p_items: normalizeCart(cart), p_solicitud: request.current,
        ...(coupon ? { p_codigo: coupon.code, p_descuento: coupon.rate } : {}),
      }), null);
      if (!result?.code) throw new Error('No recibimos el número de pedido. Intenta otra vez.');
      speakingReceipt.current = voice;
      storeOrder({ stage: 'listo', cart: [], mode, table, coupon, receipt: result, request: request.current });
      setReceipt(result); setCart([]); setStage('listo');
      return { sent: true };
    } catch (failure) {
      const connectionLost = !navigator.onLine || (!failure.code && /fetch|network|load failed/i.test(failure.message));
      const message = failure.code === 'PT429' ? orderRateLimitMessage
        : connectionLost ? 'No pudimos confirmar el pedido. Tu carrito sigue aqui. Reintenta al recuperar la conexion.'
        : failure.message || 'No pudimos enviar el pedido. Tu carrito sigue aquí.';
      setError(message);
      if (mode === 'mesa' && /mesa (ya está|no está)/i.test(failure.message)) {
        request.current = null;
        setTable(null);
        setTableStatus(null);
        setTableRefresh((value) => value + 1);
      }
      return { sent: false, message };
    }
    finally { busy.current = false; setSending(false); }
  };

  const tabs = ['Todo', ...new Set(products.map((product) => product.categoria))];
  const menuSections = Map.groupBy(
    products.filter((product) => category === 'Todo' || product.categoria === category),
    ({ categoria }) => categoria,
  );
  const featuredCoffee = products.find(({ nombre }) => nombre === 'Capuchino');
  const featuredDessert = products.find(({ nombre }) => nombre === 'Brownie');
  const showPairing = !loading && category === 'Todo' && featuredCoffee && featuredDessert;
  const count = cart.reduce((total, item) => total + item.cantidad, 0);
  const needsMode = stage === 'videos' || stage === 'inicio';
  return <main ref={kioskRoot} className={stage === 'videos' ? 'kiosk kiosk-with-attract' : 'kiosk'}>
    <header className="kiosk-header">
      {stage !== 'listo' && <div className="kiosk-voice-container">
      <KioskVoice key={voiceSession} products={products} remaining={(product) => cartLimit(product) - units(product.id)} recentProduct={lastVoiceProduct}
        onOrder={addVoiceOrder} onCheckout={openCheckout} onActivity={() => registerActivity.current?.()} paused={Boolean(detail) || sending}
        voiceActions={{
          needsMode, chooseMode: openMenu, requestHelp,
          listTables: () => {
            if (mode !== 'mesa') return 'Elegiste para llevar. Puedes usar una mesa en un pedido para comer aquí.';
            if (offline) return 'No hay conexión para consultar las mesas.';
            if (tableStatus?.error) { setTableRefresh((value) => value + 1); return 'No pude consultar las mesas. Intenta de nuevo en unos segundos.'; }
            if (!tableStatus) return 'Estoy consultando las mesas. Pregunta de nuevo en unos segundos.';
            const free = tables.filter(({ estado }) => estado === 'libre');
            return free.length ? 'Mesas libres. ' + free.map(({ numero, capacidad }) => 'Mesa ' + numero + ', para ' + capacidad + ' personas.').join(' ')
              + ' Di el número de la mesa que quieres.' : 'Por ahora no hay mesas libres.';
          },
          blockedReason: checkoutProblem,
          ready: !checkoutProblem,
          signature: JSON.stringify([mode, table, coupon, normalizeCart(cart)]),
          send: () => submit(null, true), chooseTable, remove: removeVoice,
          summary: () => cart.length ? ['Tu pedido.', ...cart.map((item) => {
            const extras = (item.extras || []).filter(({ unidades, nombre }) => unidades !== 0 && !/^sin /i.test(nombre))
              .map(({ variante, nombre, unidades }) => (variante || nombre) + (unidades > 1 ? ', ' + unidades + ' porciones' : ''));
            return item.cantidad + ' de ' + item.nombre + (extras.length ? ' con ' + extras.join(', ') : '') + '.';
          }), 'Total, ' + total.toFixed(2) + ' bolivianos. Pago en caja en efectivo.'
            + (mode === 'mesa' && table ? ' Mesa ' + table + '.' : mode === 'recoger' ? ' Para llevar.' : '')] : [],
        }} />
      </div>}
      <div className="kiosk-help">
        <button type="button" className="secondary-button" onClick={requestHelp}>Necesito ayuda</button>
        <p role="status">{helpStatus}</p>
      </div>
      {stage !== 'videos' && <div className="kiosk-brand">
        <span className="kiosk-brand-icon" aria-hidden="true"><Coffee /></span><strong>ATIPAX <span>CAFETERÍA</span></strong>
      </div>}
      {(stage === 'menu' || stage === 'confirmar') && <button className="kiosk-home" type="button" disabled={sending} onClick={() => {
        if (!cart.length || window.confirm('¿Vaciar el pedido y volver al inicio?')) reset('inicio');
      }}>Volver al inicio</button>}
    </header>
    {stage === 'videos' && <KioskAttract onWake={() => setStage('inicio')} />}
    {offline && stage !== 'confirmar' && stage !== 'videos' && <p className="kiosk-connection-note" role="status">
      Sin internet. {products.length ? 'Puedes preparar tu pedido y enviarlo cuando vuelva la conexion.' : 'La carta necesita conexion para cargar.'}
    </p>}
    {stage === 'inicio' && <KioskWelcome onStart={openMenu} />}
    {stage === 'menu' && <section className="kiosk-menu">
      <header className="kiosk-menu-heading">
        <h1 ref={menuHeading} tabIndex={-1}>La carta<em>.</em></h1>
        <span className="kiosk-menu-mode">{mode === 'mesa' ? <Utensils aria-hidden="true" /> : <ShoppingBag aria-hidden="true" />}
          {mode === 'mesa' ? 'Comer aquí' : 'Para llevar'}</span>
      </header>
      <nav className="kiosk-tabs" aria-label="Categorías">
        {tabs.map((name) => { const Icon = icons[name] || Coffee; return <button key={name} aria-pressed={category === name} onClick={() => setCategory(name)}><Icon />{name}</button>; })}
      </nav>
      {category === 'Todo' && promotions.length > 0 && <section className="kiosk-promotions" aria-label="Promociones vigentes">
        {promotions.map((promo) => <article key={promo.id}><b>{promo.titulo}</b><p>{promo.descripcion}</p>
          {promo.codigo && Number(promo.descuento) > 0 && <button type="button" disabled={checkingCoupon || offline}
            onClick={() => applyCoupon(promo.codigo)}>{coupon?.code === promo.codigo.toUpperCase() ? 'Aplicado' : 'Aplicar ' + promo.codigo + ' · ' + promo.descuento + '%'} </button>}
        </article>)}{couponError && <p role="alert">{couponError}</p>}
      </section>}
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
      {loading && !offline && !products.length && <p role="status">Cargando carta…</p>}
      {catalogError && !offline && <div role="alert"><p>{catalogError} {products.length > 0 && 'Estas viendo la carta guardada.'}</p>
        <button disabled={loading} onClick={refresh}>Reintentar</button></div>}
      {products.length > 0 && <div className="kiosk-catalog">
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
        <ShoppingBag /> Ver pedido · {count}<strong>{money(total)}</strong>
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
        <form id="kiosk-order-form" className="kiosk-review-summary" onSubmit={submit}>
          {choosingTable && !offline && <>
            {!tableStatus && <p role="status">Consultando mesas…</p>}
            {tableStatus?.error && <button className="secondary-button" type="button" onClick={() => {
              setTableStatus(null); setTableRefresh((value) => value + 1);
            }}>Reintentar consulta de mesas</button>}
            {tableStatus?.rows && <KioskTablePicker tables={tables} selected={table} sending={sending}
              choose={chooseTable} />}
            {tableStatus?.rows && !table && !tables.some(({ estado }) => estado === 'libre') &&
              <p role="status">No hay mesas libres en este momento. Consulta al equipo o pide para llevar.</p>}
            {table && tableStatus?.rows && !tableAvailable && !request.current &&
              <p role="status">Tu mesa ya no está disponible. Elige otra mesa.</p>}
          </>}
          <details className="kiosk-pay-coupon">
            <summary><TicketPercent aria-hidden="true" /> {coupon ? 'Cupon aplicado' : 'Tengo un cupon'} <ChevronDown aria-hidden="true" /></summary>
            <div className="kiosk-coupon">
              <label>Cupon <input value={couponCode} maxLength={32} disabled={sending || checkingCoupon}
                onChange={(event) => { setCouponCode(event.target.value); setCouponError(''); }} /></label>
              <button type="button" disabled={sending || offline || checkingCoupon || !couponCode.trim()} onClick={() => applyCoupon(couponCode)}>Aplicar</button>
              {coupon && <p>{coupon.code} <button type="button" disabled={sending || checkingCoupon}
                onClick={() => { request.current = null; setCoupon(null); setCouponCode(''); setCouponError(''); }}>Quitar cupon</button></p>}
              {couponError && <p role="alert">{couponError}</p>}
            </div>
          </details>
        </form>
      </div>
      <footer ref={checkoutDock} className="kiosk-pay-dock">
        <div className="kiosk-pay-content">
          {(offline || catalogError || error) && <div className="kiosk-pay-messages">
            {offline && <p className="kiosk-connection-note" role="status">Sin internet. Tu pedido sigue aqui. Confirma cuando vuelva la conexion.</p>}
            {catalogError && !offline && <p className="kiosk-connection-note" role="status">
              Actualiza la carta antes de confirmar. <button type="button" disabled={loading} onClick={refresh}>Reintentar</button>
            </p>}
            {error && !offline && <p className="alert" role="alert">{error}</p>}
          </div>}
          <div className="kiosk-review-total">
            <p className="kiosk-pay-method"><Banknote aria-hidden="true" /><b>Pago en caja</b><span>Efectivo</span></p>
            <div><span>Total a pagar</span>{coupon && <small>Ahorro {money(subtotal - total)}</small>}</div>
            <strong aria-live="polite">{money(total)}</strong>
          </div>
          <button className="kiosk-primary kiosk-pay-submit" type="submit" form="kiosk-order-form"
            disabled={sending || !count || Boolean(checkoutProblem)}>
            {sending ? 'Enviando…' : 'Confirmar pedido'} <ArrowRight aria-hidden="true" />
          </button>
        </div>
      </footer>
    </section>}
    {stage === 'listo' && <section className="kiosk-receipt"><h1 ref={receiptHeading} tabIndex={-1}><Check aria-hidden="true" />Pedido recibido</h1>
      <div className="kiosk-receipt-code"><span>Tu número</span><strong>{receipt.code}</strong></div>
      <div className="kiosk-receipt-status" aria-live="polite">
        {paymentStatus === 'pendiente' && <><b>Pendiente de pago</b><p>Presenta este código en caja y paga {money(receipt.total)} en efectivo.</p></>}
        {paymentStatus === 'pagado' && <><b>Pago registrado</b><p>Ya puedes esperar tu pedido. Conserva tu número.</p></>}
        {paymentStatus === 'cancelado' && <p>Pedido cancelado. Consulta en caja si necesitas ayuda.</p>}
      </div>
      <div className="kiosk-receipt-actions">
        <button className="secondary-button" type="button" onClick={readReceipt}>Escuchar código y estado</button>
        <button className="kiosk-primary" onClick={() => reset()}>Terminar</button>
      </div></section>}
    {detail && <ProductDetails product={detail.product} editing={detail.editing}
      remaining={cartLimit(detail.product) - units(detail.product.id) + (detail.editing?.cantidad || 0)}
      close={() => setDetail(null)} add={saveOptions} />}
    {idle && <aside className="kiosk-idle" role="status">El kiosco volverá al inicio en 15 segundos.<button onClick={() => registerActivity.current?.()}>Continuar pedido</button></aside>}
  </main>;
}
