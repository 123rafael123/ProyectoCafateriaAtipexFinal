import { KioskHelpQueue } from './KioskHelpQueue';
import { withoutAccents } from './lib/displayText.js';
import { assetPath, currentRoute, publicDemo, sitePath } from './lib/sitePaths.js';
import { catalogPhoto } from './lib/catalogPhotos';
import { storeCombos, StoreCategories, StoreFilms, StoreHero, StoreHighlights, StoreOffers, StorePickupGuide } from './StoreHighlights';
import { ProductDetails } from './ProductDetails';
import { loadAvailability } from './lib/sales';
import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BarChart3, Bell, ChefHat, Check, ChevronRight, Coffee, Heart, History, LogIn, LogOut, MapPin, MessageCircle, Monitor, Package, Plus, RefreshCw, Search, ShieldCheck, ShoppingBag, Star, Trash2, Users, X } from 'lucide-react';
import { OrderCart } from './OrderCart.jsx';
import { useOrderAlerts } from './lib/orderAlerts';
import { OrderTracking } from './OrderTracking.jsx';
import { supabase, unwrap } from './lib/supabase.js';
import { adjustCart, cartLimit, cartTotal, dateTime, money, nextOrderStatus, orderStatus } from './lib/format.js';
import './styles.css';

const SaleReceipt = lazy(() => import('./SaleReceipt').then(({ SaleReceipt }) => ({ default: SaleReceipt })));
const SalesReport = lazy(() => import('./SalesReport').then(({ SalesReport }) => ({ default: SalesReport })));
const DeliveryDispatch = lazy(() => import('./StaffMobile').then(({ DeliveryDispatch }) => ({ default: DeliveryDispatch })));
const StaffMobile = lazy(() => import('./StaffMobile').then(({ StaffMobile }) => ({ default: StaffMobile })));
const Pickup = lazy(() => import('./Pickup').then(({ Pickup }) => ({ default: Pickup })));
const AdminCashSummary = lazy(() => import('./AdminCash').then(({ AdminCashSummary }) => ({ default: AdminCashSummary })));
const OrderPayment = lazy(() => import('./AdminCash').then(({ OrderPayment }) => ({ default: OrderPayment })));
const Kiosk = lazy(() => import('./Kiosk').then(({ Kiosk }) => ({ default: Kiosk })));
const PointOfSale = lazy(() => import('./PointOfSale').then(({ PointOfSale }) => ({ default: PointOfSale })));
const CashShifts = lazy(() => import('./Operaciones').then(({ CashShifts }) => ({ default: CashShifts })));
const Ingredients = lazy(() => import('./Operaciones').then(({ Ingredients }) => ({ default: Ingredients })));
const KitchenQueue = lazy(() => import('./KitchenQueue').then(({ KitchenQueue }) => ({ default: KitchenQueue })));
const TablePlan = lazy(() => import('./TablePlan.jsx').then(({ TablePlan }) => ({ default: TablePlan })));
const AuditPanel = lazy(() => import('./AuditPanel.jsx').then(({ AuditPanel }) => ({ default: AuditPanel })));
const ComboEditor = lazy(() => import('./ComboEditor.jsx').then(({ ComboEditor }) => ({ default: ComboEditor })));

const staffRoles = {
  admin: { label: 'Administrador', path: '/admin/resumen' },
  vendedor: { label: 'Vendedor', path: '/vendedor/resumen' },
  mesero: { label: 'Mesero', path: '/mesero' },
  delivery: { label: 'Delivery', path: '/delivery' },
};

const homeForRole = (role) => Object.hasOwn(staffRoles, role) ? staffRoles[role].path : null;
const STORE = {
  name: 'Atipax Cafetería',
  phone: (import.meta.env.VITE_STORE_WHATSAPP || '').replace(/\D/g, ''),
  address: import.meta.env.VITE_STORE_ADDRESS || 'Cochabamba, Bolivia',
  hours: import.meta.env.VITE_STORE_HOURS || '',
};

function CoffeeCup() {
  return <span className="atipax-coffee" aria-hidden="true"><span>♥</span></span>;
}

function App() {
  const [path, setPath] = useState(currentRoute);
  const [transitionPath, setTransitionPath] = useState(null);
  const changePage = (nextPath) => {
    if (nextPath !== path && !matchMedia('(prefers-reduced-motion: reduce)').matches) setTransitionPath(nextPath);
    setPath(nextPath);
  };
  useEffect(() => {
    const update = () => changePage(currentRoute());
    addEventListener('popstate', update);
    return () => removeEventListener('popstate', update);
  }, [path]);
  const go = (next) => {
    if (next !== path || location.hash || location.search) history.pushState({}, '', sitePath(next));
    changePage(currentRoute());
    scrollTo({ top: 0, behavior: 'instant' });
  };
  return <>
    <Suspense fallback={<LoadingScreen />}><RoutedPage path={path} go={go} /></Suspense>
    {transitionPath === path && <div key={path} className="atipax-route-transition" aria-hidden="true"
      onAnimationEnd={(event) => { if (event.target === event.currentTarget) setTransitionPath(null); }}><CoffeeCup /></div>}
  </>;
}

