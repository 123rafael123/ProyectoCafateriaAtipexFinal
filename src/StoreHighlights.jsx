import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowRight, Coffee, Gift, IceCreamCone, Play, Plus, Sandwich, SlidersHorizontal, TicketPercent } from 'lucide-react';
import { sitePath } from './lib/sitePaths.js';
import { cartLimit, money } from './lib/format';
import { configuredProduct, initialProductExtras, productOptionGroups } from './lib/productOptions';
import './store-highlights.css';

const favorites = ['Capuchino', 'Emparedado de pollo al pesto', 'Batido de frutilla', 'Brownie'];
const pairings = [
  { title: 'Pausa dulce', items: ['Capuchino', 'Brownie'], tone: 'coffee' },
  { title: 'Almuerzo fresco', items: ['Emparedado de pollo al pesto', 'Batido de frutilla'], tone: 'berry' },
  { title: 'Tarde italiana', items: ['Espresso', 'Tiramisú en vaso'], tone: 'cocoa' },
];

const shortcuts = [['Cafés', Coffee], ['Emparedados', Sandwich], ['Postres', IceCreamCone]];

export function StoreHero({ onCategory }) {
  return <>
    <section className="atipax-hero">
      <div className="atipax-hero-copy">
        <span className="atipax-hero-location">Atipax Cafetería <i /> Cochabamba</span>
        <h1>Una pausa.<br /><em>Un buen café.</em></h1>
        <p>Café, postres y batidos para disfrutar aquí o llevar contigo.</p>
        <div className="atipax-hero-actions">
          <a className="primary-button" href="#menu" onClick={() => onCategory('Todos')}>Explorar la carta <ArrowDownRight aria-hidden="true" /></a>
          <a className="atipax-hero-link" href="#promos">Ver promos y combos <ArrowRight aria-hidden="true" /></a>
        </div>
      </div>
      <div className="atipax-hero-photo">
        <img src={sitePath('/assets/carta-portada.jpg')} alt="Café de Atipax servido en la barra" fetchPriority="high" />
        <img className="atipax-hero-dessert" src={sitePath('/assets/atipax-brownie.jpg')} alt="" />
      </div>
    </section>
    <nav className="atipax-shortcuts" aria-label="Explorar la carta">
      {shortcuts.map(([name, Icon]) => <a key={name} href="#menu" onClick={() => onCategory(name)}><Icon aria-hidden="true" /> {name}<ArrowRight aria-hidden="true" /></a>)}
      <a href="#promos"><Gift aria-hidden="true" /> Promos y combos<ArrowRight aria-hidden="true" /></a>
    </nav>
  </>;
}

const promotionPhotos = {
  DEMOCAFE10: '/assets/atipax-capuchino.jpg',
  DEMOBATIDO15: '/assets/productos/batido-frutilla.jpg',
};

export function StoreOffers({ promotions, products, inCart, addCombo, startCombo, loading }) {
  const byName = new Map(products.map((product) => [product.nombre, product]));
  const combos = pairings.flatMap((pairing) => {
    const entries = pairing.items.map((name) => byName.get(name));
    if (entries.some((product) => !product)) return [];
    const defaults = entries.map((product) => configuredProduct(product, initialProductExtras(product)));
    const available = defaults.every((product) => cartLimit(product) > inCart(product.id)
      && productOptionGroups(product).size === product.extras.length);
    return [{ ...pairing, entries, defaults, available }];
  });
  return <section id="promos" className="content-section atipax-offers" aria-labelledby="store-offers-title">
    <header className="atipax-section-heading">
      <h2 id="store-offers-title">Promos y combos</h2>
      <a href="#menu">Ver la carta completa <ArrowRight aria-hidden="true" /></a>
    </header>
    <section id="combos" aria-labelledby="store-combos-title">
      <h3 id="store-combos-title" className="atipax-offers-label"><Coffee aria-hidden="true" /> Combos de la casa</h3>
      {combos.length > 0 ? <div className="atipax-combo-grid">
        {combos.map(({ title, entries, defaults, available, tone }) => <article key={title} className="atipax-combo" data-tone={tone} aria-label={title}>
          <div className="atipax-combo-photos">
            {entries.map(({ id, nombre, imagen_url }) => <img key={id} src={imagen_url} alt={nombre} decoding="async" />)}
            <span aria-hidden="true"><Plus /></span>
          </div>
          <div className="atipax-combo-copy">
            <h4>{title}</h4>
            <p>{entries.map(({ nombre }) => nombre).join(' + ')}</p>
            <strong>{money(defaults.reduce((sum, product) => sum + product.precio, 0))}</strong>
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
          <img src={sitePath(promotionPhotos[promo.codigo] || '/assets/carta-barra.jpg')} alt="" loading="lazy" decoding="async" />
          <div className="atipax-promo-copy">
            {Number(promo.descuento) > 0 && <span className="atipax-promo-rate">{promo.descuento}% de descuento</span>}
            <h4>{promo.titulo}</h4>
            {promo.descripcion && <p>{promo.descripcion}</p>}
            {promo.codigo && <a className="atipax-promo-code" href={sitePath('/kiosco/')}><span>Código para el kiosco</span><strong>{promo.codigo} <ArrowRight aria-hidden="true" /></strong></a>}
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

function StoreFilms() {
  const [selected, setSelected] = useState(0);
  const film = films[selected];
  return <section className="atipax-film" aria-labelledby="atipax-film-title">
    <div className="atipax-film-copy">
      <h2 id="atipax-film-title">De la barra a tu mesa</h2>
      <p>Elige tu grano, cambia la leche o añade un shot extra.</p>
      <div className="atipax-film-actions" aria-label="Videos de Atipax">
        {films.map(({ name }, index) => <button key={name} type="button" aria-pressed={index === selected}
          onClick={() => setSelected(index)}><Play aria-hidden="true" />{name}</button>)}
      </div>
      <a href="#menu">Personaliza tu café <ArrowRight aria-hidden="true" /></a>
    </div>
    <video key={film.video} controls muted playsInline preload="none"
      poster={sitePath(film.poster)} src={sitePath(film.video)} aria-label={film.name} />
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
  return <>
    {carousel.length > 0 && <FavoritesCarousel products={carousel} renderProduct={renderProduct} />}
    <StoreFilms />
  </>;
}
