import { CashShifts, Ingredients } from './Operaciones';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BarChart3, Bell, Check, ChevronRight, Coffee, History, LogIn, LogOut, MapPin, MessageCircle, Package, Plus, RefreshCw, Search, ShieldCheck, ShoppingBag, Star, Trash2, Users, X } from 'lucide-react';
import { OrderCart } from './OrderCart.jsx';
import { TablePlan } from './TablePlan.jsx';
import { AuditPanel } from './AuditPanel.jsx';
import { OrderTracking } from './OrderTracking.jsx';
import { supabase, unwrap } from './lib/supabase.js';
import { adjustCart, cartLimit, cartTotal, dateTime, money, nextOrderStatus, normalizeCart, orderStatus } from './lib/format.js';
import './styles.css';

const STORE = {
  name: 'Atipax Cafetería',
  phone: (import.meta.env.VITE_STORE_WHATSAPP || '').replace(/\D/g, ''),
  address: import.meta.env.VITE_STORE_ADDRESS || 'Cochabamba, Bolivia',
  hours: import.meta.env.VITE_STORE_HOURS || '',
};

function useRoute() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const update = () => setPath(location.pathname); addEventListener('popstate', update); return () => removeEventListener('popstate', update); }, []);
  const go = (next) => { history.pushState({}, '', next); setPath(next); scrollTo({ top: 0, behavior: 'smooth' }); };
  return [path, go];
}

function App() {
  const [path, go] = useRoute();
  const [session, setSession] = useState(null), [profileResult, setProfileResult] = useState(null), [ready, setReady] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    if (!supabase) return setReady(true);
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!supabase || !userId) return;
    let current = true;
    unwrap(supabase.from('perfiles_web').select('*').eq('user_id', userId).maybeSingle(), null)
      .then((profile) => { if (current) setProfileResult({ userId, profile }); })
      .catch((error) => { if (current) setProfileResult({ userId, error }); });
    return () => { current = false; };
  }, [userId]);
  if (!ready) return <LoadingScreen />;
  if (path === '/pedido') return <OrderTracking />;
  if (path === '/activar-cuenta') return <ActivateAccount go={go} session={session} />;
  if (path === '/login') return <Login go={go} />;
  if (/^\/(admin|vendedor)(\/|$)/.test(path)) {
    if (userId && profileResult?.userId !== userId) return <LoadingScreen />;
    if (userId && profileResult?.error) return <Gate title="No pudimos cargar tu perfil" action={() => go('/login')} />;
    const profile = userId && profileResult?.profile;
    return <PrivateArea key={userId} path={path} go={go} session={session} profile={profile} />;
  }
  return <Storefront go={go} />;
}

function readOrderStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function writeOrderStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be unavailable. */ }
}

