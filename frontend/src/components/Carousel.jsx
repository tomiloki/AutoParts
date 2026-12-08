import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Dónde frena el scroll: cada hijo con `scroll-snap-align` es el inicio de una página.
function snapPositions(track) {
  const max = track.scrollWidth - track.clientWidth;
  if (max <= 1) return [];
  const padding = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
  const origin = track.getBoundingClientRect().left - track.scrollLeft;
  const positions = [];
  [...track.children].forEach((child) => {
    if (getComputedStyle(child).scrollSnapAlign.includes('none')) return;
    const left = Math.min(Math.max(Math.round(child.getBoundingClientRect().left - origin - padding), 0), max);
    if (!positions.some((position) => Math.abs(position - left) < 2)) positions.push(left);
  });
  return positions;
}

// Páginas de una fila deslizable: cuántas hay, cuál se ve y cómo ir a otra.
// Si todo cabe en pantalla (por ejemplo en computador) no hay páginas y no se muestran puntos.
export function useCarousel(trackRef, itemCount) {
  const [positions, setPositions] = useState([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    let frame = 0;
    const measure = () => {
      const next = snapPositions(track);
      setPositions((prev) => (prev.length === next.length && prev.every((p, i) => p === next[i]) ? prev : next));
      if (!next.length) return;
      let closest = 0;
      next.forEach((position, index) => {
        if (Math.abs(position - track.scrollLeft) < Math.abs(next[closest] - track.scrollLeft)) closest = index;
      });
      setActive(closest);
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    track.addEventListener('scroll', onScroll, { passive: true });
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onScroll);
      observer.observe(track);
    }
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener('scroll', onScroll);
      observer?.disconnect();
    };
  }, [trackRef, itemCount]);

  const goTo = useCallback((index) => {
    const track = trackRef.current;
    const left = snapPositions(track)[index];
    if (left == null) return;
    track.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [trackRef]);

  return { pages: positions.length, active, goTo };
}

// Avanza sola cada `delay` ms hasta que la persona toca, desliza o usa el teclado en la fila.
export function useAutoplay(trackRef, { pages, active, goTo }, delay = 6000) {
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || stopped) return undefined;
    const stop = () => setStopped(true);
    const events = ['pointerdown', 'wheel', 'keydown', 'focusin'];
    events.forEach((name) => track.addEventListener(name, stop, { passive: true }));
    return () => events.forEach((name) => track.removeEventListener(name, stop));
  }, [trackRef, stopped]);

  useEffect(() => {
    if (stopped || pages < 2 || reducedMotion()) return undefined;
    const timer = setTimeout(() => {
      if (!document.hidden) goTo((active + 1) % pages);
    }, delay);
    return () => clearTimeout(timer);
  }, [stopped, pages, active, goTo, delay]);

  return () => setStopped(true);
}

// Flechas a los lados de la fila para pasar de página con el mouse. La que no lleva a ningún lado se oculta.
export function CarouselArrows({ pages, active, goTo, label }) {
  if (pages < 2) return null;
  return (
    <>
      <button
        type="button"
        className="carousel-arrow is-prev"
        aria-label={`${label}: página anterior`}
        disabled={active === 0}
        onClick={() => goTo(active - 1)}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="carousel-arrow is-next"
        aria-label={`${label}: página siguiente`}
        disabled={active >= pages - 1}
        onClick={() => goTo(active + 1)}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </>
  );
}

export function CarouselDots({ pages, active, goTo, label, onSelect }) {
  if (pages < 2) return null;
  return (
    <div className="carousel-dots" role="group" aria-label={label}>
      {Array.from({ length: pages }, (_, index) => (
        <button
          key={index}
          type="button"
          className={index === active ? 'carousel-dot is-active' : 'carousel-dot'}
          aria-label={`Ir a la página ${index + 1} de ${pages}`}
          aria-current={index === active ? 'true' : undefined}
          onClick={() => {
            onSelect?.();
            goTo(index);
          }}
        />
      ))}
    </div>
  );
}
