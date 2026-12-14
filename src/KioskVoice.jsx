import { kioskSpeechGrammar } from './lib/kioskVoiceGrammar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { captureKioskSpeech } from './lib/kioskSpeech';
import { interpretVoiceOrder, kioskVoiceCommand, kioskVoiceTable } from './lib/kioskVoiceOrder';
import { money } from './lib/format';
import { speakableKioskText } from './lib/kioskPronunciation';

const statusText = {
  idle: 'Pulsa y habla después del tono. Puedes decir «dime todos los productos».',
  opening: 'Abriendo micrófono… Permite el acceso si te lo pide.',
  loading: 'Comprobando la voz guardada…',
  downloading: 'Descargando la voz',
  initializing: 'Iniciando el reconocimiento de voz…',
  listening: 'Escuchando… Habla ahora.',
  processing: 'Anotando tu pedido…',
  replying: 'Contestando…',
  sending: 'Enviando tu pedido…',
};

export function preferredSpanishVoice(voices) {
  const spanish = voices.filter(({ lang }) => /^es(?:-|$)/i.test(lang));
  const latinAmerican = spanish.filter(({ lang }) => /^es-[a-z]{2}$/i.test(lang) && lang.toLowerCase() !== 'es-es');
  const natural = (voice) => /natural|neural|premium|enhanced/i.test(voice.name);
  return latinAmerican.find(natural)
    || latinAmerican.find(({ lang }) => lang.toLowerCase() === 'es-bo')
    || spanish.find(natural)
    || latinAmerican.find(({ localService }) => localService)
    || latinAmerican[0]
    || spanish.find(({ localService }) => localService)
    || spanish[0];
}

