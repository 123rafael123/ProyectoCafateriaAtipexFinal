import { cartLimit, money } from './lib/format';
import './store-highlights.css';

const favorites = ['Capuchino', 'Emparedado de pollo al pesto', 'Batido de frutilla', 'Brownie'];
const pairings = [
  { title: 'Pausa dulce', items: ['Capuchino', 'Brownie'], image: '/assets/atipax-brownie.jpg' },
  { title: 'Almuerzo fresco', items: ['Emparedado de pollo al pesto', 'Batido de frutilla'], image: '/assets/carta-emparedado.jpg' },
];

export const storefrontPhotos = {
  'Emparedado de pollo al pesto': '/assets/carta-emparedado.jpg',
  'Batido de frutilla': '/assets/carta-batido.jpg',
};

export function StoreHero() {
  return <section className="atipax-hero">
    <div><span>Café de especialidad · Cochabamba</span><h1>Una pausa.<br />Un buen café.</h1>
      <p>Elige tu café, arma tu pedido y disfrútalo aquí o para llevar.</p>
      <a className="primary-button" href="#menu">Pedir ahora</a>
      <a className="atipax-hero-link" href="#combos">Ver combos</a>
    </div>
  </section>;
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
      <img src="/assets/carta-barra.jpg" alt="Barista sirviendo leche en una taza de café" loading="lazy" />
      <div><h2>De nuestra barra a tu mesa</h2><p>Elige tu grano, cambia la leche o añade un shot extra.</p>
        <a href="#menu" className="secondary-button">Personaliza tu café</a></div>
    </section>
  </>;
}