function RoutedPage({ path, go }) {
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
  if (path === '/kiosco' || path === '/kiosco/') return <Kiosk />;
  if (path === '/pedido' && (!publicDemo || new URLSearchParams(location.search).get('demo') === '1')) {
    return <OrderTracking demo={publicDemo} />;
  }
  if (publicDemo && path !== '/') return <Gate title="Versión de demostración" action={() => go('/')} />;
  if (path === '/turnos' || path === '/turnos/') return <Pickup />;
  if (path === '/activar-cuenta') return ready ? <ActivateAccount go={go} session={session} /> : <LoadingScreen />;
  if (path === '/login') return <Login go={go} />;
  if (/^\/(admin|vendedor|mesero|delivery)(\/|$)/.test(path)) {
    if (!ready) return <LoadingScreen />;
    if (userId && profileResult?.userId !== userId) return <LoadingScreen />;
    if (userId && profileResult?.error) return <Gate title="No pudimos cargar tu perfil" action={() => go('/login')} />;
    const profile = userId && profileResult?.profile;
    if (!session) return <Gate title="Inicia sesión para continuar" action={() => go('/login')} />;
    const roleHome = profile?.activo && homeForRole(profile.rol);
    if (!roleHome) return <Gate title="Tu cuenta no tiene un perfil activo" action={() => go('/login')} />;
    const rolePath = roleHome.split('/')[1];
    const requestedRole = path.split('/')[1];
    if (requestedRole !== rolePath && !(rolePath === 'admin' && requestedRole === 'vendedor')) {
      return <Gate title="Abre el panel de tu cuenta" action={() => go(roleHome)} />;
    }
    if (rolePath === 'mesero' || rolePath === 'delivery') {
      return <StaffMobile key={userId} profile={profile} onLogout={async () => {
        await supabase.auth.signOut(); go('/login');
      }} />;
    }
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

function searchable(value) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function Storefront({ go }) {
  const follow = (destination) => (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(destination);
  };
  const storeMain = useRef(null);
  const [savedIds, setSavedIds] = useState(() => {
    const saved = readOrderStorage('atipax-favorites-v1', []);
    return new Set(Array.isArray(saved) ? saved : []);
  });
  const [savedOnly, setSavedOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState('recommended');
  useEffect(() => { writeOrderStorage('atipax-favorites-v1', [...savedIds]); }, [savedIds]);
  const toggleSaved = (id) => setSavedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const [detail, setDetail] = useState(null);
  const [combo, setCombo] = useState(null);
  const [editingLine, setEditingLine] = useState(null);
  const [detailFromCart, setDetailFromCart] = useState(false);
  const inCart = (id) => cart.filter((item) => item.id === id).reduce((sum, item) => sum + item.cantidad, 0);
  const [products, setProducts] = useState([]), [promos, setPromos] = useState([]), [reviews, setReviews] = useState([]);
  const [comboRows, setComboRows] = useState(null);
  const [cart, setCart] = useState(() => {
    const saved = readOrderStorage('atipax-cart-v1', []);
    return Array.isArray(saved) ? saved.filter((item) => item?.id && Number.isInteger(item.cantidad) && item.cantidad > 0) : [];
  });
  const [lastOrder, setLastOrder] = useState(() => readOrderStorage('atipax-order-v1', null));
  useEffect(() => { writeOrderStorage('atipax-cart-v1', cart); }, [cart]);
  useEffect(() => { writeOrderStorage('atipax-order-v1', lastOrder); }, [lastOrder]);
  const [category, setCategory] = useState('Todos'), [query, setQuery] = useState(''), [cartOpen, setCartOpen] = useState(false), [loading, setLoading] = useState(true), [notice, setNotice] = useState('');
  const [catalogError, setCatalogError] = useState(false);
  const catalogRequest = useRef(0);
  const load = async () => {
    const request = ++catalogRequest.current;
    setCatalogError(false);
    setLoading(true);
    try {
      if (!supabase) throw new Error('Supabase no disponible');
      const [items, categories, availability] = await Promise.all([
        unwrap(supabase.from('productos').select('*').eq('activo', true).order('destacado', { ascending: false })),
        unwrap(supabase.from('categorias').select('id,nombre').eq('activo', true)),
        loadAvailability(),
      ]);
      if (request !== catalogRequest.current) return;
      setCart((saved) => {
        const currentProducts = new Map(items.map((item) => [item.id, item]));
        return saved.reduce((valid, line) => {
          const product = currentProducts.get(line.id);
          if (!product) return valid;
          const extras = (line.extras || []).map(({ id }) => (product.extras_web || []).find((extra) => extra.id === id));
          if (extras.some((extra) => !extra && !(line.extras || []).some((old) => old.id && old.unidades === 0 && !product.extras_web?.some((option) => option.id === old.id)))) return valid;
          const restored = extras.filter(Boolean);
          for (const option of product.extras_web || []) {
            if (option.seccion && option.predeterminado && !restored.some((current) => current.grupo === option.grupo)) restored.push(option);
          }
          const precio = Number(product.precio) + restored.reduce((sum, extra) => sum + Number(extra.precio), 0);
          return adjustCart(valid, { ...product, precio, extras: restored, lineId: restored.length ? JSON.stringify([product.id, restored.map(({ id }) => id).sort()]) : line.lineId }, line.cantidad);
        }, []);
      });
      const names = Object.fromEntries(categories.map((item) => [item.id, item.nombre]));
      setProducts(items.map((item) => ({ ...item, imagen_url: assetPath(catalogPhoto(item)), exhaustedOptions: availability.get(item.id), categoria: names[item.categoria_id] || 'Cafetería' })));
    } catch {
      if (request === catalogRequest.current) setCatalogError(true);
    } finally {
      if (request === catalogRequest.current) setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (loading || catalogError || !supabase) return;
    let active = true;
    const update = async (query, setData) => {
      const { data, error } = await query;
      if (active && !error) setData(data ?? []);
    };
    const now = new Date().toISOString();
    update(supabase.from('opiniones_web').select('id,nombre_publico,puntuacion,comentario,creado_en')
      .eq('visible', true).order('creado_en', { ascending: false }).limit(6), setReviews);
    update(supabase.from('promociones_web').select('*').eq('activo', true)
      .lte('empieza_en', now).or('termina_en.is.null,termina_en.gt.' + now).order('creado_en', { ascending: false }), setPromos);
    update(supabase.from('combos_web').select('*').eq('activo', true).order('prioridad', { ascending: false }), setComboRows);
    return () => { active = false; };
  }, [loading, catalogError]);


  const categories = ['Todos', ...new Set(products.map((item) => item.categoria))];
  const selectCategory = (name) => { setCategory(name); setQuery(''); setSavedOnly(false); };
  const combos = storeCombos(products, inCart, comboRows);
  const companion = detail && !editingLine && !combo && !detailFromCart && combos
    .find(({ entries }) => entries.some(({ id }) => id === detail.id))?.entries.find((entry) => entry.id !== detail.id && cartLimit(entry) > 0);
  const searchTerms = searchable(query).split(/\s+/);
  const savedCount = products.filter(({ id }) => savedIds.has(id)).length;
  const filtered = products.filter((item) => {
    if (savedOnly && !savedIds.has(item.id)) return false;
    if (category !== 'Todos' && item.categoria !== category) return false;
    const text = searchable(`${item.nombre} ${item.descripcion || ''}`);
    return searchTerms.every((term) => text.includes(term));
  });
  if (sortOrder !== 'recommended') {
    filtered.sort((left, right) => sortOrder === 'name'
      ? left.nombre.localeCompare(right.nombre, 'es')
      : (Number(left.precio) - Number(right.precio)) * (sortOrder === 'high' ? -1 : 1));
  }
  useEffect(() => {
    if (loading || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add('atipax-in-view');
        observer.unobserve(target);
      }
    }, { threshold: 0.12 });
    const targets = [
      '.atipax-section-heading', '.atipax-shortcuts a', '.atipax-combo', '.atipax-promo',
      '.product-card', '.atipax-pickup-copy li', '.atipax-film', '.atipax-gallery-grid figure',
      '#nosotros > div', '#ubicacion > div', '.review-grid > *',
    ];
    storeMain.current.querySelectorAll(targets.join(','))
      .forEach((target) => {
        if (!target.classList.contains('atipax-in-view')) observer.observe(target);
      });
    return () => observer.disconnect();
  }, [loading, category, query, savedOnly, sortOrder, savedCount]);

  const toggleSavedFilter = () => {
    selectCategory('Todos');
    setSavedOnly(!savedOnly);
  };
  const renderProduct = (product) => <ProductCard key={product.id} product={product}
    add={() => product.extras_web?.length ? setDetail(product) : add(product)}
    show={() => setDetail(product)} inCart={inCart(product.id)}
    saved={savedIds.has(product.id)} toggleSaved={() => toggleSaved(product.id)} />;
  const quantity = cart.reduce((sum, item) => sum + item.cantidad, 0);
  const add = (product) => {
    if (inCart(product.id) >= cartLimit(product)) return;
    setCart((current) => adjustCart(current, product, 1));
    setNotice(`${withoutAccents(product.nombre)} se agrego al pedido.`);
  };
  const changeQty = (product, delta) => setCart((current) => adjustCart(current, product, delta));
  const closeDetail = () => {
    setCombo(null);
    setDetail(null);
    if (editingLine || detailFromCart) setCartOpen(true);
    setDetailFromCart(false);
    setEditingLine(null);
  };
  const editLine = (line) => {
    const product = products.find((row) => row.id === line.id);
    if (!product) return;
    setCartOpen(false);
    setEditingLine(line);
    setDetail(product);
  };
  const addCombo = (title, entries) => {
    if (entries.some((entry) => inCart(entry.id) >= cartLimit(entry))) return;
    setCart((current) => entries.reduce((items, entry) => adjustCart(items, entry, 1), current));
    setNotice(title + ' se agrego al pedido.');
    setCartOpen(true);
  };
  const saveDetail = (product) => {
    if (combo) {
      const selected = [...combo.selected, product];
      const next = combo.products[selected.length];
      if (next) {
        setCombo({ ...combo, selected });
        setDetail(next);
        return;
      }
      addCombo(combo.title, selected);
    } else if (editingLine) {
      setCart((current) => {
        const withoutEdited = current.filter((item) => (item.lineId || item.id) !== (editingLine.lineId || editingLine.id));
        return adjustCart(withoutEdited, product, editingLine.cantidad);
      });
    } else {
      add(product);
    }
    closeDetail();
  };
  return <div className="site-shell">
    {publicDemo && <p role="note" className="status-card">Demostracion de Atipax · Los pedidos y pagos reales estan deshabilitados. <a href={sitePath('/kiosco/')} onClick={follow('/kiosco/')}>Abrir kiosco</a></p>}
    <header className="site-header">
      <Brand storefront onClick={() => go('/')} />
      <nav aria-label="Navegacion principal">
        <a href="#menu" onClick={() => selectCategory('Todos')}>Menu</a>
        <a href="#promos">Promos y combos</a>
        <a href="#nosotros">Nosotros</a>
        <a href="#ubicacion">Ubicacion</a>
      </nav>
      <div className="header-actions">
        <button className="ghost-button" onClick={() => go('/login')}><LogIn /> Equipo</button>
        <button className="cart-button" aria-haspopup="dialog" onClick={() => setCartOpen(true)} aria-label={`Abrir pedido con ${quantity} productos`}>
          <ShoppingBag aria-hidden="true" /><span className="atipax-cart-label">Mi pedido</span><span key={quantity} className={quantity ? 'atipax-cart-count' : undefined}>{quantity}</span>
        </button>
      </div>
    </header>
    <main ref={storeMain}>
    <StoreHero combos={combos} addCombo={addCombo} onCategory={selectCategory} />
    <StoreCategories categories={categories} onCategory={selectCategory} />
    <StoreOffers promotions={promos} combos={combos} addCombo={addCombo} loading={loading} onOpenKiosk={follow('/kiosco/')}
      startCombo={(title, entries) => { setCombo({ title, products: entries, selected: [] }); setDetail(entries[0]); }} />
    <StoreHighlights products={products} renderProduct={renderProduct} />
    {notice && <Toast text={withoutAccents(notice)} close={() => setNotice('')} />}
    <section id="menu" className="content-section menu-section">
      <header className="atipax-section-heading"><h2>La carta de Atipax</h2></header>
      <div className="menu-tools atipax-menu-tools">
        <div className="atipax-menu-search">
          <label className="search-box"><Search aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar en la carta" placeholder="Buscar cafe, postre…" />
          </label>
          <button type="button" className="atipax-saved-filter" aria-pressed={savedOnly} onClick={toggleSavedFilter}>
            <Heart aria-hidden="true" /> Mis favoritos {savedCount > 0 && <span>{savedCount}</span>}
          </button>
        </div>
        <div className="chips" role="group" aria-label="Filtrar por categoria">{categories.map((name) =>
          <button type="button" className={category === name ? 'active' : ''} aria-pressed={category === name}
            onClick={() => setCategory(name)} key={name}>{withoutAccents(name)}</button>)}</div>
      </div>
      {loading ? <div><div className="atipax-catalog-loading" role="status"><CoffeeCup /> Cargando la carta…</div><SkeletonGrid /></div> : catalogError
        ? <div className="atipax-catalog-error">
          <p role="alert">No pudimos cargar la carta. {quantity > 0 && 'Tu pedido sigue guardado.'}</p>
          <button type="button" className="secondary-button" onClick={load}><RefreshCw aria-hidden="true" /> Reintentar</button>
        </div> : <>
        <div className="atipax-menu-results">
          <p className="atipax-menu-count" role="status">{filtered.length} {filtered.length === 1 ? 'producto' : 'productos'}</p>
          <label>Ordenar <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
            <option value="recommended">Orden de la carta</option>
            <option value="low">Menor precio</option>
            <option value="high">Mayor precio</option>
            <option value="name">Nombre (A–Z)</option>
          </select></label>
        </div>
        {filtered.length ? <div className="product-grid">{filtered.map(renderProduct)}</div>
          : savedOnly && !savedCount
            ? <Empty icon={Heart} text="Toca el corazon de un producto para guardarlo aqui." />
            : <Empty icon={Coffee} text="No encontramos productos con ese filtro." />}
      </>}
    </section>
    {!publicDemo && <StorePickupGuide address={STORE.address} />}
    <StoreFilms />
    <section id="nosotros" className="story-section"><img src={sitePath('/assets/ambiente.jpg')} alt="Ambiente interior de Atipax Cafeteria" loading="lazy" decoding="async" /><div><span className="eyebrow">NUESTRA CASA</span><h2>Los mejores momentos no tienen prisa.</h2><p>En Atipax creemos que un buen cafe cambia el ritmo del dia. Ven por tu favorito, quedate por el momento.</p><div className="facts"><span>{STORE.hours}</span><span>{STORE.address}</span></div></div></section>
    <section id="ubicacion" className="content-section location"><div><SectionTitle eyebrow="TE ESPERAMOS" title="Encuentranos" /><p>{STORE.address}{STORE.hours && ` · ${STORE.hours}`}</p>{STORE.phone && <a className="secondary-button" href={`https://wa.me/${STORE.phone}`} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>}</div><div className="map-card"><MapPin /><b>{STORE.name}</b><span>{STORE.address}</span></div></section>
    <section className="content-section reviews"><SectionTitle eyebrow="VOCES DE NUESTRA COMUNIDAD" title="Lo que dicen nuestros clientes" /><div className="review-grid">{reviews.map((review) => <article key={review.id}><div className="stars">{'★'.repeat(review.puntuacion)}</div><p>“{withoutAccents(review.comentario)}”</p><b>{review.nombre_publico}</b></article>)}<ReviewForm notify={setNotice} /></div></section>
  </main><footer><Brand storefront onClick={() => go('/')} /><span>© 2026 Atipax Cafeteria</span><a href={sitePath('/login')} onClick={follow('/login')}>Acceso del equipo</a></footer>
    {detail && <ProductDetails key={detail.id} product={detail} editing={editingLine} combo={combo} remaining={cartLimit(detail) - inCart(detail.id) + (editingLine?.cantidad || 0)}
      companion={companion} showCompanion={setDetail} close={closeDetail} add={saveDetail} />}
    {lastOrder?.code && <section className="last-order" aria-label="Ultimo pedido registrado">
      <Check aria-hidden="true" /><div><b>Ultimo pedido registrado</b><p>Codigo <strong>{lastOrder.code}</strong> · {money(lastOrder.total)}</p>
        {lastOrder.token && <a className="secondary-button" href={sitePath(`/pedido#${lastOrder.token}`)} onClick={follow(`/pedido#${lastOrder.token}`)}>Seguir mi pedido</a>}</div>
    </section>}
    {quantity > 0 && <button className="mobile-order-button" type="button" aria-haspopup="dialog" onClick={() => setCartOpen(true)}>
      <span className="mobile-order-icon"><ShoppingBag aria-hidden="true" /></span>
      <span className="mobile-order-copy">Ver mi pedido<small>{quantity} {quantity === 1 ? 'producto' : 'productos'}</small></span>
      <strong>{money(cartTotal(cart))}</strong><ChevronRight aria-hidden="true" />
    </button>}
    <OrderCart open={cartOpen} items={cart} demo={publicDemo}
      suggestions={products.filter((product) => !inCart(product.id) && cartLimit(product) > 0 && ['Postres','Cafés'].includes(product.categoria)).slice(0, 2)}
      onSuggest={(product) => {
        if (product.extras_web?.length) {
          setCartOpen(false);
          setDetail(product);
          setDetailFromCart(true);
        } else add(product);
      }} ready={!loading && !catalogError && products.length > 0} onClose={() => setCartOpen(false)}
      onBrowse={() => { setCartOpen(false); requestAnimationFrame(() => document.getElementById('menu')?.scrollIntoView()); }}
      onChangeQuantity={changeQty} onEdit={editLine} onOrderPlaced={(receipt) => { setLastOrder(receipt); setCart([]); }} />
  </div>;
}

function ProductCard({ product, add, show, inCart, saved, toggleSaved }) {
  const [brokenImage, setBrokenImage] = useState(null);
  const soldOut = cartLimit(product) === 0;
  const atLimit = inCart >= cartLimit(product);
  return <article className="product-card">
    <button type="button" className="product-image product-image-link" onClick={show} aria-label={`Ver informacion de ${withoutAccents(product.nombre)}`}>
      {product.imagen_url && brokenImage !== product.imagen_url &&
        <img src={product.imagen_url} alt={withoutAccents(product.nombre)} loading="lazy" decoding="async"
          onError={() => setBrokenImage(product.imagen_url)} />}
      <span>{withoutAccents(product.categoria)}</span>
    </button>
    <button className="atipax-save-product" type="button" onClick={toggleSaved} aria-pressed={saved}
      aria-label={`Favorito: ${withoutAccents(product.nombre)}`} title={saved ? 'Quitar de favoritos' : 'Guardar en favoritos'}>
      <Heart aria-hidden="true" />
    </button>
    <div className="product-body">
      <h3>{withoutAccents(product.nombre)}</h3>
      {product.descripcion && <p>{withoutAccents(product.descripcion)}</p>}
      <div><b>{money(product.precio)}</b><button disabled={atLimit} onClick={() => add(product)}>
        {soldOut ? 'Agotado' : atLimit ? 'Limite alcanzado' : <><Plus aria-hidden="true" /> Agregar</>}
      </button></div>
    </div>
  </article>;
}

function ReviewForm({ notify }) { const submit = async (event) => { event.preventDefault(); if (!supabase) return notify('Supabase no esta configurado.'); const formElement = event.currentTarget; const form = new FormData(formElement); const { data } = await supabase.auth.getSession(); const { error } = await supabase.from('opiniones_web').insert({ user_id: data.session?.user.id || null, nombre_publico: form.get('nombre'), puntuacion: Number(form.get('puntuacion')), comentario: form.get('comentario'), visible: false }); notify(error ? error.message : '¡Gracias! Tu comentario quedo pendiente de revision.'); if (!error) formElement.reset(); }; return <form className="review-form" onSubmit={submit}><MessageCircle /><h3>Cuentanos tu experiencia</h3><input name="nombre" required placeholder="Tu nombre" /><select name="puntuacion" defaultValue="5"><option value="5">★★★★★ Excelente</option><option value="4">★★★★ Muy bueno</option><option value="3">★★★ Bueno</option><option value="2">★★ Regular</option><option value="1">★ Por mejorar</option></select><textarea name="comentario" minLength="3" maxLength="1000" required placeholder="¿Que te parecio tu visita?" /><button className="primary-button">Enviar opinion</button></form>; }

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
        redirectTo: new URL(sitePath('/activar-cuenta'), location.origin).href,
      });
      if (recoveryError) throw recoveryError;
      setRecoveryNotice('Si el correo está registrado, recibirás un enlace para crear tu contraseña. Ábrelo en este equipo.');
    } catch (recoveryError) {
      setError(recoveryError.message);
    } finally { setSending(false); }
  };
  const submit = async (event) => { event.preventDefault(); if (!supabase) return setError('Configura las variables de Supabase.'); setSending(true); setError(''); const form = new FormData(event.currentTarget); const { data, error: authError } = await supabase.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') }); if (authError) { setSending(false); return setError(authError.message); } const { data: userProfile } = await supabase.from('perfiles_web').select('*').eq('user_id', data.user.id).maybeSingle(); if (!userProfile?.activo || !homeForRole(userProfile.rol)) { await supabase.auth.signOut(); setSending(false); return setError('Tu usuario no tiene un perfil activo.'); } await supabase.rpc('web_registrar_auditoria', { p_accion: 'inicio_sesion', p_entidad: 'sesion', p_detalle: { canal: 'web' } }); go(homeForRole(userProfile.rol)); };
  return <div className="auth-page"><button className="back-button" onClick={() => go('/')}>Volver a la tienda</button><form className="auth-card" onSubmit={recovering ? requestRecovery : submit}><img src={sitePath('/assets/atipax-mark.png')} alt="Atipax" /><span className="eyebrow">ACCESO PARA EL EQUIPO</span><h1>{recovering ? 'Crear una contraseña' : 'Bienvenido'}</h1><p>{recovering ? 'Pide un enlace nuevo para activar o recuperar tu acceso.' : 'Ingresa con tu cuenta del equipo.'}</p><label>Correo<input name="email" type="email" required autoComplete="username" /></label>{!recovering && <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>}{error && <Alert text={error} />}<button className="primary-button wide" disabled={sending}>{sending ? 'Cargando…' : recovering ? 'Enviar enlace' : 'Iniciar sesión'}</button>{recoveryNotice && <p role="status">{recoveryNotice}</p>}<button className="ghost-button" type="button" disabled={sending} onClick={() => { setRecovering(!recovering); setError(''); setRecoveryNotice(''); }}>{recovering ? 'Volver a iniciar sesión' : 'Crear o recuperar mi contraseña'}</button></form></div>;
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
    <img src={sitePath('/assets/atipax-mark.png')} alt="Atipax" />
    <h1>Elige tu contraseña</h1>
    <label>Contraseña nueva<input name="password" type="password" required minLength="10" autoComplete="new-password" /></label>
    <label>Repite la contraseña<input name="confirm" type="password" required minLength="10" autoComplete="new-password" /></label>
    {error && <Alert text={error} />}
    <button className="primary-button wide" disabled={sending}>{sending ? 'Guardando…' : 'Guardar contraseña'}</button>
  </form></div>;
}