function Storefront({ go }) {
  const [detail, setDetail] = useState(null);
  const [editingLine, setEditingLine] = useState(null);
  const inCart = (id) => cart.filter((item) => item.id === id).reduce((sum, item) => sum + item.cantidad, 0);
  const [products, setProducts] = useState([]), [promos, setPromos] = useState([]), [reviews, setReviews] = useState([]);
  const [cart, setCart] = useState(() => {
    const saved = readOrderStorage('atipax-cart-v1', []);
    return Array.isArray(saved) ? saved.filter((item) => item?.id && Number.isInteger(item.cantidad) && item.cantidad > 0) : [];
  });
  const [lastOrder, setLastOrder] = useState(() => readOrderStorage('atipax-order-v1', null));
  useEffect(() => { writeOrderStorage('atipax-cart-v1', cart); }, [cart]);
  useEffect(() => { writeOrderStorage('atipax-order-v1', lastOrder); }, [lastOrder]);
  const [category, setCategory] = useState('Todos'), [query, setQuery] = useState(''), [cartOpen, setCartOpen] = useState(false), [loading, setLoading] = useState(true), [notice, setNotice] = useState('');
  const load = async () => {
    if (!supabase) return setLoading(false);
    setLoading(true);
    try {
      const [items, categories, opinions, offers] = await Promise.all([
        unwrap(supabase.from('productos').select('*').eq('activo', true).order('destacado', { ascending: false })),
        unwrap(supabase.from('categorias').select('id,nombre').eq('activo', true)),
        unwrap(supabase.from('opiniones_web').select('id,nombre_publico,puntuacion,comentario,creado_en').eq('visible', true).order('creado_en', { ascending: false }).limit(6)),
        unwrap(supabase.from('promociones_web').select('*').eq('activo', true).order('creado_en', { ascending: false })),
      ]);
      setCart((saved) => {
        const currentProducts = new Map(items.map((item) => [item.id, item]));
        return saved.reduce((valid, line) => {
          const product = currentProducts.get(line.id);
          if (!product) return valid;
          const extras = (line.extras || []).map(({ id }) => (product.extras_web || []).find((extra) => extra.id === id));
          if (extras.some((extra) => !extra)) return valid;
          const precio = Number(product.precio) + extras.reduce((sum, extra) => sum + Number(extra.precio), 0);
          return adjustCart(valid, { ...product, precio, extras, lineId: line.lineId }, line.cantidad);
        }, []);
      });
      const names = Object.fromEntries(categories.map((item) => [item.id, item.nombre]));
      setProducts(items.map((item) => ({ ...item, categoria: names[item.categoria_id] || 'Cafetería' }))); setReviews(opinions); setPromos(offers);
    } catch (error) { setNotice(`No pudimos cargar el menú: ${error.message}`); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const categories = ['Todos', ...new Set(products.map((item) => item.categoria))];
  const filtered = products.filter((item) => (category === 'Todos' || item.categoria === category) && `${item.nombre} ${item.descripcion || ''}`.toLowerCase().includes(query.toLowerCase()));
  const quantity = cart.reduce((sum, item) => sum + item.cantidad, 0);
  const add = (product) => {
    if (inCart(product.id) >= cartLimit(product)) return;
    setCart((current) => adjustCart(current, product, 1));
    setNotice(`${product.nombre} se agregó al pedido.`);
  };
  const changeQty = (product, delta) => setCart((current) => adjustCart(current, product, delta));
  const closeDetail = () => {
    setDetail(null);
    if (editingLine) setCartOpen(true);
    setEditingLine(null);
  };
  const editLine = (line) => {
    const product = products.find((row) => row.id === line.id);
    if (!product) return;
    setCartOpen(false);
    setEditingLine(line);
    setDetail(product);
  };
  const saveDetail = (product) => {
    if (editingLine) {
      setCart((current) => {
        const withoutEdited = current.filter((item) => (item.lineId || item.id) !== (editingLine.lineId || editingLine.id));
        return adjustCart(withoutEdited, product, editingLine.cantidad);
      });
    } else {
      add(product);
    }
    closeDetail();
  };
  return <div className="site-shell"><header className="site-header"><Brand onClick={() => go('/')} /><nav aria-label="Navegación principal"><a href="#menu">Menú</a><a href="#promos">Promociones</a><a href="#nosotros">Nosotros</a><a href="#ubicacion">Ubicación</a></nav><div className="header-actions"><button className="ghost-button" onClick={() => go('/login')}><LogIn /> Equipo</button><button className="cart-button" aria-haspopup="dialog" onClick={() => setCartOpen(true)} aria-label={`Abrir pedido con ${quantity} productos`}><ShoppingBag aria-hidden="true" /><span>{quantity}</span></button></div></header><main>
    <section className="hero"><div className="hero-copy"><span className="eyebrow">CAFÉ DE ESPECIALIDAD · COCHABAMBA</span><h1>Un momento<br />para <em>volar.</em></h1><p>Sabores preparados al momento y un espacio que siempre te recibe.</p><a className="primary-button" href="#menu">Explorar el menú</a><div className="social-proof"><Star fill="currentColor" /> 4.9 · Un lugar para volver</div></div><div className="hero-brand"><img src="/assets/atipax-logo.png" alt="Logo de Atipax Cafetería" /><b>ATIPAX</b><span>Un café para volar</span></div></section>
    {notice && <Toast text={notice} close={() => setNotice('')} />}
    <section id="promos" className="content-section"><SectionTitle eyebrow="PARA DISFRUTAR HOY" title="Promociones de la casa" /><div className="promo-grid">{promos.length ? promos.map((promo) => <article className="promo-card" key={promo.id}><span>{promo.descuento ? `${promo.descuento}% DE DESCUENTO` : 'ESPECIAL'}</span><h3>{promo.titulo}</h3><p>{promo.descripcion}</p>{promo.codigo && <small>Código: <b>{promo.codigo}</b></small>}</article>) : <article className="promo-card"><span>HECHO AL MOMENTO</span><h3>Tu pausa favorita</h3><p>Pregunta por la selección especial de hoy.</p></article>}</div></section>
    <section id="menu" className="content-section menu-section"><SectionTitle eyebrow="DE NUESTRA BARRA A TU MESA" title="Elige tu favorito" /><div className="menu-tools"><label className="search-box"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar café, postre…" /></label><div className="chips">{categories.map((name) => <button className={category === name ? 'active' : ''} onClick={() => setCategory(name)} key={name}>{name}</button>)}</div></div>{loading ? <SkeletonGrid /> : filtered.length ? <div className="product-grid">{filtered.map((product) => <ProductCard product={product} add={() => product.extras_web?.length ? setDetail(product) : add(product)} show={() => setDetail(product)} inCart={inCart(product.id)} key={product.id} />)}</div> : <Empty icon={Coffee} text="No encontramos productos con ese filtro." />}</section>
    <section id="nosotros" className="story-section"><img src="/assets/ambiente.jpg" alt="Ambiente interior de Atipax Cafetería" /><div><span className="eyebrow">NUESTRA CASA</span><h2>Los mejores momentos no tienen prisa.</h2><p>En Atipax creemos que un buen café cambia el ritmo del día. Ven por tu favorito, quédate por el momento.</p><div className="facts"><span>{STORE.hours}</span><span>{STORE.address}</span></div></div></section>
    <section id="ubicacion" className="content-section location"><div><SectionTitle eyebrow="TE ESPERAMOS" title="Encuéntranos" /><p>{STORE.address}{STORE.hours && ` · ${STORE.hours}`}</p>{STORE.phone && <a className="secondary-button" href={`https://wa.me/${STORE.phone}`} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>}</div><div className="map-card"><MapPin /><b>{STORE.name}</b><span>{STORE.address}</span></div></section>
    <section className="content-section reviews"><SectionTitle eyebrow="VOCES DE NUESTRA COMUNIDAD" title="Lo que dicen nuestros clientes" /><div className="review-grid">{reviews.map((review) => <article key={review.id}><div className="stars">{'★'.repeat(review.puntuacion)}</div><p>“{review.comentario}”</p><b>{review.nombre_publico}</b></article>)}<ReviewForm notify={setNotice} /></div></section>
  </main><footer><Brand /><span>© 2026 Atipax Cafetería</span><a href="/login" onClick={(event) => { event.preventDefault(); go('/login'); }}>Acceso del equipo</a></footer>
    {detail && <ProductDetails key={detail.id} product={detail} editing={editingLine} remaining={cartLimit(detail) - inCart(detail.id) + (editingLine?.cantidad || 0)}
      close={closeDetail} add={saveDetail} />}
    {lastOrder?.code && <section className="last-order" aria-label="Último pedido registrado">
      <Check aria-hidden="true" /><div><b>Último pedido registrado</b><p>Código <strong>{lastOrder.code}</strong> · {money(lastOrder.total)}</p>
        {lastOrder.token && <a className="secondary-button" href={`/pedido#${lastOrder.token}`}>Seguir mi pedido</a>}</div>
    </section>}
    {quantity > 0 && <button className="mobile-order-button" type="button" aria-haspopup="dialog" onClick={() => setCartOpen(true)}>
      <ShoppingBag aria-hidden="true" /><span>Ver pedido · {quantity}</span><strong>{money(cartTotal(cart))}</strong>
    </button>}
    <OrderCart open={cartOpen} items={cart} ready={!loading && products.length > 0} onClose={() => setCartOpen(false)}
      onBrowse={() => { setCartOpen(false); requestAnimationFrame(() => document.getElementById('menu')?.scrollIntoView()); }}
      onChangeQuantity={changeQty} onEdit={editLine} onOrderPlaced={(receipt) => { setLastOrder(receipt); setCart([]); }} />
  </div>;
}

function ProductCard({ product, add, show, inCart }) {
  const [brokenImage, setBrokenImage] = useState(null);
  const soldOut = cartLimit(product) === 0;
  const atLimit = inCart >= cartLimit(product);
  return <article className="product-card">
    <button type="button" className="product-image product-image-link" onClick={show} aria-label={`Ver información de ${product.nombre}`}>
      {product.imagen_url && brokenImage !== product.imagen_url &&
        <img src={product.imagen_url} alt={product.nombre} loading="lazy" decoding="async"
          onError={() => setBrokenImage(product.imagen_url)} />}
      <span>{product.categoria}</span>
    </button>
    <div className="product-body">
      <h3>{product.nombre}</h3>
      <p>{product.descripcion || 'Preparado con cariño en nuestra cafetería.'}</p>
      <div><b>{money(product.precio)}</b><button disabled={atLimit} onClick={() => add(product)}>
        {soldOut ? 'Agotado' : atLimit ? 'Límite alcanzado' : <><Plus /> Agregar</>}
      </button></div>
    </div>
  </article>;
}

function ProductDetails({ product, editing, remaining, close, add }) {
  const dialog = useRef(null);
  const options = product.extras_web || [];
  const groups = Map.groupBy(options.filter((option) => option.grupo), (option) => option.grupo);
  const [selected, setSelected] = useState(() => [
    ...(editing?.extras || []).map(({ id }) => id),
    ...Array.from(groups.values()).filter((group) => !group.some((option) => editing?.extras?.some(({ id }) => id === option.id)))
      .map((group) => (group.find((option) => option.predeterminado) || group[0]).id),
  ]);
  const selectGroup = (group, option) => setSelected((current) => [
    ...current.filter((id) => !group.some((row) => row.id === id)), option.id,
  ]);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const sugar = options.filter(({ id }) => /^azucar(?:_[2-5])?$/.test(id))
    .sort((a, b) => Number(a.id.split('_')[1] || 1) - Number(b.id.split('_')[1] || 1));
  const sugarCount = sugar.findIndex((option) => selected.includes(option.id)) + 1;
  const extras = options.filter((extra) => selected.includes(extra.id));
  const precio = Number(product.precio) + extras.reduce((sum, extra) => sum + Number(extra.precio), 0);
  return <dialog ref={dialog} className="product-details" aria-labelledby="product-details-title" onCancel={close}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="product-details__body">
      {product.imagen_url && <img src={product.imagen_url} alt={product.nombre} />}
      <div className="product-details__content">
        <button className="icon-button product-details__close" aria-label="Cerrar ficha" onClick={close}><X /></button>
        <span className="eyebrow">{product.categoria}</span>
        <h2 id="product-details-title">{product.nombre}</h2>
        {product.descripcion && <p>{product.descripcion}</p>}
        {Array.from(groups, ([name, group]) => {
          const chosen = group.find((option) => selected.includes(option.id)) || group[0];
          const variants = Map.groupBy(group, (option) => option.variante || option.nombre);
          const variant = chosen.variante || chosen.nombre;
          const quantities = [...variants.get(variant)].sort((a, b) => a.unidades - b.unidades);
          const index = quantities.indexOf(chosen);
          return <fieldset className="product-option-group" key={name} disabled={remaining <= 0}>
            <legend>{name}</legend>
            <select aria-label={name} value={variant} onChange={(event) => {
              const choices = variants.get(event.target.value);
              selectGroup(group, choices.find((option) => option.unidades === chosen.unidades) || choices[0]);
            }}>
              {Array.from(variants, ([label, choices]) => <option key={label} value={label}>
                {label}{choices.length === 1 && Number(choices[0].precio) > 0 ? ' +' + money(choices[0].precio) : ''}
              </option>)}
            </select>
            {quantities.length > 1 && <div className="sugar-picker">
              <span>{chosen.unidades} {name === 'Shots extra' ? 'shots' : 'porciones'}</span>
              <button type="button" aria-label={'Reducir cantidad de ' + variant} disabled={index < 1} onClick={() => selectGroup(group, quantities[index - 1])}>−</button>
              <button type="button" aria-label={'Aumentar cantidad de ' + variant} disabled={index >= quantities.length - 1} onClick={() => selectGroup(group, quantities[index + 1])}>+</button>
              <strong aria-live="polite">+{money(chosen.precio)}</strong>
            </div>}
          </fieldset>;
        })}
        {options.some((option) => !option.grupo) && <fieldset disabled={remaining <= 0}><legend>Extras opcionales</legend>
          {!!sugar.length && <div className="sugar-picker">
            <span>Azúcar extra · {sugarCount} {sugarCount === 1 ? 'porción' : 'porciones'}</span>
            <button type="button" aria-label="Quitar una porción de azúcar" disabled={!sugarCount}
              onClick={() => setSelected((ids) => [...ids.filter((id) => !sugar.some((extra) => extra.id === id)), ...sugar.slice(sugarCount - 2, sugarCount - 1).filter(() => sugarCount > 1).map(({ id }) => id)])}>−</button>
            <button type="button" aria-label="Agregar una porción de azúcar" disabled={sugarCount >= sugar.length}
              onClick={() => setSelected((ids) => [...ids.filter((id) => !sugar.some((extra) => extra.id === id)), sugar[sugarCount].id])}>+</button>
            <strong aria-live="polite">+{money(sugar[sugarCount - 1]?.precio)}</strong>
          </div>}
          {options.filter((extra) => !extra.grupo && !sugar.includes(extra)).map((extra) => <label key={extra.id}>
            <input type="checkbox" checked={selected.includes(extra.id)} onChange={(event) => {
              const checked = event.target.checked;
              setSelected((current) => checked ? [...current, extra.id] : current.filter((id) => id !== extra.id));
            }} />
            <span>{extra.nombre}</span><b>+{money(extra.precio)}</b>
          </label>)}
        </fieldset>}
        <button className="primary-button wide" disabled={remaining <= 0}
          onClick={() => add({ ...product, precio, extras, lineId: JSON.stringify([product.id, extras.map((extra) => extra.id).sort()]) })}>
          {remaining <= 0 ? 'Sin unidades disponibles' : `${editing ? "Guardar cambios" : "Agregar al pedido"} · ${money(precio * (editing?.cantidad || 1))}`}
        </button>
      </div>
    </div>
  </dialog>;
}

function ReviewForm({ notify }) { const submit = async (event) => { event.preventDefault(); if (!supabase) return notify('Supabase no está configurado.'); const formElement = event.currentTarget; const form = new FormData(formElement); const { data } = await supabase.auth.getSession(); const { error } = await supabase.from('opiniones_web').insert({ user_id: data.session?.user.id || null, nombre_publico: form.get('nombre'), puntuacion: Number(form.get('puntuacion')), comentario: form.get('comentario'), visible: false }); notify(error ? error.message : '¡Gracias! Tu comentario quedó pendiente de revisión.'); if (!error) formElement.reset(); }; return <form className="review-form" onSubmit={submit}><MessageCircle /><h3>Cuéntanos tu experiencia</h3><input name="nombre" required placeholder="Tu nombre" /><select name="puntuacion" defaultValue="5"><option value="5">★★★★★ Excelente</option><option value="4">★★★★ Muy bueno</option><option value="3">★★★ Bueno</option><option value="2">★★ Regular</option><option value="1">★ Por mejorar</option></select><textarea name="comentario" minLength="3" maxLength="1000" required placeholder="¿Qué te pareció tu visita?" /><button className="primary-button">Enviar opinión</button></form>; }

function Login({ go }) {
  const [recovering, setRecovering] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const [error, setError] = useState(''), [sending, setSending] = useState(false);
  const requestRecovery = async (event) => {
    event.preventDefault();
    if (!supabase || sending) return;
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    setSending(true);
    setError('');
    setRecoveryNotice('');
    try {
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL('/activar-cuenta', location.origin).href,
      });
      if (recoveryError) throw recoveryError;
      setRecoveryNotice('Si el correo está registrado, recibirás un enlace para crear tu contraseña. Ábrelo en este equipo.');
    } catch (recoveryError) {
      setError(recoveryError.message);
    } finally { setSending(false); }
  };
  const submit = async (event) => { event.preventDefault(); if (!supabase) return setError('Configura las variables de Supabase.'); setSending(true); setError(''); const form = new FormData(event.currentTarget); const { data, error: authError } = await supabase.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') }); if (authError) { setSending(false); return setError(authError.message); } const { data: userProfile } = await supabase.from('perfiles_web').select('*').eq('user_id', data.user.id).maybeSingle(); if (!userProfile?.activo || !['admin', 'vendedor'].includes(userProfile.rol)) { await supabase.auth.signOut(); setSending(false); return setError('Tu usuario no tiene un perfil activo.'); } await supabase.rpc('web_registrar_auditoria', { p_accion: 'inicio_sesion', p_entidad: 'sesion', p_detalle: { canal: 'web' } }); go(userProfile.rol === 'admin' ? '/admin/resumen' : '/vendedor/resumen'); };
  return <div className="auth-page"><button className="back-button" onClick={() => go('/')}>Volver a la tienda</button><form className="auth-card" onSubmit={recovering ? requestRecovery : submit}><img src="/assets/atipax-mark.png" alt="Atipax" /><span className="eyebrow">ACCESO PARA EL EQUIPO</span><h1>{recovering ? 'Crear una contraseña' : 'Bienvenido'}</h1><p>{recovering ? 'Pide un enlace nuevo para activar o recuperar tu acceso.' : 'Ingresa con tu cuenta de vendedor o administrador.'}</p><label>Correo<input name="email" type="email" required autoComplete="username" /></label>{!recovering && <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>}{error && <Alert text={error} />}<button className="primary-button wide" disabled={sending}>{sending ? 'Cargando…' : recovering ? 'Enviar enlace' : 'Iniciar sesión'}</button>{recoveryNotice && <p role="status">{recoveryNotice}</p>}<button className="ghost-button" type="button" disabled={sending} onClick={() => { setRecovering(!recovering); setError(''); setRecoveryNotice(''); }}>{recovering ? 'Volver a iniciar sesión' : 'Crear o recuperar mi contraseña'}</button></form></div>;
}

function ActivateAccount({ go, session }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  if (!session) return <Gate title="El enlace de acceso ya no es válido. Pide uno nuevo en Equipo." action={() => go('/login')} />;

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get('password') !== form.get('confirm')) return setError('Las contraseñas no coinciden.');
    setSending(true);
    setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: form.get('password') });
      if (updateError) throw updateError;
      await supabase.auth.signOut();
      go('/login');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  };

  return <div className="auth-page"><form className="auth-card" onSubmit={submit}>
    <img src="/assets/atipax-mark.png" alt="Atipax" />
    <h1>Elige tu contraseña</h1>
    <label>Contraseña nueva<input name="password" type="password" required minLength="10" autoComplete="new-password" /></label>
    <label>Repite la contraseña<input name="confirm" type="password" required minLength="10" autoComplete="new-password" /></label>
    {error && <Alert text={error} />}
    <button className="primary-button wide" disabled={sending}>{sending ? 'Guardando…' : 'Guardar contraseña'}</button>
  </form></div>;
}

