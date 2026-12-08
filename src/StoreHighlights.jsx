import { withoutAccents } from './lib/displayText.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowRight, Banknote, Coffee, MapPin, ShoppingBag, Play, Plus, SlidersHorizontal, TicketPercent, X } from 'lucide-react';
import { assetPath, sitePath } from './lib/sitePaths.js';
import { cartLimit, money } from './lib/format';
import { configuredProduct, initialProductExtras, productOptionGroups } from './lib/productOptions';
import './store-highlights.css';

const favorites = ['Capuchino', 'Emparedado de pollo al pesto', 'Batido de frutilla', 'Brownie'];
const pairings = [
  { title: 'Pausa dulce', items: ['Capuchino', 'Brownie'], tone: 'coffee', featured: true },
  { title: 'Almuerzo fresco', items: ['Emparedado de pollo al pesto', 'Batido de frutilla'], tone: 'berry' },
  { title: 'Tarde italiana', items: ['Espresso', 'Tiramisú en vaso'], tone: 'cocoa' },
];

const shortcuts = [
  ['Cafés', '/assets/atipax-capuchino.jpg'],
  ['Emparedados', '/assets/productos/pollo-pesto.jpg'],
  ['Batidos', '/assets/productos/batido-frutilla.jpg'],
  ['Postres', '/assets/productos/tiramisu.jpg'],
  ['Bebidas frías', '/assets/productos/cold-brew.jpg'],
  ['Helados', '/assets/productos/copa-chocolate.jpg'],
];

export function StoreHero({ combos, addCombo, onCategory }) {
  const [selected, setSelected] = useState(0);
  const touchStart = useRef(null);
  const slides = [...combos.filter(({ featured }) => featured), ...combos.filter(({ featured }) => !featured)].slice(0, 3);
  const current = Math.min(selected, Math.max(0, slides.length - 1));
  const featured = slides[current];
  const move = (direction) => setSelected((current + direction + slides.length) % slides.length);
  const onSwipeEnd = (event) => {
    if (!touchStart.current) return;
    const { clientX, clientY } = event.changedTouches[0];
    const dx = clientX - touchStart.current.clientX;
    const dy = clientY - touchStart.current.clientY;
    touchStart.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.35) move(dx > 0 ? -1 : 1);
  };
  return <section className="atipax-hero" aria-labelledby="atipax-hero-title">
    <div className="atipax-hero-copy">
      <span className="atipax-hero-location"><MapPin aria-hidden="true" /> Cochabamba</span>
      <h1 id="atipax-hero-title">Cafe para <em>volar.</em></h1>
      <p>Elige un cafe, un postre o algo salado y recoge tu pedido en Atipax.</p>
    </div>
    <div className="atipax-hero-photo" role="group" aria-label="Combos destacados">
      <figure className="atipax-hero-slide" key={featured?.id || featured?.title || 'default'}
        onTouchStart={slides.length > 1 ? (event) => { touchStart.current = event.touches[0]; } : undefined}
        onTouchEnd={slides.length > 1 ? onSwipeEnd : undefined}
        onTouchCancel={() => { touchStart.current = null; }}>
        {!featured || featured.featured
          ? <img src={sitePath('/assets/pausa-dulce.jpg')} alt="Capuchino y brownie servidos juntos en vajilla azul"
              width="1448" height="1086" fetchPriority="high" />
          : <div className="atipax-hero-pair">
              {featured.entries.map(({ id, nombre, imagen_url }) => <img key={id}
                src={imagen_url || sitePath('/assets/carta-portada.jpg')} alt={withoutAccents(nombre)} />)}
            </div>}
        <figcaption><span>
          <strong>{withoutAccents(featured?.title || 'Capuchino y brownie')}</strong>
          {featured && <small>{featured.entries.map(({ nombre }) => withoutAccents(nombre)).join(' + ')}</small>}
        </span></figcaption>
      </figure>
      {slides.length > 1 && <div className="atipax-hero-slider" aria-label="Cambiar combo">
        <button type="button" aria-label="Combo anterior" onClick={() => move(-1)}><ArrowLeft aria-hidden="true" /></button>
        <span role="status">{current + 1} / {slides.length}</span>
        <button type="button" aria-label="Siguiente combo" onClick={() => move(1)}><ArrowRight aria-hidden="true" /></button>
      </div>}
    </div>
    <div className="atipax-hero-actions">
      <a className="primary-button" href="#menu" onClick={() => onCategory('Todos')}>Explorar la carta <ArrowDownRight aria-hidden="true" /></a>
      {featured?.available
        ? <button className="secondary-button" type="button" onClick={() => addCombo(featured.title, featured.defaults)}>
          <Plus aria-hidden="true" /> Agregar {withoutAccents(featured.title)} · {money(featured.total)}
        </button>
        : <a className="secondary-button" href="#promos">Ver combos <ArrowRight aria-hidden="true" /></a>}
    </div>
  </section>;
}

