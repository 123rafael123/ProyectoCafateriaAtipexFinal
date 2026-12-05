import { kioskSpeechGrammar } from './lib/kioskVoiceGrammar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { captureKioskSpeech } from './lib/kioskSpeech';
import { interpretVoiceOrder, kioskVoiceCommand } from './lib/kioskVoiceOrder';
import { money } from './lib/format';
import { speakableKioskText } from './lib/kioskPronunciation';

const statusText = {
  idle: 'Pulsa y habla después del tono.',
  opening: 'Abriendo micrófono… Permite el acceso si te lo pide.',
  loading: 'Preparando la voz en este dispositivo… La primera vez puede tardar.',
  listening: 'Escuchando… Habla ahora.',
  processing: 'Anotando tu pedido…',
  replying: 'Contestando…',
};

function preferredSpanishVoice(voices) {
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

export function KioskVoice({ products, recentProduct, onOrder, onCheckout, onActivity, paused }) {
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('idle');
  const capture = useRef(null);
  const pendingReply = useRef(null);
  const canRetry = useRef(true);
  const busy = status !== 'idle';
  const latestOrder = useRef({ products, recentProduct, onOrder, onCheckout, onActivity, paused });

  useLayoutEffect(() => {
    latestOrder.current = { products, recentProduct, onOrder, onCheckout, onActivity, paused };
  }, [products, recentProduct, onOrder, onCheckout, onActivity, paused]);

  function stopSession() {
    capture.current?.cancel();
    capture.current = null;
    clearTimeout(pendingReply.current?.timer);
    pendingReply.current = null;
    window.speechSynthesis?.cancel();
  }

  useEffect(() => stopSession, []);
  useEffect(() => {
    if (!paused) return;
    stopSession();
    setStatus('idle');
  }, [paused]);

  useEffect(() => {
    if (!busy) return;
    function onEscape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      stopSession();
      setStatus('idle');
      setMessage('Micrófono apagado. Tu pedido sigue en el carrito.');
    }
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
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
    if (spokenText) speak(spokenText);
  }

  function continueAfterReply(text, spokenText) {
    setMessage(text);
    setStatus('replying');
    const turn = {};
    pendingReply.current = turn;
    const finish = (spoke) => {
      if (pendingReply.current !== turn) return;
      clearTimeout(turn.timer);
      pendingReply.current = null;
      if (spoke && !latestOrder.current.paused) start(true);
      else {
        window.speechSynthesis?.cancel();
        setStatus('idle');
      }
    };
    turn.timer = setTimeout(() => finish(false), 20000);
    speak(spokenText, { onEnd: () => finish(true), onError: () => finish(false) });
  }

  function record(value) {
    const current = latestOrder.current;
    const command = kioskVoiceCommand(value);
    if (command === 'stop') {
      reply('De acuerdo. El micrófono está apagado.', 'De acuerdo. Tu pedido queda anotado.');
      return;
    }
    if (command === 'checkout') {
      if (current.onCheckout?.()) return;
      continueAfterReply('Tu pedido está vacío. ¿Qué te preparo?', 'Todavía no tienes productos. ¿Qué te preparo?');
      return;
    }

    const order = interpretVoiceOrder(value, current.products, current.recentProduct);
    const result = order.message ? { warning: order.message } : current.onOrder(order);
    const { warning, suggestions, units, total } = result;
    if (warning) {
      if (canRetry.current) {
        canRetry.current = false;
        continueAfterReply(warning, warning);
      } else reply(warning, warning);
      return;
    }

    canRetry.current = true;
    const item = order.product.nombre + (units > 1 ? ', ' + units + ' unidades' : '');
    const confirmation = (order.updating ? '¡Ya actualicé los extras de ' : '¡Listo! Anoté ') + item + '.';
    const offer = suggestions ? ' Puedes elegir ' + suggestions + '. ¿Te pongo algo?' : ' ¿Algo más?';
    const text = confirmation + ' ' + money(total) + '.' + offer;
    continueAfterReply(text, confirmation + offer + ' También puedes decir «ver pedido».');
  }
  function start(followUp = false) {
    if (capture.current || pendingReply.current || latestOrder.current.paused) return;
    if (!followUp) canRetry.current = true;
    window.speechSynthesis?.cancel();
    latestOrder.current.onActivity?.();
    setStatus('opening');
    setMessage('');
    const { products, recentProduct } = latestOrder.current;
    capture.current = captureKioskSpeech({
      grammar: kioskSpeechGrammar(products, recentProduct),
      onStatus: setStatus,
      onResult: (text) => {
        capture.current = null;
        setStatus('idle');
        if (!text) {
          reply('Pausé la escucha. Tu pedido sigue en el carrito.', 'Pausé la escucha. Tu pedido sigue anotado.');
          return;
        }
        record(text);
      },
      onError: (description) => {
        capture.current = null;
        setStatus('idle');
        reply(description);
      },
    });
  }

  function cancel() {
    stopSession();
    setStatus('idle');
    reply('Micrófono apagado. Tu pedido sigue en el carrito.');
  }
  return <section className="kiosk-voice" aria-label="Pedido por voz">
    <button className="kiosk-voice__mic" type="button" aria-pressed={busy} disabled={paused}
      onClick={busy ? cancel : () => start()}>
      {busy ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
      {busy ? 'Detener voz' : 'Pedir por voz'}
    </button>
    <p role="status" aria-live={status === 'replying' ? 'off' : 'polite'}>{message || statusText[status]}</p>
  </section>;
}
