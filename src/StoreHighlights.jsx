import { ArrowDownRight, ArrowRight, Coffee, Gift, IceCreamCone, Sandwich } from 'lucide-react';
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

export function StoreHighlights({ products, renderProduct, startCombo, inCart }) {
  const byName = new Map(products.map((product) => [product.nombre, product]));
  const featured = favorites.map((name) => byName.get(name)).filter(Boolean);
  return <>
    {featured.length > 0 && <section id="favoritos" className="content-section atipax-favorites">
      <h2>Favoritos de la casa</h2><div className="product-grid">{featured.map(renderProduct)}</div>
    </section>}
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
    <section className="atipax-strip">
      <img src={sitePath('/assets/carta-barra.jpg')} alt="Barista sirviendo leche en una taza de café" loading="lazy" />
      <div><h2>De nuestra barra a tu mesa</h2><p>Elige tu grano, cambia la leche o añade un shot extra.</p>
        <a href="#menu" className="secondary-button">Personaliza tu café</a></div>
    </section>
  </>;
}