export function StoreCategories({ categories, onCategory }) {
  const links = shortcuts.filter(([name]) => categories.includes(name));
  if (!links.length) return null;
  return <section className="content-section atipax-categories" aria-labelledby="store-categories-title">
    <header className="atipax-section-heading">
      <h2 id="store-categories-title">Explora la carta</h2>
      <a href="#menu" onClick={() => onCategory('Todos')}>Ver todo <ArrowRight aria-hidden="true" /></a>
    </header>
    <nav className="atipax-shortcuts" aria-label="Categorias de la carta">
      {links.map(([name, photo]) => <a key={name} href="#menu" onClick={() => onCategory(name)}>
        <img src={sitePath(photo)} alt="" decoding="async" />
        <span>{withoutAccents(name)}<ArrowRight aria-hidden="true" /></span>
      </a>)}
    </nav>
  </section>;
}

const pickupGuide = [
  { Icon: ShoppingBag, title: 'Arma tu pedido', detail: 'Elige lo que te gusta y personaliza tus productos.' },
  { Icon: MapPin, title: 'Recogelo en Atipax', detail: 'Sigue el estado de tu pedido con el enlace o el QR.' },
  { Icon: Banknote, title: 'Paga en caja', detail: 'Al recoger, muestra tu codigo y paga en efectivo.' },
];

export function StorePickupGuide({ address }) {
  return <section className="content-section atipax-pickup" aria-labelledby="store-pickup-title">
    <div className="atipax-pickup-photo">
      <img src={sitePath('/assets/carta-emparedado.jpg')} alt="Emparedado tostado de la carta" loading="lazy" decoding="async" />
    </div>
    <div className="atipax-pickup-copy">
      <h2 id="store-pickup-title">Pide en linea. Recoge en Atipax.</h2>
      <ul>{pickupGuide.map(({ Icon, title, detail }) => <li key={title}>
        <span className="atipax-pickup-icon"><Icon aria-hidden="true" /></span>
        <div><h3>{title}</h3><p>{detail}</p></div>
      </li>)}</ul>
      <a href="#ubicacion">{address} <ArrowRight aria-hidden="true" /></a>
    </div>
  </section>;
}

const promotionPhotos = {
  DEMOCAFE10: '/assets/atipax-capuchino.jpg',
  DEMOBATIDO15: '/assets/productos/batido-frutilla.jpg',
};

export function storeCombos(products, inCart, rows) {
  const byName = new Map(products.map((product) => [product.nombre, product]));
  const byId = new Map(products.map((product) => [product.id, product]));
  const offers = rows === null ? pairings : rows.map((row) => ({
    id: row.id, title: row.titulo, ids: [row.producto_1, row.producto_2], tone: 'coffee',
    featured: row.producto_1 === byName.get('Capuchino')?.id && row.producto_2 === byName.get('Brownie')?.id,
  }));
  return offers.flatMap((pairing) => {
    const entries = pairing.ids ? pairing.ids.map((id) => byId.get(id)) : pairing.items.map((name) => byName.get(name));
    if (entries.some((product) => !product)) return [];
    const defaults = entries.map((product) => configuredProduct(product, initialProductExtras(product)));
    const available = defaults.every((product) => cartLimit(product) > inCart(product.id)
      && productOptionGroups(product).size === product.extras.length);
    const total = defaults.reduce((sum, product) => sum + product.precio, 0);
    return [{ ...pairing, entries, defaults, available, total }];
  });
}