const awaitingCash = ({ estado, pagado_en }) => estado === 'recibido' && !pagado_en;

function PrivateArea({ path, go, session, profile }) {
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [products, setProducts] = useState([]), [orders, setOrders] = useState([]), [sales, setSales] = useState([]), [staff, setStaff] = useState([]), [loading, setLoading] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const admin = profile?.rol === 'admin', tab = path.split('/')[2] || 'resumen';
  const pendingOnly = path.endsWith('/pedidos/pendientes');
  const cashAlerts = useOrderAlerts(orders, awaitingCash);
  const navigation = admin ? [['resumen','Resumen',BarChart3],['pedidos','Pedidos',Bell],['cocina','Cocina',ChefHat],['mesas','Mesas',MapPin],['venta','Nueva venta',ShoppingBag],['caja','Turnos de caja',History],['inventario','Inventario',Package],['ingredientes','Ingredientes',Coffee],['usuarios','Equipo',Users],['promociones','Promociones',Star],['opiniones','Opiniones',MessageCircle],['historial','Historial',History],['auditoria','Auditoría',ShieldCheck]] : [['resumen','Resumen',BarChart3],['pedidos','Pedidos',Bell],['cocina','Cocina',ChefHat],['mesas','Mesas',MapPin],['venta','Nueva venta',ShoppingBag],['caja','Turnos de caja',History],['inventario','Inventario',Package],['historial','Historial',History]];
  const load = async () => { if (!supabase || !profile) return; setLoading(true); setError(''); try { const [productRows, orderRows, saleRows, staffRows, availability] = await Promise.all([unwrap(supabase.from('productos').select('*').order('nombre')), unwrap(supabase.from('pedidos').select('*').order('created_at', { ascending: false }).limit(100)), admin ? [] : unwrap(supabase.from('ventas').select('*').order('fecha', { ascending: false }).limit(100)), admin ? unwrap(supabase.from('perfiles_web').select('*').order('creado_en', { ascending: false })) : [], loadAvailability()]); setProducts(productRows.map((product) => ({ ...product, exhaustedOptions: availability.get(product.id) }))); setOrders(orderRows); setSales(saleRows); setStaff(staffRows); } catch (requestError) { setError(requestError.message); } finally { setLoading(false); } };
  const refresh = () => { setHistoryRefresh((value) => value + 1); return load(); };
  useEffect(() => { load(); }, [profile, tab]);
  useEffect(() => { if (!supabase) return; const channel = supabase.channel('operacion-atipax').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, refresh).subscribe(); return () => supabase.removeChannel(channel); }, [profile]);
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
    if (!updateError) await refresh();
  };
  const salesTotal = sales.filter((sale) => sale.estado !== 'anulada').reduce((sum, sale) => sum + Number(sale.total || 0), 0), lowStock = products.filter((product) => Number(product.stock) <= Number(product.stock_minimo || 0));
  return <div className="dashboard"><aside className="sidebar"><Brand onClick={() => go('/')} /><div className="user-card"><b>{profile.nombre || session.user.email}</b><span>{admin ? 'Propietario' : 'Vendedor'}</span></div><nav aria-label="Panel del equipo">{navigation.map(([name,label,Icon]) => <button className={tab === name ? 'active' : ''} onClick={() => navTo(name)} key={name} aria-label={label} title={label} aria-current={tab === name ? 'page' : undefined}><Icon aria-hidden="true" /> <span>{label}</span></button>)}</nav><button className="logout" onClick={logout} aria-label="Cerrar sesión"><LogOut /> <span>Cerrar sesión</span></button></aside><main className="dashboard-main"><header className="dashboard-head">
      <div><span className="eyebrow">{admin ? 'CENTRO DE CONTROL' : 'PUNTO DE VENTA'}</span>
        <h1>{navigation.find(([name]) => name === tab)?.[1]}</h1>
      </div>
      <div className="dashboard-head-actions">
        <a className="primary-button" href={sitePath('/kiosco')} target="_blank" rel="noopener noreferrer">
          <Monitor aria-hidden="true" /> Abrir kiosco
        </a>
        <button className="secondary-button" onClick={refresh} aria-label="Actualizar">
          <RefreshCw aria-hidden="true" className={loading ? 'spin' : ''} /> Actualizar
        </button>
      </div>
    </header>{error && <Alert text={error} />}{notice && <Toast text={notice} close={() => setNotice('')} />}
    <Suspense fallback={<p role="status">Cargando seccion…</p>}>
    {['resumen', 'pedidos', 'caja'].includes(tab) && <KioskHelpQueue />}
    {tab === 'resumen' && <>
      <Panel title="Pantallas del local">
        <div className="dashboard-screen-links">
          <a className="secondary-button" href={sitePath('/turnos')} target="_blank" rel="noopener noreferrer">Abrir pantalla de retiro</a>
        </div>
      </Panel>
      {admin && <AdminCashSummary refresh={historyRefresh} openSales={() => navTo('historial')} openPending={() => navTo('pedidos/pendientes')} />}
      <div className="metric-grid">{!admin && <Metric label="Ventas acumuladas" value={money(salesTotal)} />}<Metric label="Pedidos activos" value={orders.filter((order) => !['entregado','cancelado'].includes(order.estado)).length} /><Metric label="Productos" value={products.length} /><Metric label="Stock bajo" value={lowStock.length} warning={lowStock.length > 0} /></div><Panel title="Pedidos recientes"><Orders rows={orders.slice(0, 8)} update={completeOrder} onPaid={refresh} /></Panel></>}
    {tab === 'pedidos' && <Panel title={pendingOnly ? 'Pedidos pendientes de cobro' : 'Gestión de pedidos'}
      action={<button className="secondary-button" onClick={() => navTo(pendingOnly ? 'pedidos' : 'pedidos/pendientes')}>
        <ShoppingBag aria-hidden="true" /> {pendingOnly ? 'Ver pedidos recientes' : 'Ver pendientes de cobro'}
      </button>}>
      {pendingOnly ? <PendingOrders refresh={historyRefresh} onPaid={refresh} />
        : <Orders rows={orders} update={completeOrder} onPaid={refresh} onDispatched={load} />}
      <button className="secondary-button" type="button" aria-pressed={cashAlerts.enabled} onClick={cashAlerts.toggle}><Bell aria-hidden="true" /> {cashAlerts.enabled ? 'Avisos de caja activados' : 'Activar avisos de caja'}</button>
      {cashAlerts.status && <p role="status">{cashAlerts.status}</p>}
    </Panel>}
    {tab === 'cocina' && <KitchenQueue update={completeOrder} renderDetail={(order) => <OrderDetails order={order} />} />}
    {tab === 'venta' && <PointOfSale products={products} done={() => { setNotice('Venta registrada correctamente.'); load(); }} />}
    {tab === 'inventario' && <Inventory products={products} admin={admin} done={load} notify={setNotice} />}
    {tab === 'ingredientes' && admin && <Ingredients products={products} />}
    {tab === 'caja' && <CashShifts userId={session.user.id} staff={staff} revision={historyRefresh} />}
    {tab === 'mesas' && <TablesView admin={admin} update={completeOrder} />}
    {tab === 'historial' && <OperationsHistory admin={admin} update={completeOrder} refresh={historyRefresh} onPaid={refresh} />}
    {tab === 'usuarios' && admin && <Staff userId={session.user.id} rows={staff} done={load} notify={setNotice} />}
    {tab === 'promociones' && admin && <><Promotions userId={session.user.id} notify={setNotice} /><ComboEditor products={products} notify={setNotice} /></>}
    {tab === 'opiniones' && admin && <ReviewModeration notify={setNotice} />}
    {tab === 'auditoria' && admin && <AuditPanel staff={staff} dashboardRefresh={historyRefresh} />}
    </Suspense>
  </main></div>;
}