function PrivateArea({ path, go, session, profile }) {
  const [products, setProducts] = useState([]), [orders, setOrders] = useState([]), [sales, setSales] = useState([]), [staff, setStaff] = useState([]), [audit, setAudit] = useState([]), [loading, setLoading] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const admin = profile?.rol === 'admin', tab = path.split('/')[2] || 'resumen';
  const navigation = admin ? [['resumen','Resumen',BarChart3],['pedidos','Pedidos',Bell],['mesas','Mesas',MapPin],['venta','Nueva venta',ShoppingBag],['caja','Turnos de caja',History],['inventario','Inventario',Package],['ingredientes','Ingredientes',Coffee],['usuarios','Equipo',Users],['promociones','Promociones',Star],['opiniones','Opiniones',MessageCircle],['historial','Historial',History],['auditoria','Auditoría',ShieldCheck]] : [['resumen','Resumen',BarChart3],['pedidos','Pedidos',Bell],['mesas','Mesas',MapPin],['venta','Nueva venta',ShoppingBag],['caja','Turnos de caja',History],['inventario','Inventario',Package],['historial','Historial',History]];
  const load = async () => { if (!supabase || !profile) return; setLoading(true); setError(''); try { const [productRows, orderRows, saleRows, staffRows, auditRows] = await Promise.all([unwrap(supabase.from('productos').select('*').order('nombre')), unwrap(supabase.from('pedidos').select('*').order('created_at', { ascending: false }).limit(100)), unwrap(supabase.from('ventas').select('*').order('fecha', { ascending: false }).limit(100)), admin ? unwrap(supabase.from('perfiles_web').select('*').order('creado_en', { ascending: false })) : [], admin ? unwrap(supabase.from('auditoria_web').select('*').order('creado_en', { ascending: false }).limit(100)) : []]); setProducts(productRows); setOrders(orderRows); setSales(saleRows); setStaff(staffRows); setAudit(auditRows); } catch (requestError) { setError(requestError.message); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [profile, tab]);
  useEffect(() => { if (!supabase) return; const channel = supabase.channel('operacion-atipax').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, load).subscribe(); return () => supabase.removeChannel(channel); }, [profile]);
  if (!session) return <Gate title="Inicia sesión para continuar" action={() => go('/login')} />;
  if (!profile?.activo || !['admin', 'vendedor'].includes(profile.rol)) return <Gate title="Tu cuenta no tiene un perfil activo" action={() => go('/')} />;
  if (path.startsWith('/admin') && !admin) return <Gate title="Esta sección es exclusiva del propietario" action={() => go('/vendedor/resumen')} />;
  const navTo = (name) => go(`${admin ? '/admin' : '/vendedor'}/${name}`), logout = async () => { await supabase.auth.signOut(); go('/'); };
  const completeOrder = async (order, next = nextOrderStatus[order.estado]) => {

    if (!next) return;
    const { data, error: updateError } = await supabase.from('pedidos')
      .update({ estado: next }).eq('id', order.id).eq('estado', order.estado).select('id');
    setNotice(updateError?.message || (data?.length
      ? `Pedido actualizado a ${orderStatus[next]}.` : 'El estado ya cambió. Actualizamos la lista.'));
    if (!updateError) load();
  };
  const salesTotal = sales.filter((sale) => sale.estado !== 'anulada').reduce((sum, sale) => sum + Number(sale.total || 0), 0), lowStock = products.filter((product) => Number(product.stock) <= Number(product.stock_minimo || 0));
  return <div className="dashboard"><aside className="sidebar"><Brand onClick={() => go('/')} /><div className="user-card"><b>{profile.nombre || session.user.email}</b><span>{admin ? 'Propietario' : 'Vendedor'}</span></div><nav>{navigation.map(([name,label,Icon]) => <button className={tab === name ? 'active' : ''} onClick={() => navTo(name)} key={name}><Icon /> <span>{label}</span></button>)}</nav><button className="logout" onClick={logout}><LogOut /> <span>Cerrar sesión</span></button></aside><main className="dashboard-main"><header className="dashboard-head"><div><span className="eyebrow">{admin ? 'CENTRO DE CONTROL' : 'PUNTO DE VENTA'}</span><h1>{navigation.find(([name]) => name === tab)?.[1]}</h1></div><button className="secondary-button" onClick={load}><RefreshCw className={loading ? 'spin' : ''} /> Actualizar</button></header>{error && <Alert text={error} />}{notice && <Toast text={notice} close={() => setNotice('')} />}
    {tab === 'resumen' && <><div className="metric-grid"><Metric label="Ventas acumuladas" value={money(salesTotal)} /><Metric label="Pedidos activos" value={orders.filter((order) => !['entregado','cancelado'].includes(order.estado)).length} /><Metric label="Productos" value={products.length} /><Metric label="Stock bajo" value={lowStock.length} warning={lowStock.length > 0} /></div><Panel title="Pedidos recientes"><Orders rows={orders.slice(0, 8)} update={completeOrder} /></Panel></>}
    {tab === 'pedidos' && <Panel title="Gestión de pedidos" subtitle="Los cambios aparecen en tiempo real."><Orders rows={orders} update={completeOrder} /></Panel>}
    {tab === 'venta' && <PointOfSale products={products} done={() => { setNotice('Venta registrada correctamente.'); load(); }} />}
    {tab === 'inventario' && <Inventory products={products} admin={admin} done={load} notify={setNotice} />}
    {tab === 'ingredientes' && admin && <Ingredients products={products} />}
    {tab === 'caja' && <CashShifts userId={session.user.id} staff={staff} />}
    {tab === 'mesas' && <TablesView admin={admin} update={completeOrder} />}
    {tab === 'historial' && <OperationsHistory admin={admin} update={completeOrder} />}
    {tab === 'usuarios' && admin && <Staff userId={session.user.id} rows={staff} done={load} notify={setNotice} />}
    {tab === 'promociones' && admin && <Promotions userId={session.user.id} notify={setNotice} />}
    {tab === 'opiniones' && admin && <ReviewModeration notify={setNotice} />}
    {tab === 'auditoria' && admin && <AuditPanel staff={staff} />}
  </main></div>;
}

