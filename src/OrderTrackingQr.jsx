import { useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { sitePath } from './lib/sitePaths.js';

export function OrderTrackingQr({ token, demo = false }) {
  const path = sitePath(`/pedido/${demo ? '?demo=1' : '#' + encodeURIComponent(token)}`);
  const url = new URL(path, location.origin).href;
  const [qr, setQr] = useState(null);
  useEffect(() => {
    let live = true;
    import('qrcode').then(({ default: generator }) => generator.toDataURL(url, { width: 240, margin: 4 }))
      .then((image) => { if (live) setQr({ url, image }); })
      .catch(() => { /* The regular tracking link remains available. */ });
    return () => { live = false; };
  }, [url]);

  return <div className="order-tracking-qr">
    <strong><QrCode aria-hidden="true" /> QR de seguimiento{demo ? ' de prueba' : ''}</strong>
    {qr?.url === url && <img src={qr.image} width="160" height="160" alt="Escanea este QR para ver el estado del pedido" />}
    <a className="secondary-button" href={path}>{demo ? 'Abrir seguimiento de prueba' : 'Seguir mi pedido'}</a>
  </div>;
}
