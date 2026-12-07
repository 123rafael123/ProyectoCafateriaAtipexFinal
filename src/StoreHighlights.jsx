import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowRight, Coffee, Gift, IceCreamCone, Play, Sandwich } from 'lucide-react';
import { sitePath } from './lib/sitePaths.js';
import { cartLimit, money } from './lib/format';
import './store-highlights.css';

const favorites = ['Capuchino', 'Emparedado de pollo al pesto', 'Batido de frutilla', 'Brownie'];
const pairings = [
  { title: 'Pausa dulce', items: ['Capuchino', 'Brownie'], image: sitePath('/assets/atipax-brownie.jpg') },
  { title: 'Almuerzo fresco', items: ['Emparedado de pollo al pesto', 'Batido de frutilla'], image: sitePath('/assets/carta-emparedado.jpg') },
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
          <a className="atipax-hero-link" href="#combos">Ver combos <ArrowRight aria-hidden="true" /></a>
        </div>
      </div>
      <div className="atipax-hero-photo">
        <img src={sitePath('/assets/carta-portada.jpg')} alt="Café de Atipax servido en la barra" fetchPriority="high" />
        <img className="atipax-hero-dessert" src={sitePath('/assets/atipax-brownie.jpg')} alt="" />
      </div>
    </section>
    <nav className="atipax-shortcuts" aria-label="Explorar la carta">
      {shortcuts.map(([name, Icon]) => <a key={name} href="#menu" onClick={() => onCategory(name)}><Icon aria-hidden="true" /> {name}<ArrowRight aria-hidden="true" /></a>)}
      <a href="#promos"><Gift aria-hidden="true" /> Promociones<ArrowRight aria-hidden="true" /></a>
    </nav>
  </>;
}

const promotionPhotos = {
  DEMOCAFE10: '/assets/atipax-capuchino.jpg',
  DEMOBATIDO15: '/assets/productos/batido-frutilla.jpg',
};

export function StorePromotions({ promotions, onExplore }) {
  return <section id="promos" className="content-section atipax-promotions" aria-labelledby="store-promotions-title">
    <header className="atipax-section-heading">
      <h2 id="store-promotions-title">Promociones de la casa</h2>
      <a href="#menu" onClick={onExplore}>Explorar la carta <ArrowRight aria-hidden="true" /></a>
    </header>
    {promotions.length ? <div className="atipax-promo-grid">
      {promotions.map((promo) => {
        const image = promotionPhotos[promo.codigo] || '/assets/atipax-brownie.jpg';
        return <article className="atipax-promo" key={promo.id}>
          <img src={sitePath(image)} alt="" loading="lazy" decoding="async" />
          <div className="atipax-promo-copy">
            {Number(promo.descuento) > 0 && <span className="atipax-promo-rate">{promo.descuento}% de descuento</span>}
            <h3>{promo.titulo}</h3>
            {promo.descripcion && <p>{promo.descripcion}</p>}
            {promo.codigo && <div className="atipax-promo-code"><span>Código</span><strong>{promo.codigo}</strong></div>}
          </div>
        </article>;
      })}
    </div> : <div className="atipax-promo-empty">
      <Gift aria-hidden="true" />
      <p>De momento no hay promociones activas.</p>
      <a href="#combos">Ver combos <ArrowRight aria-hidden="true" /></a>
    </div>}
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

export function StoreHighlights({ products, renderProduct, startCombo, inCart }) {
  const byName = new Map(products.map((product) => [product.nombre, product]));
  const featured = favorites.map((name) => byName.get(name)).filter(Boolean);
  const carousel = [...featured, ...products.filter((product) => !featured.includes(product))].slice(0, 4);
  return <>
    {carousel.length > 0 && <FavoritesCarousel products={carousel} renderProduct={renderProduct} />}
    <section id="combos" className="content-section atipax-combos">
      <h2>Combos de la casa</h2>
      <div className="atipax-combo-grid">{pairings.map(({ title, items, image }) => {
        const products = items.map((name) => byName.get(name));
        if (products.some((product) => !product)) return null;
        const unavailable = products.some((product) => cartLimit(product) <= inCart(product.id));
        return <article key={title}>
          <img src={image} alt="" loading="lazy" /><div>
            <h3>{title}</h3><p>{items.join(' + ')}</p>
            <p>Desde {money(products.reduce((total, product) => total + Number(product.precio), 0))}</p>
            <button className="primary-button" disabled={unavailable} onClick={() => startCombo(title, products)}>
              {unavailable ? 'Sin unidades para agregar' : 'Armar combo'}
            </button>
          </div>
        </article>;
      })}</div>
    </section>
    <StoreFilms />
  </>;
}
