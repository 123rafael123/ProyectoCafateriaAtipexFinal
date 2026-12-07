import { useEffect, useRef, useState } from 'react';

export function useOrderAlerts(orders, predicate) {
  const context = useRef(null);
  const seen = useRef(null);
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState('');
  function chime() {
    const audio = context.current;
    if (audio?.state !== 'running') return;
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    const now = audio.currentTime;
    oscillator.frequency.setValueAtTime(540, now);
    oscillator.frequency.setValueAtTime(740, now + .12);
    volume.gain.setValueAtTime(.075, now);
    volume.gain.exponentialRampToValueAtTime(.001, now + .36);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(now); oscillator.stop(now + .36);
  }
  useEffect(() => {
    if (!orders) return;
    const ready = orders.filter(predicate);
    const latest = new Set(ready.map(({ id }) => id));
    if (seen.current && ready.some(({ id }) => !seen.current.has(id))) {
      setStatus('Hay nuevos pedidos en esta cola.');
      if (enabled) chime();
    }
    seen.current = latest;
  }, [orders, enabled, predicate]);
  useEffect(() => () => { context.current?.close().catch(() => {}); }, []);
  const toggle = async () => {
    if (enabled) { setEnabled(false); return; }
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      context.current ||= new Audio();
      await context.current.resume();
      setEnabled(true); chime();
    } catch { setStatus('Tu navegador no pudo activar los avisos sonoros.'); }
  };
  return { enabled, toggle, status };
}