export function StoreOffers({ promotions, combos, addCombo, startCombo, loading, onOpenKiosk }) {
  return <section id="promos" className="content-section atipax-offers" aria-labelledby="store-offers-title">
    <header className="atipax-section-heading">
      <h2 id="store-offers-title">Promos y combos</h2>
      <a href="#menu">Ver la carta completa <ArrowRight aria-hidden="true" /></a>
    </header>
    <section id="combos" aria-labelledby="store-combos-title">
      <h3 id="store-combos-title" className="atipax-offers-label"><Coffee aria-hidden="true" /> Combos de la casa</h3>
      {combos.length > 0 ? <div className="atipax-combo-grid">
        {combos.map(({ id, title, entries, defaults, available, total, tone }) => <article key={id || title} className="atipax-combo" data-tone={tone} aria-label={withoutAccents(title)}>
          <div className="atipax-combo-photos">
            {entries.map(({ id, nombre, imagen_url }) => <img key={id} src={imagen_url} alt={withoutAccents(nombre)} loading="lazy" decoding="async" />)}
            <span aria-hidden="true"><Plus /></span>
          </div>
          <div className="atipax-combo-copy">
            <h4>{withoutAccents(title)}</h4>
            <p>{entries.map(({ nombre }) => withoutAccents(nombre)).join(' + ')}</p>
            <div className="atipax-combo-price">
              <strong>{money(total)}</strong>
              <small>Por separado {defaults.map(({ precio }) => money(precio)).join(' + ')}</small>
            </div>
            <div className="atipax-combo-actions">
              <button type="button" className="primary-button" disabled={!available} onClick={() => addCombo(title, defaults)}>
                <Plus aria-hidden="true" /> {available ? 'Agregar combo' : 'Sin unidades disponibles'}
              </button>
              {entries.some((product) => product.extras_web?.length) && <button type="button" className="atipax-combo-customize" disabled={!available} onClick={() => startCombo(title, entries)}>
                <SlidersHorizontal aria-hidden="true" /> Personalizar
              </button>}
            </div>
          </div>
        </article>)}
      </div> : <p className="atipax-offers-status">{loading ? 'Cargando combos…' : 'Por el momento no hay combos disponibles.'}</p>}
    </section>
    {promotions.length > 0 && <section className="atipax-promotion-list" aria-labelledby="store-promotions-title">
      <h3 id="store-promotions-title" className="atipax-offers-label"><TicketPercent aria-hidden="true" /> Promociones vigentes</h3>
      <div className="atipax-promo-grid">
        {promotions.map((promo) => <article className="atipax-promo" key={promo.id}>
          <img src={assetPath(promo.imagen_url) || sitePath(promotionPhotos[promo.codigo] || '/assets/carta-barra.jpg')} alt="" loading="lazy" decoding="async" />
          <div className="atipax-promo-copy">
            {Number(promo.descuento) > 0 && <span className="atipax-promo-rate">{promo.descuento}% de descuento</span>}
            <h4>{withoutAccents(promo.titulo)}</h4>
            {promo.descripcion && <p>{withoutAccents(promo.descripcion)}</p>}
            {promo.codigo && <a className="atipax-promo-code" href={sitePath('/kiosco/')} onClick={onOpenKiosk}><span>Codigo para el kiosco</span><strong>{promo.codigo} <ArrowRight aria-hidden="true" /></strong></a>}
          </div>
        </article>)}
      </div>
    </section>}
  </section>;
}

const films = [
  { name: 'En la barra', video: '/assets/kiosco-cafe.mp4', poster: '/assets/kiosco-cafe.jpg' },
  { name: 'De la carta', video: '/assets/kiosco-productos.mp4', poster: '/assets/productos/caprese.jpg' },
];

const gallery = [
  ['/assets/carta-barra.jpg', 'La barra'],
  ['/assets/carta-portada.jpg', 'Cafe recien servido'],
  ['/assets/productos/tiramisu.jpg', 'Postres de la carta'],
];