export function KioskVoice({ products, remaining, recentProduct, onOrder, onCheckout, onActivity, paused, voiceActions }) {
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('idle');
  const [download, setDownload] = useState(0);
  const hint = status === 'downloading' ? statusText.downloading + ' · ' + download + '%' : statusText[status];
  const capture = useRef(null);
  const pendingReply = useRef(null);
  const sendConfirmation = useRef(null);
  const canRetry = useRef(true);
  const lastReply = useRef(null);
  const voiceVersion = useRef(0);
  const sendingOrder = useRef(false);
  const modePrompt = 'Bienvenido a Atipax. Después del tono, di para llevar o comer aquí.';
  const busy = status !== 'idle';
  const latestOrder = useRef({ products, remaining, recentProduct, onOrder, onCheckout, onActivity, paused, voiceActions });

  useLayoutEffect(() => {
    latestOrder.current = { products, remaining, recentProduct, onOrder, onCheckout, onActivity, paused, voiceActions };
  }, [products, remaining, recentProduct, onOrder, onCheckout, onActivity, paused, voiceActions]);

  function stopSession() {
    voiceVersion.current++;
    sendConfirmation.current = null;
    capture.current?.cancel();
    capture.current = null;
    clearTimeout(pendingReply.current?.timer);
    pendingReply.current = null;
    window.speechSynthesis?.cancel();
  }

  useEffect(() => stopSession, []);
  useEffect(() => {
    if (!paused || sendingOrder.current) return;
    stopSession();
    setStatus('idle');
  }, [paused]);

  useEffect(() => {
    if (!busy) return;
    function closeMic() {
      stopSession();
      setStatus('idle');
      setMessage('Micrófono apagado. Tu pedido sigue en el carrito.');
    }
    function onEscape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || sendingOrder.current) return;
      event.preventDefault();
      closeMic();
    }
    function onVisibilityChange() {
      if (document.hidden && !sendingOrder.current) closeMic();
    }
    window.addEventListener('keydown', onEscape);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onEscape);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [busy]);
  function speak(text, { onError, onEnd } = {}) {
    const synthesis = window.speechSynthesis;
    if (!synthesis || !window.SpeechSynthesisUtterance) {
      onError?.();
      return;
    }
    const voice = preferredSpanishVoice(synthesis.getVoices());
    const utterance = new window.SpeechSynthesisUtterance(speakableKioskText(text));
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'es';
    utterance.rate = 0.95;
    utterance.pitch = 1.02;
    if (onError) utterance.onerror = ({ error }) => {
      if (error !== 'canceled' && error !== 'interrupted') onError();
    };
    if (onEnd) utterance.onend = onEnd;
    synthesis.cancel();
    synthesis.speak(utterance);
  }

  function reply(text, spokenText) {
    setMessage(text);
    if (spokenText) { lastReply.current = spokenText; speak(spokenText); }
  }

  function continueAfterReply(text, spokenText, retrying = false) {
    if (!retrying) canRetry.current = true;
    setMessage(text);
    setStatus('replying');
    lastReply.current = spokenText;
    const turn = {};
    pendingReply.current = turn;
    const finish = (spoke) => {
      if (pendingReply.current !== turn) return;
      clearTimeout(turn.timer);
      pendingReply.current = null;
      if (!spoke) window.speechSynthesis?.cancel();
      if (latestOrder.current.paused) setStatus('idle');
      else start(true);
    };
    const parts = Array.isArray(spokenText) ? spokenText : [spokenText];
    let next = 0;
    const speakNext = () => {
      if (pendingReply.current !== turn) return;
      clearTimeout(turn.timer);
      if (next === parts.length) return finish(true);
      latestOrder.current.onActivity?.();
      turn.timer = setTimeout(() => finish(false), 30000);
      speak(parts[next++], { onEnd: speakNext, onError: () => finish(false) });
    };
    speakNext();
  }

  function askAgain(warning) {
    if (canRetry.current) {
      canRetry.current = false;
      continueAfterReply(warning, warning, true);
    } else reply(warning + ' Pulsa «Pedir por voz» para volver a intentar.', warning);
  }

  async function record(value) {
    const version = voiceVersion.current;
    const current = latestOrder.current;
    const command = kioskVoiceCommand(value);
    const actions = current.voiceActions;
    const requested = sendConfirmation.current;
    if (command === 'staff-help') {
      sendConfirmation.current = null;
      setStatus('processing');
      const text = await actions.requestHelp();
      if (version !== voiceVersion.current) return;
      return continueAfterReply(text, text);
    }
    if (command === 'repeat' && lastReply.current) return continueAfterReply('Repitiendo el mensaje.', lastReply.current);
    if (command === 'help' || command === 'repeat') {
      sendConfirmation.current = null;
      const text = actions.needsMode ? modePrompt
        : 'Puedes decir dime la carta, mesas libres, léeme mi pedido o enviar pedido. Para corregir un producto di cámbialo por, seguido del nombre. Para avisar al personal, di necesito ayuda.';
      return continueAfterReply(text, text);
    }
    if (actions.needsMode && command !== 'stop') {
      if (command === 'takeaway' || command === 'dine-in') {
        const dineIn = command === 'dine-in';
        actions.chooseMode(dineIn ? 'mesa' : 'recoger');
        const text = (dineIn ? 'Comer aquí.' : 'Para llevar.') + ' Dime qué te preparo o di dime la carta.';
        return continueAfterReply(text, text);
      }
      return askAgain(modePrompt);
    }
    sendConfirmation.current = null;
    if (command === 'tables') {
      const text = actions.listTables();
      return continueAfterReply(text, text);
    }
    if (command === 'send-yes') {
      if (requested !== actions.signature) return askAgain('Primero di «enviar pedido» para escuchar el resumen.');
      sendingOrder.current = true;
      setStatus('sending');
      try {
        const result = await actions.send();
        if (version !== voiceVersion.current || result.sent) return;
        setStatus('idle');
        reply(result.message, result.message);
      } finally {
        sendingOrder.current = false;
      }
      return;
    }
    if (command === 'send-no') return continueAfterReply('Envío cancelado. Tu pedido sigue en el carrito.', 'Envío cancelado. Tu pedido sigue anotado.');
    if (command === 'read' || command === 'send') {
      const summary = actions.summary();
      if (!summary.length) return askAgain('Tu pedido está vacío. Dime qué te preparo.');
      if (command === 'send' && !actions.ready) {
        current.onCheckout?.();
        const text = actions.blockedReason;
        return continueAfterReply(text, text);
      }
      if (command === 'send') {
        sendConfirmation.current = actions.signature;
        return continueAfterReply('Para enviar, di «sí enviar». Para volver, di «no enviar».', [...summary, 'Para confirmar, di sí enviar después del tono.']);
      }
      return continueAfterReply('Leyendo tu pedido.', summary);
    }
    if (command === 'payment-cash' || command === 'payment-qr') {
      canRetry.current = true;
      const message = command === 'payment-qr'
        ? 'El pago disponible en caja es en efectivo.'
        : 'Pagarás en caja en efectivo.';
      return continueAfterReply(message, message + ' Cuando estés listo, di enviar pedido.');
    }
    if (command === 'remove') {
      const name = actions.remove();
      if (!name) return askAgain('Todavía no hay un producto anotado por voz para quitar.');
      const message = 'Quité ' + name + ' del pedido.';
      return continueAfterReply(message, message);
    }
    const table = kioskVoiceTable(value);
    if (table !== null) {
      if (!actions.chooseTable(table)) return askAgain('Esa mesa no está libre o todavía estamos consultando el salón.');
      const message = 'Mesa ' + table + ' seleccionada. Di enviar pedido para revisar y confirmar.';
      return continueAfterReply(message, message);
    }
    if (command === 'stop') {
      reply('De acuerdo. El micrófono está apagado.', 'De acuerdo. Tu pedido queda anotado.');
      return;
    }
    if (command === 'menu') {
      const available = current.products.filter((product) => current.remaining(product) > 0);
      const lines = ['Te leo la carta disponible.'];
      for (const [category, items] of Map.groupBy(available, ({ categoria }) => categoria)) {
        lines.push(category + '.');
        for (let start = 0; start < items.length; start += 4) {
          lines.push(items.slice(start, start + 4).map(({ nombre, precio }) => nombre + ', ' + Number(precio).toFixed(2) + ' bolivianos').join(', ') + '.');
        }
      }
      lines.push('¿Qué te preparo?');
      const empty = 'Por el momento no quedan productos disponibles.';
      continueAfterReply(available.length ? 'Leyendo la carta. Al terminar, espera el tono.' : empty, available.length ? lines : empty);
      return;
    }
    if (command === 'checkout') {
      if (current.onCheckout?.()) return continueAfterReply('Leyendo tu pedido.', actions.summary());
      continueAfterReply('Tu pedido está vacío. ¿Qué te preparo?', 'Todavía no tienes productos. ¿Qué te preparo?');
      return;
    }

    const order = interpretVoiceOrder(value, current.products, current.recentProduct);
    const result = order.message ? { warning: order.message } : current.onOrder(order);
    const { warning, suggestions, units, total, replaced } = result;
    if (warning) {
      askAgain(warning);
      return;
    }

    const item = order.product.nombre + (units > 1 ? ', ' + units + ' unidades' : '');
    const confirmation = replaced ? 'Cambié ' + replaced + ' por ' + item + '.'
      : (order.updating ? '¡Ya actualicé los extras de ' : '¡Listo! Anoté ') + item + '.';
    const offer = suggestions ? ' Puedes elegir ' + suggestions + '. ¿Te pongo algo?' : ' ¿Algo más?';
    const text = confirmation + ' ' + money(total) + '.' + offer;
    continueAfterReply(text, confirmation + ' ' + total.toFixed(2) + ' bolivianos.' + offer + ' Para revisar, di «aceptar pedido».');
  }
  function start(followUp = false) {
    if (capture.current || pendingReply.current || sendingOrder.current || latestOrder.current.paused) return;
    if (!followUp) canRetry.current = true;
    window.speechSynthesis?.cancel();
    latestOrder.current.onActivity?.();
    setStatus('opening');
    if (!followUp) setMessage('');
    const { products, recentProduct } = latestOrder.current;
    capture.current = captureKioskSpeech({
      grammar: kioskSpeechGrammar(products, recentProduct),
      onStatus: (next, progress) => {
        setStatus(next);
        if (next === 'downloading') setDownload(progress);
      },
      onResult: (text, { unclear } = {}) => {
        capture.current = null;
        setStatus('idle');
        if (unclear) {
          sendConfirmation.current = null;
          askAgain('No entendí la frase completa. Repite el nombre del producto o del extra después del tono.');
          return;
        }
        if (!text) {
          sendConfirmation.current = null;
          reply('Pausé la escucha. Tu pedido sigue en el carrito.', 'Pausé la escucha. Tu pedido sigue anotado.');
          return;
        }
        const version = voiceVersion.current;
        record(text).catch(() => {
          if (version !== voiceVersion.current) return;
          stopSession();
          setStatus('idle');
          const warning = 'No pude continuar por voz. Tu pedido sigue en el carrito.';
          reply(warning, warning);
        });
      },
      onError: (description) => {
        sendConfirmation.current = null;
        capture.current = null;
        setStatus('idle');
        reply(description, description);
      },
    });
  }

  function cancel() {
    stopSession();
    setStatus('idle');
    reply('Micrófono apagado. Tu pedido sigue en el carrito.');
  }
  return <section className="kiosk-voice" aria-label="Pedido por voz">
    <button className="kiosk-voice__mic" type="button" aria-pressed={busy} disabled={paused || status === 'sending'}
      onClick={busy ? cancel : () => {
        if (voiceActions.needsMode) {
          canRetry.current = true;
          continueAfterReply(modePrompt, modePrompt);
        } else start();
      }}>
      {busy ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
      {busy ? 'Detener voz' : 'Pedir por voz'}
    </button>
    <p role="status" aria-live={['replying', 'downloading'].includes(status) ? 'off' : 'polite'}>{message && status !== 'idle' && status !== 'replying' && <><strong>{hint}</strong><br /></>}{message || hint}</p>
  </section>;
}