const historySources = {
  ventas: { table: 'ventas', date: 'fecha', label: 'Ventas' },
  pedidos: { table: 'pedidos', date: 'created_at', label: 'Pedidos' },
  movimientos: { table: 'auditoria_web', date: 'creado_en', label: 'Cambios y movimientos' },
};

function OperationsHistory({ admin, update }) {
  const [type, setType] = useState('ventas');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const source = historySources[type];
  useEffect(() => {
    let active = true;
    const start = page * 25;
    unwrap(supabase.from(source.table).select('*')
      .order(source.date, { ascending: false }).order('id', { ascending: false }).range(start, start + 25))
      .then((rows) => { if (active) setResult({ type, page, rows }); })
      .catch((error) => { if (active) setResult({ type, page, error: error.message }); });
    return () => { active = false; };
  }, [source, type, page]);
  const current = result?.type === type && result.page === page ? result : null;
  const rows = current?.rows?.slice(0, 25);
  return <Panel title="Historial de operaciones">
    <div className="chips" aria-label="Tipo de historial">
      {Object.entries(historySources).filter(([id]) => admin || id !== 'movimientos').map(([id, entry]) =>
        <button key={id} className={type === id ? 'active' : ''} aria-pressed={type === id}
          onClick={() => { setType(id); setPage(0); }}>{entry.label}</button>)}
    </div>
    {!current && <p role="status">Cargando historial…</p>}
    {current?.error && <Alert text={current.error} />}
    {rows && (type === 'ventas' ? <Sales rows={rows} /> : type === 'pedidos'
      ? <Orders rows={rows} update={update} />
      : <DataTable rows={rows.map(({ detalle, ...row }) => ({
        ...row, cambio: detalle?.antes != null && detalle?.despues != null
          ? `${detalle.antes} → ${detalle.despues}` : '—',
      }))} fields={['creado_en','accion','entidad','entidad_id','cambio']} />)}
    <div className="chips" aria-label="Páginas del historial">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page + 1}</span>
      <button disabled={(current?.rows?.length || 0) <= 25} onClick={() => setPage(page + 1)}>Siguiente</button>
    </div>
  </Panel>;
}

