import { SaleReceipt } from './SaleReceipt';
import { useRef, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { ProductDetails } from './ProductDetails';
import { adjustCart, cartLimit, cartTotal, money } from './lib/format';
import { registerSale } from './lib/sales';

export function PointOfSale({ products, done }) {
  const [saleId, setSaleId] = useState(null);
  const [payment, setPayment] = useState('efectivo');
  const [cart, setCart] = useState([]);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const unitsInCart = (id) => cart.reduce((count, item) => count + (item.id === id ? item.cantidad : 0), 0);
  const add = (product) => setCart((items) => adjustCart(items, product, 1));
  const submit = async () => {
    if (submitting.current || !cart.length) return;
    submitting.current = true;
    setSending(true);
    setError('');
    try {
      setSaleId(await registerSale(cart, payment));
      setCart([]);
      setPayment('efectivo');
      done();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };
  return <div className="pos-layout">
    <section className="panel">
      <h2>Productos</h2>
      <label className="search-box"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar producto" /></label>
      <div className="pos-products">
        {products.filter((product) => product.nombre.toLowerCase().includes(query.toLowerCase())).map((product) =>
          <button key={product.id} disabled={sending || !product.activo || unitsInCart(product.id) >= cartLimit(product)}
            onClick={() => product.extras_web?.length ? setDetail(product) : add(product)}>
            <span>{product.nombre}<small>Stock {product.stock}</small></span><b>{money(product.precio)}</b><Plus />
          </button>)}
      </div>
    </section>
    <section className="panel">
      <h2>Venta</h2>
      {saleId && <SaleReceipt saleId={saleId} />}
      <div className="sale-cart">
        {cart.map((item) => <div key={item.lineId || item.id}>
          <span>{item.cantidad} × {item.nombre}{item.extras?.length > 0 && <small> · {item.extras.map((extra) => extra.nombre).join(' · ')}</small>}</span>
          <b>{money(item.precio * item.cantidad)}</b>
          <button disabled={sending} aria-label={`Quitar ${item.nombre}`}
            onClick={() => setCart((items) => adjustCart(items, item, -item.cantidad))}><Trash2 /></button>
        </div>)}
      </div>
      <div className="cart-total"><span>Total</span><b>{money(cartTotal(cart))}</b></div>
      <label>Método de pago <select value={payment} disabled={sending} onChange={(event) => setPayment(event.target.value)}>
        <option value="efectivo">Efectivo</option><option value="qr">QR</option>
        <option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option>
      </select></label>
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="primary-button wide" disabled={!cart.length || sending} onClick={submit}>
        {sending ? 'Registrando…' : 'Registrar venta'}
      </button>
    </section>
    {detail && <ProductDetails product={detail} remaining={cartLimit(detail) - unitsInCart(detail.id)}
      close={() => setDetail(null)} add={(product) => { add(product); setDetail(null); }} />}
  </div>;
}
