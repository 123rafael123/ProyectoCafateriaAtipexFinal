import { sitePath } from './lib/sitePaths.js';
import { useLayoutEffect, useRef } from 'react';
import { ArrowRight, ShoppingBag, Utensils } from 'lucide-react';

const modes = [
  { id: 'recoger', label: 'Para llevar', description: 'Recoge en el mostrador', image: sitePath('/assets/productos/pollo-pesto.jpg'), Icon: ShoppingBag },
  { id: 'mesa', label: 'Comer aquí', description: 'Disfruta en el local', image: sitePath('/assets/atipax-capuchino.jpg'), Icon: Utensils },
];

export function KioskWelcome({ onStart }) {
  const heading = useRef(null);
  useLayoutEffect(() => { heading.current?.focus(); }, []);

  return <section className="kiosk-welcome" aria-labelledby="kiosk-welcome-heading">
    <h1 id="kiosk-welcome-heading" ref={heading} tabIndex={-1}>¿Dónde vas a disfrutar tu pedido?</h1>
    <div className="kiosk-modes">
      {modes.map(({ id, label, description, image, Icon }) => <button
        key={id} type="button" onClick={() => onStart(id)} aria-label={label}>
        <img src={image} alt="" />
        <span className="kiosk-mode-copy">
          <Icon aria-hidden="true" />
          <span><b>{label}</b><small>{description}</small></span>
          <ArrowRight aria-hidden="true" />
        </span>
      </button>)}
    </div>
  </section>;
}