export function StoreFilms() {
  const [selected, setSelected] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const player = useRef(null);
  const dialog = useRef(null);
  useEffect(() => {
    if (showVideo) return;
    if (!window.IntersectionObserver) {
      setShowVideo(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setShowVideo(true);
    }, { rootMargin: '240px' });
    observer.observe(player.current);
    return () => observer.disconnect();
  }, [showVideo]);
  const film = films[selected];
  const [photoPath, photoCaption] = gallery[photoIndex];
  const movePhoto = (direction) => setPhotoIndex((index) => (index + direction + gallery.length) % gallery.length);
  const openPhoto = (index) => {
    setPhotoIndex(index);
    dialog.current.showModal();
  };
  return <section className="content-section atipax-gallery" aria-labelledby="atipax-film-title">
    <div className="atipax-film">
      <div className="atipax-film-copy">
        <h2 id="atipax-film-title">De la barra a tu mesa</h2>
        <p>Elige tu grano, cambia la leche o añade un shot extra.</p>
        <div className="atipax-film-actions" aria-label="Videos de Atipax">
          {films.map(({ name }, index) => <button key={name} type="button" aria-pressed={index === selected}
            onClick={() => { setSelected(index); setShowVideo(true); }}><Play aria-hidden="true" />{withoutAccents(name)}</button>)}
        </div>
        <a href="#menu">Personaliza tu cafe <ArrowRight aria-hidden="true" /></a>
      </div>
      <div className="atipax-film-player" ref={player}>
        {showVideo && <video key={film.video} controls muted playsInline preload="none"
          poster={sitePath(film.poster)} src={sitePath(film.video)} aria-label={film.name} />}
      </div>
    </div>
    <div className="atipax-gallery-grid">
      {gallery.map(([path, caption], index) => <figure key={path}>
        <button type="button" aria-label={`Ampliar: ${withoutAccents(caption)}`} onClick={() => openPhoto(index)}>
          <img src={sitePath(path)} alt="" loading="lazy" decoding="async" />
          <span className="atipax-photo-zoom"><Plus aria-hidden="true" /></span>
        </button>
        <figcaption>{withoutAccents(caption)}</figcaption>
      </figure>)}
    </div>
    <dialog className="atipax-lightbox" ref={dialog} aria-labelledby="atipax-photo-title"
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') movePhoto(-1);
        if (event.key === 'ArrowRight') movePhoto(1);
      }}>
      <div className="atipax-lightbox-body">
        <button type="button" className="atipax-lightbox-close" aria-label="Cerrar foto" onClick={() => dialog.current.close()}><X aria-hidden="true" /></button>
        <img key={photoPath} src={sitePath(photoPath)} alt={withoutAccents(photoCaption)} loading="lazy" />
        <div className="atipax-lightbox-controls">
          <button type="button" aria-label="Foto anterior" onClick={() => movePhoto(-1)}><ArrowLeft aria-hidden="true" /></button>
          <h3 id="atipax-photo-title" aria-live="polite">{withoutAccents(photoCaption)}</h3>
          <button type="button" aria-label="Siguiente foto" onClick={() => movePhoto(1)}><ArrowRight aria-hidden="true" /></button>
        </div>
      </div>
    </dialog>
  </section>;
}

function FavoritesCarousel({ products, renderProduct }) {
  const track = useRef(null);
  const [position, setPosition] = useState({ first: true, last: false });
  const update = () => {
    const { scrollLeft, scrollWidth, clientWidth } = track.current;
    setPosition({ first: scrollLeft < 2, last: scrollLeft + clientWidth >= scrollWidth - 2 });
  };
  useEffect(() => {
    const observer = new ResizeObserver(update);
    observer.observe(track.current);
    return () => observer.disconnect();
  }, [products.length]);
  const move = (direction) => {
    const tile = track.current.firstElementChild;
    const gap = Number.parseFloat(getComputedStyle(track.current).columnGap) || 0;
    track.current.scrollBy({ left: direction * (tile.offsetWidth + gap) });
  };
  return <section id="favoritos" className="content-section atipax-favorites" aria-labelledby="favorites-title">
    <header className="atipax-section-heading">
      <h2 id="favorites-title">Favoritos de la casa</h2>
      {products.length > 1 && <div className="atipax-carousel-controls">
        <button type="button" aria-label="Favorito anterior" aria-controls="favorites-track" disabled={position.first} onClick={() => move(-1)}><ArrowLeft /></button>
        <button type="button" aria-label="Siguiente favorito" aria-controls="favorites-track" disabled={position.last} onClick={() => move(1)}><ArrowRight /></button>
      </div>}
    </header>
    <div ref={track} id="favorites-track" className="atipax-carousel" onScroll={update}>
      {products.map(renderProduct)}
    </div>
  </section>;
}

export function StoreHighlights({ products, renderProduct }) {
  const byName = new Map(products.map((product) => [product.nombre, product]));
  const featured = favorites.map((name) => byName.get(name)).filter(Boolean);
  const carousel = [...featured, ...products.filter((product) => !featured.includes(product))].slice(0, 4);
  return carousel.length > 0 ? <FavoritesCarousel products={carousel} renderProduct={renderProduct} /> : null;
}
