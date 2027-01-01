import React, { useEffect, useRef, useState } from 'react';
import {
  getScreenFrame,
  PIXEL_RING,
  SCREEN_BACKGROUND,
  SCREEN_BAR_TRACK,
  type ScreenFrame,
} from '../game/screenTransition';

interface TransitionScreenProps {
  /** Contador que aumenta a cada transição */
  runId: number;
  /** Texto ao lado do anel (ex.: "Voltando para o Mundo...") */
  label: string;
  /** Chamado uma vez, com a tela já toda coberta: é aqui que a cena troca */
  onCovered: () => void;
}

/** A tela do carregamento de entrada, em versão curta, para trocar de cena. */
export const TransitionScreen: React.FC<TransitionScreenProps> = ({ runId, label, onCovered }) => {
  const [frame, setFrame] = useState<ScreenFrame | null>(null);
  const coveredRef = useRef(onCovered);

  useEffect(() => {
    coveredRef.current = onCovered;
  }, [onCovered]);

  useEffect(() => {
    if (runId <= 0) return;
    let raf = 0;
    let swapped = false;
    let framesAfterSwap = 0;
    let readyAt: number | null = null;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startedAt);
      // Dois quadros depois da troca a cena nova já foi montada e desenhada
      if (swapped && readyAt === null && ++framesAfterSwap >= 2) readyAt = elapsed;
      const next = getScreenFrame(elapsed, readyAt);
      if (next.shouldSwap && !swapped) {
        swapped = true;
        coveredRef.current();
      }
      if (next.phase === 'done') {
        setFrame(null);
        return;
      }
      setFrame(next);
      raf = requestAnimationFrame(tick);
    };

    setFrame(getScreenFrame(0, null));
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runId]);

  if (!frame) return null;

  return (
    <div
      data-testid="transition-screen"
      data-phase={frame.phase}
      role="status"
      className="fixed inset-0 z-50 select-none pointer-events-auto"
      style={{ backgroundColor: SCREEN_BACKGROUND, opacity: frame.opacity }}
    >
      <div className="absolute left-4 bottom-3 flex items-center gap-2.5">
        <svg
          width="22"
          height="22"
          viewBox="0 0 22 22"
          shapeRendering="crispEdges"
          aria-hidden="true"
          className="transition-screen-spinner shrink-0"
        >
          {PIXEL_RING.flatMap((row, y) =>
            [...row].map((cell, x) =>
              cell === '1' ? (
                <rect key={`${x}-${y}`} x={x * 2} y={y * 2} width="2" height="2" fill="#f5f5f5" />
              ) : null
            )
          )}
        </svg>
        <span className="text-[15px] font-black text-[#f8f8f8]">{label}</span>
      </div>
      <div
        className="absolute left-0 right-0 bottom-0 h-1"
        style={{ backgroundColor: SCREEN_BAR_TRACK }}
      >
        <div className="h-full bg-white" style={{ width: `${frame.progress * 100}%` }} />
      </div>
    </div>
  );
};
