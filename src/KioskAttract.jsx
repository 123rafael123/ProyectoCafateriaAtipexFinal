import { sitePath } from './lib/sitePaths.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Hand } from 'lucide-react';

const clips = [
  { video: sitePath('/assets/kiosco-cafe.mp4'), poster: sitePath('/assets/kiosco-cafe.jpg') },
  { video: sitePath('/assets/kiosco-productos.mp4'), poster: sitePath('/assets/productos/caprese.jpg') },
];

export function KioskAttract({ onWake }) {
  const [clipIndex, setClipIndex] = useState(0);
  const [paused, setPaused] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const video = useRef(null);
  const clip = clips[clipIndex];
  const advance = () => setClipIndex((current) => (current + 1) % clips.length);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (event) => setPaused(event.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (paused) return;
    const media = video.current;
    media.muted = true;
    let fallback;
    const recover = () => {
      clearTimeout(fallback);
      fallback = setTimeout(advance, 8000);
    };
    media.addEventListener('error', recover);
    media.play().catch((error) => {
      if (error.name !== 'AbortError') recover();
    });
    return () => {
      media.pause();
      media.removeEventListener('error', recover);
      clearTimeout(fallback);
    };
  }, [clipIndex, paused]);

  function togglePlayback() {
    const media = video.current;
    if (paused) {
      media.muted = true;
      media.play().catch(() => {});
    } else media.pause();
    setPaused(!paused);
  }

  return <section className="kiosk-attract" aria-label="Kiosco Atipax">
    <img className="kiosk-attract__poster" src={clip.poster} alt="" />
    <video key={clip.video} ref={video} muted playsInline
      preload="auto" src={clip.video} poster={clip.poster} onEnded={advance} aria-hidden="true" />
    <button className="kiosk-attract__wake" type="button" aria-label="Toca para comenzar" onClick={onWake}>
      <span className="kiosk-attract__brand">Atipax</span>
      <span className="kiosk-attract__prompt"><Hand aria-hidden="true" /> Toca para comenzar <ArrowRight aria-hidden="true" /></span>
    </button>
    <button className="kiosk-attract__control" type="button" onClick={togglePlayback}>
      {paused ? 'Reproducir videos' : 'Pausar videos'}
    </button>
  </section>;
}