const historySources = {
  ventas: { table: 'ventas', date: 'fecha', label: 'Ventas', Icon: BarChart3 },
  pedidos: { table: 'pedidos', date: 'created_at', label: 'Pedidos', Icon: ShoppingBag },
  movimientos: { table: 'auditoria_web', date: 'creado_en', label: 'Cambios y movimientos', Icon: History },
};

function OperationsHistory({ admin, update, refresh, onPaid }) {
  const [type, setType] = useState('ventas');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const source = historySources[type];
  const showSalesReport = admin && type === 'ventas';
  useEffect(() => {
    if (showSalesReport) return;
    let active = true;
    const start = page * 25;
    unwrap(supabase.from(source.table).select('*')
      .order(source.date, { ascending: false }).order('id', { ascending: false }).range(start, start + 25))
      .then((rows) => { if (active) setResult({ type, page, refresh, rows }); })
      .catch((error) => { if (active) setResult({ type, page, refresh, error: error.message }); });
    return () => { active = false; };
  }, [source, type, page, showSalesReport, refresh]);
  const current = result?.type === type && result.page === page && result.refresh === refresh ? result : null;
  const rows = current?.rows?.slice(0, 25);
  return <Panel title="Historial de operaciones">
    <div className="chips history-tabs" aria-label="Tipo de historial">
      {Object.entries(historySources).filter(([id]) => admin || id !== 'movimientos').map(([id, { Icon, label }]) =>
        <button key={id} className={type === id ? 'active' : ''} aria-pressed={type === id}
          onClick={() => { setType(id); setPage(0); }}><Icon aria-hidden="true" />{label}</button>)}
    </div>
    {admin && <div hidden={!showSalesReport}><SalesReport refresh={refresh} /></div>}
    {!showSalesReport && <>
    {!current && <p role="status">Cargando historial…</p>}
    {current?.error && <Alert text={current.error} />}
    {rows && (type === 'ventas' ? <Sales rows={rows} /> : type === 'pedidos'
      ? <Orders rows={rows} update={update} onPaid={onPaid} />
      : <DataTable rows={rows.map(({ detalle, ...row }) => ({
        ...row, cambio: detalle?.antes != null && detalle?.despues != null
          ? `${detalle.antes} → ${detalle.despues}` : '—',
      }))} fields={['creado_en','accion','entidad','entidad_id','cambio']} />)}
    <div className="chips" aria-label="Páginas del historial">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page + 1}</span>
      <button disabled={(current?.rows?.length || 0) <= 25} onClick={() => setPage(page + 1)}>Siguiente</button>
    </div>
    </>}
  </Panel>;
}

