import { withoutAccents } from './lib/displayText.js';
import { OrderTrackingQr } from './OrderTrackingQr.jsx';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Armchair, Check, Coffee, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { cartLimit, cartTotal, money, normalizeCart, orderRateLimitMessage } from './lib/format.js';
import { supabase, unwrap } from './lib/supabase.js';
import './order-cart.css';

const modes = [
  ['recoger', 'Para recoger'],
  ['mesa', 'En el local'],
].filter(([id]) => (import.meta.env.VITE_STORE_DELIVERY?.trim() || 'recoger,mesa').split(',')
  .map((mode) => mode.trim()).includes(id));
const emptyDetails = { nombre: '', telefono: '', tipo_entrega: modes[0]?.[0] || '', notas: '', mesa: '' };

export function OrderCart({ open, items, ready, demo = false, suggestions = [], onSuggest, onClose, onBrowse, onChangeQuantity, onEdit, onOrderPlaced }) {
  const dialogRef = useRef(null);
  const headingRef = useRef(null);
  const bodyRef = useRef(null);
  const submitting = useRef(false);
  const pendingOrder = useRef(null);
  const [step, setStep] = useState('cart');
  const [details, setDetails] = useState(emptyDetails);
  const [receipt, setReceipt] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const count = items.reduce((sum, item) => sum + item.cantidad, 0);
  const total = cartTotal(items);
  const heading = step === 'done' ? 'Pedido recibido' : step === 'preview' ? 'Vista previa del pedido' : step === 'details' ? 'Datos del pedido' : 'Mi pedido';

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    bodyRef.current.scrollTop = 0;
    headingRef.current.focus({ preventScroll: true });
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  const close = () => {
    if (submitting.current) return;
    setStep('cart');
    setError('');
    onClose();
  };

  const edit = (event) => {
    const { name, value } = event.target;
    setDetails((current) => ({ ...current, [name]: value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current || !items.length || !ready) return;
    if (!modes.some(([id]) => id === details.tipo_entrega)) return setError('No hay una modalidad de atencion disponible.');
    if (!supabase) return setError('Supabase no esta configurado.');
    if (details.nombre.trim().length < 2) return setError('Escribe tu nombre.');
    if (details.telefono.replace(/\D/g, '').length < 6) return setError('Escribe un telefono valido.');

    submitting.current = true;
    setSending(true);
    setError('');
    try {
      const payload = {
        p_cliente_nombre: details.nombre.trim(),
        p_cliente_telefono: details.telefono.trim(),
        p_tipo_entrega: details.tipo_entrega,
        p_notas: details.tipo_entrega === 'mesa' && details.mesa
          ? `Mesa #${Number(details.mesa)}\n${details.notas.trim()}` : details.notas.trim(),
        p_items: normalizeCart(items),
      };
      const signature = JSON.stringify(payload);
      if (pendingOrder.current?.signature !== signature) {
        const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
        pendingOrder.current = { signature, key };
      }
      const result = await unwrap(supabase.rpc('web_enviar_pedido_carta', {
        ...payload, p_solicitud: pendingOrder.current.key,
      }), null);
      if (!result?.code || !result.token) throw new Error('No recibimos la confirmacion. Intenta de nuevo.');
      const confirmed = { ...result, total: Number(result.total ?? total) };
      pendingOrder.current = null;
      setReceipt({ ...confirmed, delivery: details.tipo_entrega });
      setDetails(emptyDetails);
      setStep('done');
      onOrderPlaced(confirmed);
    } catch (requestError) {
      setError(requestError.code === 'PT429' ? orderRateLimitMessage
        : requestError.message || 'No pudimos enviar tu pedido. Vuelve a intentarlo.');
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };

  const browse = () => {
    setStep('cart');
    setError('');
    onBrowse();
  };

  return <dialog ref={dialogRef} className="order-cart" aria-labelledby="order-cart-title"
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="order-cart__surface">
      <header className="order-cart__header">
        <div className="order-cart__heading">
          <div className="order-cart__mark"><ShoppingBag aria-hidden="true" /></div>
          <div>
            <h2 id="order-cart-title" tabIndex={-1} ref={headingRef}>{heading}</h2>
            {step !== 'done' && <p>{count} {count === 1 ? 'producto' : 'productos'}</p>}
          </div>
        </div>
        <button className="order-cart__close" type="button" aria-label="Cerrar pedido" onClick={close} disabled={sending}>
          <X aria-hidden="true" />
        </button>
      </header>

      <div className="order-cart__body" ref={bodyRef}>
        {step === 'cart' && (items.length ? (
          <><ul className="order-cart__items">
            {items.map((item) => <CartItem key={item.lineId || item.id} item={item} change={onChangeQuantity} onEdit={onEdit}
              atLimit={items.filter((line) => line.id === item.id).reduce((sum, line) => sum + line.cantidad, 0) >= cartLimit(item)} />)}
          </ul>
          {suggestions.length > 0 && <section className="order-cart__suggestions" aria-label="Para acompañar">
            <h3>Para acompañar</h3>
            <div>{suggestions.map((product) => <button type="button" key={product.id} onClick={() => onSuggest(product)}>
              {product.imagen_url && <img src={product.imagen_url} alt="" loading="lazy" />}
              <span>{withoutAccents(product.nombre)}<small>{money(product.precio)}</small></span><Plus aria-hidden="true" />
            </button>)}</div>
          </section>}</>
        ) : (
          <div className="order-cart__empty">
            <span><Coffee aria-hidden="true" /></span>
            <h3>Tu pedido esta vacio</h3>
            <p>Elige un cafe o un postre del menu.</p>
            <button className="order-cart__primary" type="button" onClick={browse}>Explorar el menu</button>
          </div>
        ))}

        {step === 'preview' && <div className="order-cart__receipt">
          <span><ShoppingBag aria-hidden="true" /></span>
          <p>Esta es la vista previa de tu pedido en la demo.</p>
          <ul className="order-cart__preview-list">
            {items.map((item) => <li key={item.lineId || item.id}>{item.cantidad} × {withoutAccents(item.nombre)}</li>)}
          </ul>
          <OrderTrackingQr demo />
        </div>}

        {step === 'details' && <form id="order-cart-form" className="order-cart__form" onSubmit={submit}>
          <fieldset disabled={sending}>
            <legend>¿Donde vas a disfrutar tu pedido?</legend>
            <p>Pago en efectivo al presentar tu codigo en caja.</p>
            <div className="order-cart__delivery">
              {modes.map(([id, label]) => {
                const Icon = id === 'mesa' ? Armchair : ShoppingBag;
                return <label key={id}><input type="radio" name="tipo_entrega" value={id}
                  checked={details.tipo_entrega === id} onChange={edit} /><Icon aria-hidden="true" /> {label}</label>;
              })}
            </div>
            <label>Nombre<input name="nombre" value={details.nombre} onChange={edit}
              autoComplete="name" required minLength={2} maxLength={100} /></label>
            <label>Telefono<input name="telefono" type="tel" value={details.telefono} onChange={edit}
              autoComplete="tel" required minLength={6} maxLength={30} /></label>
            {details.tipo_entrega === 'mesa' && <label>Numero de mesa
              <input name="mesa" type="number" inputMode="numeric" min="1" max="999" step="1"
                value={details.mesa} onChange={edit} placeholder="Si ya estas en una mesa" />
            </label>}
            <label>Indicaciones <span className="order-cart__optional">(opcional)</span>
              <textarea name="notas" value={details.notas} onChange={edit} maxLength={300}
                placeholder={details.tipo_entrega === 'mesa' ? 'Preferencias del pedido' : 'Hora aproximada o preferencias'} />
            </label>
          </fieldset>
          {error && <p className="alert" role="alert">{withoutAccents(error)}</p>}
        </form>}

        {step === 'done' && <div className="order-cart__receipt">
          <span><Check aria-hidden="true" /></span>
          <p>{receipt.delivery === 'mesa' ? 'Muestra este codigo al equipo.' : 'Guarda el codigo para recoger tu pedido.'}</p>
          {receipt.code && <div className="order-cart__code"><span>Codigo de pedido</span><strong>{receipt.code}</strong></div>}
          {receipt.token && <OrderTrackingQr token={receipt.token} />}
          <p className="order-cart__receipt-total">Total <strong>{money(receipt.total)}</strong></p>
        </div>}
      </div>

      {(count > 0 || step === 'done') && <footer className="order-cart__footer">
        {step !== 'done' && <div className="order-cart__total" aria-live="polite" aria-atomic="true">
          <span>Total del pedido</span><strong>{money(total)}</strong>
        </div>}
        {step === 'cart' && <>
          {!modes.length && <p role="status">Por ahora el local no esta recibiendo pedidos en la web.</p>}
          <button className="order-cart__primary" type="button" disabled={!ready || !modes.length} onClick={() => setStep(demo ? 'preview' : 'details')}>{demo ? 'Ver resumen' : 'Continuar pedido'} <ArrowRight aria-hidden="true" /></button>
          <button className="order-cart__secondary" type="button" onClick={browse}>Seguir explorando</button>
        </>}
        {step === 'preview' && <button className="order-cart__secondary" type="button" onClick={() => setStep('cart')}>Volver al carrito</button>}
        {step === 'details' && <>
          <button className="order-cart__primary" type="submit" form="order-cart-form" disabled={sending || !ready}>
            {sending ? 'Enviando…' : 'Confirmar pedido'}
          </button>
          <button className="order-cart__secondary" type="button" disabled={sending}
            onClick={() => { setError(''); setStep('cart'); }}>Volver al carrito</button>
        </>}
        {step === 'done' && <button className="order-cart__primary" type="button" onClick={browse}>Volver al menu</button>}
      </footer>}
    </div>
  </dialog>;
}

function CartItem({ item, change, atLimit, onEdit }) {
  const [brokenImage, setBrokenImage] = useState(false);
  return <li className="order-cart__item">
    <div className="order-cart__photo">
      {item.imagen_url && !brokenImage
        ? <img src={item.imagen_url} alt="" onError={() => setBrokenImage(true)} />
        : <Coffee aria-hidden="true" />}
    </div>
    <div className="order-cart__item-info">
      <h3>{withoutAccents(item.nombre)}</h3>
      <p>{money(item.precio)} c/u</p>
      {item.extras?.length > 0 && <ul className="order-cart__extras">{item.extras.map((extra) => <li key={extra.id}>{withoutAccents(extra.nombre)}</li>)}</ul>}
      {item.extras_web?.length > 0 && <button className="table-action" type="button" onClick={() => onEdit(item)}>Editar opciones</button>}
      <div className="order-cart__quantity" role="group" aria-label={`Cantidad de ${withoutAccents(item.nombre)}`}>
        <button type="button" aria-label={`Quitar uno de ${withoutAccents(item.nombre)}`} onClick={() => change(item, -1)}>
          <Minus aria-hidden="true" />
        </button>
        <span className="order-cart__quantity-changed" key={item.cantidad}>{item.cantidad}</span>
        <button type="button" aria-label={`Agregar uno de ${withoutAccents(item.nombre)}`} disabled={atLimit} onClick={() => change(item, 1)}>
          <Plus aria-hidden="true" />
        </button>
      </div>
      {atLimit && <p className="order-cart__limit">Limite de unidades alcanzado</p>}
    </div>
    <div className="order-cart__item-end">
      <strong aria-label={`Subtotal de ${withoutAccents(item.nombre)}: ${money(item.cantidad * item.precio)}`}>{money(item.cantidad * item.precio)}</strong>
      <button className="order-cart__remove" type="button" aria-label={`Eliminar ${withoutAccents(item.nombre)} del pedido`}
        onClick={() => change(item, -item.cantidad)}><Trash2 aria-hidden="true" /></button>
    </div>
  </li>;
}