function TablesView({ admin, update }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [rows, tableResponse] = await Promise.all([
        unwrap(supabase.from('pedidos').select('*').eq('tipo_entrega', 'mesa')
          .in('estado', ['recibido', 'preparando', 'listo']).order('created_at')),
        supabase.from('mesas_web').select('*').order('numero'),
      ]);
      if (tableResponse.error?.code === 'PGRST205') {
        setResult({ rows, tables: [], awaitingMigration: true });
        return;
      }
      setResult({ rows, tables: await unwrap(tableResponse) });
    } catch (error) { setResult({ error: error.message }); }
  };
  useEffect(() => { load(); }, []);
  const change = async (request) => {
    setBusy(true);
    setError('');
    try { await unwrap(request); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const addTable = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    change(supabase.from('mesas_web').insert({ numero: Number(form.get('numero')), capacidad: Number(form.get('capacidad')) }));
  };
  const groups = new Map();
  const tables = result?.tables || [];
  for (const order of result?.rows || []) {
    const suggested = Number(order.notas?.match(/^Mesa #(\d{1,3})(?:\n|$)/)?.[1]);
    const label = order.mesa_numero || (tables.some((table) => table.numero === suggested && table.activa) ? suggested : null);
    groups.set(label, [...(groups.get(label) || []), order]);
  }
  const activeTables = tables.filter((table) => table.activa);
  return <Panel title="Control del salón" action={<button className="secondary-button" onClick={load}>Actualizar mesas</button>}>
    {tables.length > 0 && <TablePlan tables={tables} groups={groups} />}
    {!result && <p role="status">Cargando mesas…</p>}
    {result?.error && <Alert text={result.error} />}
    {error && <Alert text={error} />}
    {result?.awaitingMigration && <p>El registro de mesas estará disponible al actualizar la base de datos.</p>}
    {admin && result?.tables && !result.awaitingMigration && <form className="editor" onSubmit={addTable}>
      <label>Número de mesa<input name="numero" type="number" min="1" max="999" required /></label>
      <label>Capacidad<input name="capacidad" type="number" min="1" max="99" required /></label>
      <button className="primary-button" disabled={busy}>Registrar mesa</button>
    </form>}
    {result?.tables?.length === 0 && <Empty icon={MapPin} text="Todavía no hay mesas registradas." />}
    {[...tables, ...(groups.has(null) ? [null] : [])].map((table) => {
      const rows = groups.get(table?.numero ?? null) || [];
      return <section className="panel" key={table?.numero ?? 'unassigned'}>
        <h3>{table ? `Mesa ${table.numero}` : 'Sin mesa asignada'}</h3>
        {table && <p>{!table.activa ? 'Desactivada' : rows.length ? 'Ocupada' : 'Libre'} · {table.capacidad} personas</p>}
        {admin && table && <button className="secondary-button" disabled={busy || (!!rows.length && table.activa)}
          onClick={() => change(supabase.from('mesas_web').update({ activa: !table.activa }).eq('numero', table.numero))}>
          {table.activa ? 'Desactivar mesa' : 'Activar mesa'}
        </button>}
        {rows.length > 0 && <Orders rows={rows} update={async (order, status) => { await update(order, status); await load(); }} />}
        {rows.map((order) => <label key={order.id}>Asignar pedido {order.codigo}
          <select disabled={busy || !activeTables.length} value={order.mesa_numero ?? ''}
            onChange={(event) => change(supabase.rpc('web_asignar_mesa', { p_pedido: String(order.id), p_mesa: Number(event.target.value) }))}>
            <option value="" disabled>Elige una mesa</option>
            {activeTables.map(({ numero }) => <option key={numero} value={numero}>Mesa {numero}</option>)}
          </select>
        </label>)}
      </section>;
    })}
  </Panel>;
}

function Orders({ rows, update }) {
  if (!rows.length) return <Empty icon={Bell} text="No hay pedidos todavía." />;
  return <div className="order-list">{rows.map((order) => <article key={order.id}>
    <div className="order-code"><b>#{String(order.codigo || order.id).slice(-8)}</b><span>{dateTime(order.created_at)}</span></div>
    <div><b>{order.cliente_nombre || 'Cliente'}</b><span>{order.tipo_entrega || order.origen}</span></div>
    <b>{money(order.total)}</b>
    <span className={`status status-${order.estado}`}>{orderStatus[order.estado] || order.estado}</span>
    {nextOrderStatus[order.estado] && <button className="secondary-button" onClick={() => update(order)}>
      {orderStatus[nextOrderStatus[order.estado]]}<ChevronRight />
    </button>}
    <OrderDetails order={order} />
    {order.origen === 'web' && order.estado === 'recibido' &&
      <button className="table-action order-cancel" onClick={() => {
        if (window.confirm('¿Cancelar este pedido?')) update(order, 'cancelado');
      }}>Cancelar pedido</button>}
  </article>)}</div>;
}

function OrderDetails({ order }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = async (event) => {
    if (!event.currentTarget.open || items) return;
    setError('');
    try {
      const rows = await unwrap(supabase.from('pedido_items_web')
        .select('*').eq('pedido_id', order.id).order('id'));
      setItems(rows);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return <details className="order-details" onToggle={load}>
    <summary>Ver detalle</summary>
    {order.cliente_nombre && <p>Cliente: {order.cliente_nombre}</p>}
    {order.cliente_telefono && <p>Teléfono: <a href={`tel:${order.cliente_telefono.replace(/[^+\d]/g, '')}`}>{order.cliente_telefono}</a></p>}
    {order.notas && <p>Indicaciones: {order.notas}</p>}
    {error ? <Alert text={error} /> : items === null ? <p>Cargando productos…</p>
      : items.length ? <ul>{items.map((item) => <li key={item.id}>
        {item.cantidad} × {item.nombre} · {money(item.subtotal)}
        {item.extras_web?.length > 0 && <small> · {item.extras_web.map((extra) => extra.nombre).join(', ')}</small>}
      </li>)}</ul> : <p>Este pedido no tiene productos detallados.</p>}
  </details>;
}
function PointOfSale({ products, done }) { const [payment, setPayment] = useState('efectivo'); const [cart, setCart] = useState([]), [query, setQuery] = useState(''), [sending, setSending] = useState(false), [error, setError] = useState(''); const add = (product) => setCart((items) => adjustCart(items, product, 1)); const submit = async () => { setSending(true); setError(''); try { await unwrap(supabase.rpc('registrar_venta_pos', { p_items: normalizeCart(cart), p_metodo_pago: payment }), null); setCart([]); setPayment('efectivo'); done(); } catch (requestError) { setError(requestError.message); } finally { setSending(false); } }; return <div className="pos-layout"><Panel title="Productos"><label className="search-box"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar producto" /></label><div className="pos-products">{products.filter((product) => product.nombre.toLowerCase().includes(query.toLowerCase())).map((product) => <button disabled={!product.activo || (cart.find((item) => item.id === product.id)?.cantidad || 0) >= cartLimit(product)} onClick={() => add(product)} key={product.id}><span>{product.nombre}<small>Stock {product.stock}</small></span><b>{money(product.precio)}</b><Plus /></button>)}</div></Panel><Panel title={`Venta · ${cart.reduce((sum,item) => sum + item.cantidad, 0)} productos`}><div className="sale-cart">{cart.map((item) => <div key={item.id}><span>{item.cantidad} × {item.nombre}</span><b>{money(item.precio * item.cantidad)}</b><button onClick={() => setCart((current) => current.filter((product) => product.id !== item.id))}><Trash2 /></button></div>)}</div><div className="cart-total"><span>Total</span><b>{money(cartTotal(cart))}</b></div><label>Método de pago <select value={payment} disabled={sending} onChange={(event) => setPayment(event.target.value)}><option value="efectivo">Efectivo</option><option value="qr">QR</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option></select></label>{error && <Alert text={error} />}<button className="primary-button wide" disabled={!cart.length || sending} onClick={submit}>{sending ? 'Registrando…' : 'Registrar venta'}</button></Panel></div>; }

function Inventory({ products, admin, done, notify }) {
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState('todos');
  const [saving, setSaving] = useState(false);
  const toggle = async (row) => {
    if (row.activo && !window.confirm(`¿Retirar ${row.nombre} de la carta? Puedes reactivarlo en otra temporada.`)) return;
    setSaving(true);
    try {
      await unwrap(supabase.from('productos').update({ activo: !row.activo }).eq('id', row.id)
        .eq('activo', row.activo).select('id').single());
      notify(row.activo ? 'Producto inactivo.' : 'Producto activo.');
      await done();
    } catch (error) { notify(error.message); }
    finally { setSaving(false); }
  };
  const rows = products.filter((row) => filter === 'todos' || row.activo === (filter === 'activos'))
    .map((row) => ({ ...row, estado: row.activo ? 'Activo' : 'Inactivo' }));
  return <Panel title="Catálogo e inventario" action={admin &&
    <button className="primary-button" onClick={() => setEditing({ activo: true })}><Plus /> Nuevo producto</button>}>
    <label>Estado <select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="todos">Todos</option><option value="activos">Activos</option><option value="inactivos">Inactivos</option>
    </select></label>
    <DataTable rows={rows} fields={['nombre','precio','stock','stock_minimo','estado']}
      action={admin ? (row) => <>
        <button className="table-action" disabled={saving} onClick={() => setEditing(row)}>Editar</button>{' '}
        <button className="table-action" disabled={saving} onClick={() => toggle(row)}>{row.activo ? 'Desactivar' : 'Reactivar'}</button>
      </> : null} />
    {admin && editing && <InventoryEditor key={editing.id || 'new'} product={editing}
      close={() => setEditing(null)} done={() => { setEditing(null); done(); }} notify={notify} />}
  </Panel>;
}

function InventoryEditor({ product, close, done, notify }) {
  const [extras, setExtras] = useState(product.extras_web || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const editExtra = (id, value) => setExtras((current) => current.map((extra) =>
    extra.id === id ? { ...extra, ...value } : extra));

  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const nombre = String(form.get('nombre')).trim();
    const photo = String(form.get('imagen_url')).trim();
    const options = extras.map((extra) => {
      const option = { id: extra.id, nombre: extra.nombre.trim(), precio: Number(extra.precio) };
      const grupo = extra.grupo?.trim();
      return grupo ? { ...option, grupo, variante: extra.variante?.trim() || option.nombre,
        unidades: Number(extra.unidades ?? 1), predeterminado: Boolean(extra.predeterminado) } : option;
    });
    const groups = Map.groupBy(options.filter((option) => option.grupo), (option) => option.grupo);
    for (const [group, choices] of groups) {
      const defaults = choices.filter((option) => option.predeterminado);
      const quantities = new Set(choices.map((option) => JSON.stringify([option.variante, option.unidades])));
      if (defaults.length !== 1 || defaults[0].precio !== 0) {
        return setError(`Elige una sola opción predeterminada sin recargo para «${group}».`);
      }
      if (quantities.size !== choices.length || choices.some((option) => !Number.isInteger(option.unidades) || option.unidades < 0 || option.unidades > 20)) {
        return setError(`Revisa que cada variante de «${group}» tenga cantidades distintas entre 0 y 20.`);
      }
    }
    if (!nombre || options.some((extra) => !extra.nombre || !Number.isFinite(extra.precio) || extra.precio < 0)) {
      return setError('Completa el nombre del producto y los datos de cada extra.');
    }
    if (new Set(options.map((extra) => extra.nombre.toLocaleLowerCase('es'))).size !== options.length) {
      return setError('Cada extra debe tener un nombre distinto.');
    }
    if (photo && !/^(\/assets\/|https:\/\/)\S+$/i.test(photo)) {
      return setError('Usa una URL HTTPS o una ruta que empiece con /assets/.');
    }
    setError('');
    setSaving(true);
    const payload = {
      nombre, descripcion: String(form.get('descripcion')).trim(), precio: Number(form.get('precio')),
      stock: Number(form.get('stock')), stock_minimo: Number(form.get('stock_minimo')),
      imagen_url: photo || null, activo: form.has('activo'), extras_web: options,
    };
    try {
      const request = product.id
        ? supabase.from('productos').update(payload).eq('id', product.id)
        : supabase.from('productos').insert(payload);
      await unwrap(request.select('id').single());
      notify('Producto guardado.');
      done();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return <form className="editor" onSubmit={save}>
    <div className="editor-head"><h3>{product.id ? 'Editar producto' : 'Nuevo producto'}</h3>
      <button type="button" className="icon-button" aria-label="Cerrar editor" disabled={saving} onClick={close}><X /></button></div>
    <label>Nombre<input name="nombre" required defaultValue={product.nombre} /></label>
    <label>Precio (Bs)<input name="precio" type="number" min="0" step="0.01" required defaultValue={product.precio} /></label>
    <label>Stock<input name="stock" type="number" min="0" required defaultValue={product.stock ?? 0} /></label>
    <label>Stock mínimo<input name="stock_minimo" type="number" min="0" required defaultValue={product.stock_minimo ?? 0} /></label>
    <label className="full">Descripción pública<textarea name="descripcion" defaultValue={product.descripcion} /></label>
    <label className="full">URL de imagen<input name="imagen_url" placeholder="/assets/ejemplo.jpg o https://…" defaultValue={product.imagen_url} /></label>
    <fieldset className="full inventory-extras" disabled={saving}>
      <legend>Extras opcionales</legend>
      {extras.map((extra) => <div className="inventory-extras__entry" key={extra.id}>
        <div className="inventory-extras__row">
        <label>{extra.grupo ? `${extra.grupo} · ${extra.unidades}` : "Nombre del extra"}<input required maxLength={70} value={extra.nombre}
          onChange={(event) => editExtra(extra.id, { nombre: event.target.value })} /></label>
        <label>Recargo (Bs)<input type="number" required min="0" max="9999.99" step="0.01" value={extra.precio}
          onChange={(event) => editExtra(extra.id, { precio: event.target.value })} /></label>
        <button type="button" className="icon-button" aria-label={`Quitar extra ${extra.nombre}`}
          onClick={() => setExtras((current) => current.filter((row) => row.id !== extra.id))}><Trash2 /></button>
        </div>
        <details>
          <summary>Grupo y porciones</summary>
          <label>Grupo<input maxLength={40} placeholder="Por ejemplo, Leche" value={extra.grupo || ''}
            onChange={(event) => editExtra(extra.id, { grupo: event.target.value })} /></label>
          {extra.grupo?.trim() && <>
            <label>Variante<input maxLength={60} placeholder="Por ejemplo, Avena" value={extra.variante || ''}
              onChange={(event) => editExtra(extra.id, { variante: event.target.value })} /></label>
            <label>Unidades<input type="number" min="0" max="20" required value={extra.unidades ?? 1}
              onChange={(event) => editExtra(extra.id, { unidades: event.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={Boolean(extra.predeterminado)}
              onChange={(event) => editExtra(extra.id, { predeterminado: event.target.checked })} /> Opción predeterminada</label>
          </>}
        </details>
      </div>)}
      <button type="button" className="secondary-button" disabled={extras.length >= 40}
        onClick={() => setExtras((current) => [...current, { id: crypto.randomUUID(), nombre: '', precio: '' }])}>
        <Plus /> Añadir extra
      </button>
    </fieldset>
    <label className="check"><input name="activo" type="checkbox" defaultChecked={product.activo} /> Producto visible</label>
    {error && <div className="full"><Alert text={error} /></div>}
    <button className="primary-button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar producto'}</button>
  </form>;
}
function Staff({ userId, rows, done, notify }) {
  const [busy, setBusy] = useState(false);
  const invite = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    try {
      const { error } = await supabase.functions.invoke('admin-users', { body: Object.fromEntries(new FormData(form)) });
      if (error) {
        const response = error.context instanceof Response ? await error.context.json().catch(() => null) : null;
        throw new Error(response?.error || error.message);
      }
      notify('Invitación enviada.');
      form.reset();
      await done();
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };
  const toggle = async (row) => {
    if (row.activo && !window.confirm(`¿Revocar el acceso de ${row.nombre}?`)) return;
    setBusy(true);
    try {
      await unwrap(supabase.from('perfiles_web').update({ activo: !row.activo })
        .eq('user_id', row.user_id).eq('activo', row.activo).select('user_id').single());
      notify('Acceso actualizado.');
      await done();
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };
  return <>
    <Panel title="Invitar al equipo">
      <form className="inline-form" onSubmit={invite}>
        <input name="nombre" required placeholder="Nombre completo" aria-label="Nombre completo" />
        <input name="email" type="email" required placeholder="Correo" aria-label="Correo" />
        <select name="rol" aria-label="Rol"><option value="vendedor">Vendedor</option><option value="admin">Administrador</option></select>
        <button className="primary-button" disabled={busy}>Enviar invitación</button>
      </form>
    </Panel>
    <Panel title="Equipo">
      <DataTable rows={rows} fields={['nombre','email','rol','activo','creado_en']} action={(row) =>
        <button className="table-action" disabled={busy || row.user_id === userId} onClick={() => toggle(row)}>
          {row.activo ? 'Revocar acceso' : 'Reactivar acceso'}
        </button>} />
    </Panel>
  </>;
}

function Promotions({ userId, notify }) {
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    try { setRows(await unwrap(supabase.from('promociones_web').select('*').order('empieza_en', { ascending: false }))); }
    catch (error) { notify(error.message); }
  };
  useEffect(() => { refresh(); }, []);
  const save = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const payload = {
      titulo: values.get('titulo').trim(), descripcion: values.get('descripcion').trim(),
      codigo: values.get('codigo').trim() || null,
      descuento: values.get('descuento') === '' ? null : Number(values.get('descuento')),
      termina_en: values.get('termina_en') ? new Date(values.get('termina_en')).toISOString() : null,
    };
    setBusy(true);
    try {
      const query = editing ? supabase.from('promociones_web').update(payload).eq('id', editing.id)
        : supabase.from('promociones_web').insert({ ...payload, creado_por: userId });
      await unwrap(query.select('id').single());
      form.reset();
      setEditing(null);
      notify('Promoción guardada.');
      await refresh();
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };
  const toggle = async (row) => {
    setBusy(true);
    try {
      await unwrap(supabase.from('promociones_web').update({ activo: !row.activo }).eq('id', row.id)
        .eq('activo', row.activo).select('id').single());
      notify(row.activo ? 'Promoción archivada.' : 'Promoción reactivada.');
      await refresh();
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };
  const expires = editing?.termina_en ? new Date(editing.termina_en) : null;
  const localExpiration = expires ? new Date(expires.getTime() - expires.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  return <>
    <Panel title={editing ? 'Editar promoción' : 'Nueva promoción'}>
      <form className="editor" key={editing?.id || 'nueva'} onSubmit={save}>
        <label>Título<input name="titulo" defaultValue={editing?.titulo} required /></label>
        <label>Descuento %<input name="descuento" type="number" min="0" max="100" step=".01" defaultValue={editing?.descuento ?? ''} /></label>
        <label>Código<input name="codigo" defaultValue={editing?.codigo ?? ''} /></label>
        <label>Finaliza<input name="termina_en" type="datetime-local" defaultValue={localExpiration} /></label>
        <label className="full">Descripción<textarea name="descripcion" defaultValue={editing?.descripcion ?? ''} /></label>
        <button className="primary-button" disabled={busy}>Guardar promoción</button>
        {editing && <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(null)}>Cancelar edición</button>}
      </form>
    </Panel>
    <Panel title="Promociones">
      <DataTable rows={rows.map((row) => ({ ...row, estado: !row.activo ? 'Archivada'
        : row.termina_en && Date.parse(row.termina_en) < Date.now() ? 'Vencida' : 'Activa' }))}
        fields={['titulo','codigo','descuento','estado']} action={(row) => <>
          <button className="table-action" disabled={busy} onClick={() => setEditing(row)}>Editar</button>{' '}
          <button className="table-action" disabled={busy} onClick={() => toggle(row)}>{row.activo ? 'Archivar' : 'Reactivar'}</button>
        </>} />
    </Panel>
  </>;
}

function ReviewModeration({ notify }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(null);
  useEffect(() => {
    let current = true;
    unwrap(supabase.from('opiniones_web').select('id,nombre_publico,puntuacion,comentario,visible')
      .order('creado_en', { ascending: false }).limit(100))
      .then((reviews) => { if (current) setRows(reviews); })
      .catch((requestError) => { if (current) setError(requestError.message); });
    return () => { current = false; };
  }, []);

  const setVisibility = async (review) => {
    setSaving(review.id);
    setError('');
    try {
      const updated = await unwrap(supabase.from('opiniones_web')
        .update({ visible: !review.visible }).eq('id', review.id).select('id,visible').single());
      setRows((current) => current.map((row) => row.id === updated.id ? { ...row, visible: updated.visible } : row));
      notify(updated.visible ? 'Opinión publicada.' : 'Opinión oculta.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(null);
    }
  };

  return <Panel title="Opiniones de clientes">
    {error && <Alert text={error} />}
    {rows ? <DataTable rows={rows} fields={['nombre_publico', 'puntuacion', 'comentario', 'visible']}
      action={(review) => <button className="table-action" disabled={saving !== null} onClick={() => setVisibility(review)}>
        {review.visible ? 'Ocultar' : 'Publicar'}
      </button>} /> : !error && <p>Cargando opiniones…</p>}
  </Panel>;
}

function Sales({ rows }) { return <DataTable rows={rows} fields={['fecha','total','metodo_pago','estado','vendedor_id']} />; }
function DataTable({ rows, fields, action }) { return rows?.length ? <div className="table-wrap"><table><thead><tr>{fields.map((field) => <th key={field}>{field.replaceAll('_',' ')}</th>)}{action && <th>Acciones</th>}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || row.user_id || index}>{fields.map((field) => <td key={field}>{field.includes('fecha') || field.includes('creado') ? dateTime(row[field]) : typeof row[field] === 'boolean' ? (row[field] ? 'Sí' : 'No') : String(row[field] ?? '—')}</td>)}{action && <td>{action(row)}</td>}</tr>)}</tbody></table></div> : <Empty icon={Package} text="Aún no hay registros." />; }
function Panel({ title, subtitle, action, children }) { return <section className="panel"><header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</header>{children}</section>; }
function Metric({ label, value, warning }) { return <article className={`metric ${warning ? 'warning' : ''}`}><span>{label}</span><b>{value}</b></article>; }
function SectionTitle({ eyebrow, title }) { return <div className="section-title"><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>; }
function Brand({ onClick }) { return <button className="brand" onClick={onClick}><img src="/assets/atipax-mark.png" alt="" /><span>ATIPAX<small>CAFETERÍA</small></span></button>; }
function Empty({ icon: Icon, text }) { return <div className="empty"><Icon /><p>{text}</p></div>; }
function Alert({ text }) { return <div className="alert" role="alert">{text}</div>; }
function Toast({ text, close }) { useEffect(() => { const id = setTimeout(close, 4500); return () => clearTimeout(id); }, [text]); return <div className="toast" role="status"><Check />{text}<button onClick={close}><X /></button></div>; }
function Gate({ title, action }) { return <div className="auth-page"><div className="auth-card"><img src="/assets/atipax-mark.png" alt="Atipax" /><h1>{title}</h1><button className="primary-button" onClick={action}>Continuar</button></div></div>; }
function LoadingScreen() { return <div className="loading-screen"><img src="/assets/atipax-mark.png" alt="" /><span>Cargando Atipax…</span></div>; }
function SkeletonGrid() { return <div className="product-grid">{[1,2,3,4].map((item) => <div className="skeleton" key={item} />)}</div>; }

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