function TablesView({ admin, update }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const [rows, tableResponse, accountResponse] = await Promise.all([
        unwrap(supabase.from('pedidos').select('*').eq('tipo_entrega', 'mesa')
          .in('estado', ['recibido', 'preparando', 'listo']).order('created_at')),
        supabase.from('mesas_web').select('*').order('numero'),
        supabase.rpc('web_cuentas_mesa_abiertas'),
      ]);
      if (tableResponse.error?.code === 'PGRST205') {
        setResult({ rows, tables: [], awaitingMigration: true });
        return;
      }
      setResult({ rows, tables: await unwrap(tableResponse), accounts: accountResponse.error?.code === 'PGRST202' ? [] : await unwrap(accountResponse) });
    } catch (error) { setResult({ error: error.message }); }
  };
  useEffect(() => {
    load();
    const timer = setInterval(load, 12000);
    return () => clearInterval(timer);
  }, []);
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
    {tables.length > 0 && <TablePlan tables={tables} groups={groups} accounts={result.accounts} onInspect={load} />}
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
      const openAccount = result?.accounts?.some(({ mesas }) => mesas.includes(table?.numero));
      return <section className="panel" key={table?.numero ?? 'unassigned'}>
        <h3>{table ? `Mesa ${table.numero}` : 'Sin mesa asignada'}</h3>
        {table && <p>{!table.activa ? 'Desactivada' : table.ocupada_desde || rows.length || openAccount ? 'Ocupada' : 'Libre'} · {table.capacidad} personas</p>}
        {table?.activa && <button className="secondary-button" disabled={busy || Boolean(openAccount)}
          onClick={() => change(supabase.rpc('web_ocupar_mesa', { p_mesa: table.numero, p_ocupada: !table.ocupada_desde }))}>
          {table.ocupada_desde ? 'Liberar mesa' : 'Marcar mesa ocupada'}
        </button>}
        {admin && table && <button className="secondary-button" disabled={busy || Boolean(openAccount) || (!!rows.length && table.activa) || Boolean(table.ocupada_desde)}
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

function PendingOrders({ refresh, onPaid }) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const start = page * 25;
    unwrap(supabase.from('web_pedidos_pendientes_cobro').select('*')
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(start, start + 25).abortSignal(controller.signal))
      .then((rows) => {
        if (controller.signal.aborted) return;
        if (!rows.length && page) setPage(page - 1);
        else setResult({ page, refresh, rows });
      })
      .catch((error) => { if (!controller.signal.aborted) setResult({ page, refresh, error: error.message }); });
    return () => controller.abort();
  }, [page, refresh]);
  const current = result?.page === page && result.refresh === refresh ? result : null;
  if (!current) return <p role="status">Cargando pedidos pendientes…</p>;
  if (current.error) return <Alert text={current.error} />;
  return <>
    <Orders rows={current.rows.slice(0, 25)} onPaid={onPaid} paymentOnly />
    {(page > 0 || current.rows.length > 25) && <div className="chips" aria-label="Páginas de pedidos pendientes">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button><span>Página {page + 1}</span>
      <button disabled={current.rows.length <= 25} onClick={() => setPage(page + 1)}>Siguiente</button>
    </div>}
  </>;
}

function Orders({ rows, update, onPaid, onDispatched, paymentOnly }) {
  const [search, setSearch] = useState('');
  const [paidLocally, setPaidLocally] = useState({});
  const filtered = rows.filter((order) => String(order.codigo || order.id).toLowerCase().includes(search.trim().replace(/^#/, '').toLowerCase()));
  if (!rows.length) return <Empty icon={Bell} text={paymentOnly ? 'No hay pedidos pendientes de cobro.' : 'No hay pedidos todavía.'} />;
  return <><label className="search-box">{paymentOnly ? 'Código en esta página' : 'Código de pedido'} <input value={search} onChange={(event) => setSearch(event.target.value)} /></label>{!filtered.length && <p>No hay pedidos con ese código.</p>}<div className="order-list">{filtered.map((row) => { const order = paidLocally[row.id] ? { ...row, ...paidLocally[row.id] } : row; return <article key={order.id}>
    <div className="order-code"><b>#{String(order.codigo || order.id).slice(-8)}</b><span>{dateTime(order.created_at)}</span></div>
    <div><b>{order.cliente_nombre || 'Cliente'}</b><span>{order.origen === 'kiosco' ? 'Kiosco · ' + (order.tipo_entrega === 'mesa' ? 'Comer aquí' : 'Para llevar') : order.mesero_id ? 'Mesero · Mesa ' + order.mesa_numero : order.tipo_entrega || order.origen}</span></div>
    <b>{money(order.total)}</b>
    <span className={`status status-${order.estado}`}>{orderStatus[order.estado] || order.estado}</span>
    {onPaid && <OrderPayment order={order} onPaid={async (saleId) => {
      setPaidLocally((current) => ({ ...current, [order.id]: { pagado_en: new Date().toISOString(), saleId } }));
      await onPaid?.();
    }} />}
    {update && nextOrderStatus[order.estado] && !(order.tipo_entrega === 'delivery' && order.estado === 'listo') && (order.origen !== 'kiosco' || order.pagado_en || order.estado !== 'recibido') && <button className="secondary-button" onClick={() => update(order)}>
      {orderStatus[nextOrderStatus[order.estado]]}<ChevronRight />
    </button>}
    <OrderDetails order={order} />
    {onDispatched && <DeliveryDispatch order={order} onAssigned={onDispatched} />}
    {update && ['web', 'kiosco'].includes(order.origen) && order.estado === 'recibido' && !order.pagado_en &&
      <button className="table-action order-cancel" onClick={() => {
        if (window.confirm('¿Cancelar este pedido?')) update(order, 'cancelado');
      }}>Cancelar pedido</button>}
  </article>; })}</div></>;
}

function OrderDetails({ order }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [rider, setRider] = useState(undefined);
  useEffect(() => {
    let active = true;
    setRider(undefined);
    if (order.tipo_entrega === 'delivery' && order.repartidor_id) {
      unwrap(supabase.rpc('web_nombre_repartidor_pedido', { p_pedido: order.id }), null)
        .then((name) => { if (active) setRider(name); })
        .catch(() => { if (active) setRider(null); });
    }
    return () => { active = false; };
  }, [order.id, order.tipo_entrega, order.repartidor_id]);
  const hasCoordinates = order.latitud_entrega != null && order.longitud_entrega != null
    && Math.abs(Number(order.latitud_entrega)) <= 90 && Math.abs(Number(order.longitud_entrega)) <= 180;
  const destination = hasCoordinates ? `${order.latitud_entrega},${order.longitud_entrega}` : order.direccion_entrega?.trim();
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
    {order.tipo_entrega === 'delivery' && <div className="order-destination">
      <p><strong>Dirección de entrega.</strong> {order.direccion_entrega || 'Sin dirección registrada'}</p>
      <p><strong>Repartidor.</strong> {order.repartidor_id ? rider ?? (rider === null ? 'Nombre no disponible' : 'Cargando nombre…') : 'Sin asignar'}</p>
      {destination && <a className="secondary-button" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`}
        target="_blank" rel="noopener noreferrer"><MapPin aria-hidden="true" /> Abrir mapa</a>}
    </div>}
    {error ? <Alert text={error} /> : items === null ? <p>Cargando productos…</p>
      : items.length ? <ul>{items.map((item) => <li key={item.id}>
        {item.cantidad} × {item.nombre} · {money(item.subtotal)}
        {item.extras_web?.length > 0 && <small> · {item.extras_web.map((extra) => extra.nombre).join(', ')}</small>}
      </li>)}</ul> : <p>Este pedido no tiene productos detallados.</p>}
  </details>;
}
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
        <label>Rol <select name="rol" defaultValue="vendedor">
          {Object.entries(staffRoles).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button className="primary-button" disabled={busy}>Enviar invitación</button>
      </form>
    </Panel>
    <Panel title="Equipo">
      <DataTable rows={rows.map((row) => ({ ...row, rol: staffRoles[row.rol]?.label || row.rol }))} fields={['nombre','email','rol','activo','creado_en']} action={(row) =>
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
      imagen_url: values.get('imagen_url').trim() || null,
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
        <label>Foto de la promoción<input name="imagen_url" type="url" placeholder="https://…" defaultValue={editing?.imagen_url ?? ''} /></label>
        <label>Finaliza<input name="termina_en" type="datetime-local" defaultValue={localExpiration} /></label>
        <label className="full">Descripción<textarea name="descripcion" defaultValue={editing?.descripcion ?? ''} /></label>
        <button className="primary-button" disabled={busy}>Guardar promoción</button>
        {editing && <button type="button" className="secondary-button" disabled={busy} onClick={() => setEditing(null)}>Cancelar edición</button>}
      </form>
    </Panel>
    <Panel title="Promociones">
      <p>Las promociones activas aparecen en la carta. Puedes usar los códigos vigentes en el kiosco.</p>
      <DataTable rows={rows.map((row) => ({ ...row, estado: !row.activo ? 'Archivada'
        : row.termina_en && Date.parse(row.termina_en) < Date.now() ? 'Vencida' : 'Activa' }))}
        fields={['titulo','codigo','descuento','estado']} action={(row) => <>
          <button className="table-action" disabled={busy} onClick={() => setEditing(row)}>Editar</button>{' '}
          <button className="table-action" disabled={busy} onClick={() => toggle(row)}>{row.activo ? 'Archivar' : 'Activar'}</button>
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

function Sales({ rows }) { return <DataTable rows={rows} fields={['fecha','total','metodo_pago','estado','vendedor_id']} action={(sale) => sale.estado === 'completada' && <SaleReceipt saleId={sale.id} />} />; }
function DataTable({ rows, fields, action }) { return rows?.length ? <div className="table-wrap"><table><thead><tr>{fields.map((field) => <th key={field}>{field.replaceAll('_',' ')}</th>)}{action && <th>Acciones</th>}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || row.user_id || index}>{fields.map((field) => <td key={field}>{field.includes('fecha') || field.includes('creado') ? dateTime(row[field]) : typeof row[field] === 'boolean' ? (row[field] ? 'Sí' : 'No') : String(row[field] ?? '—')}</td>)}{action && <td>{action(row)}</td>}</tr>)}</tbody></table></div> : <Empty icon={Package} text="Aún no hay registros." />; }
function Panel({ title, subtitle, action, children }) { return <section className="panel"><header><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</header>{children}</section>; }
function Metric({ label, value, warning }) { return <article className={`metric ${warning ? 'warning' : ''}`}><span>{label}</span><b>{value}</b></article>; }
function SectionTitle({ eyebrow, title }) { return <div className="section-title"><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>; }
function Brand({ onClick, storefront = false }) { return <button className="brand" onClick={onClick}><img src={sitePath(storefront ? '/assets/atipax-logo.png' : '/assets/atipax-mark.png')} alt="" /><span>ATIPAX<small>CAFETERÍA</small></span></button>; }
function Empty({ icon: Icon, text }) { return <div className="empty"><Icon /><p>{text}</p></div>; }
function Alert({ text }) { return <div className="alert" role="alert">{text}</div>; }
function Toast({ text, close }) { useEffect(() => { const id = setTimeout(close, 4500); return () => clearTimeout(id); }, [text]); return <div className="toast" role="status"><Check />{text}<button onClick={close}><X /></button></div>; }
function Gate({ title, action }) { return <div className="auth-page"><div className="auth-card"><img src={sitePath('/assets/atipax-mark.png')} alt="Atipax" /><h1>{title}</h1><button className="primary-button" onClick={action}>Continuar</button></div></div>; }
function LoadingScreen() { return <div className="atipax-loading" role="status"><CoffeeCup /><p>Cargando Atipax…</p></div>; }
function SkeletonGrid() { return <div className="product-grid" aria-hidden="true">{[1,2,3,4].map((item) => <div className="skeleton" key={item} />)}</div>; }

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
