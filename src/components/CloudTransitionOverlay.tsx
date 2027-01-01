import React, { useEffect, useRef, useState } from 'react';
import {
  CLOUD_TRANSITION_TIMINGS,
  getCloudTransitionFrame,
  type CloudTransitionFrame,
} from '../game/cloudTransition';

interface CloudTransitionOverlayProps {
  /** Monotonic counter incremented each time a transition should play */
  runId: number;
  /** Friendly subtitle shown softly in the clouds (e.g. "Viajando para...") */
  label?: string;
  /** Fired exactly once while the screen is fully blanketed in clouds */
  onMidpoint: () => void;
  /** Fired when clouds finish parting */
  onComplete: () => void;
}

const LEFT_PUFFS = [
  { x: -12, y: -6, w: 72, h: 42 },
  { x: 14, y: 18, w: 68, h: 40 },
  { x: -8, y: 42, w: 76, h: 46 },
  { x: 10, y: 66, w: 74, h: 48 },
];

const RIGHT_PUFFS = [
  { x: 40, y: -4, w: 72, h: 44 },
  { x: 18, y: 20, w: 70, h: 40 },
  { x: 36, y: 44, w: 76, h: 46 },
  { x: 22, y: 68, w: 74, h: 48 },
];

/**
 * Full-screen layered voxel cloud wipe transition (zero backdrop-blur over WebGL).
 * Softly blankets the viewport while the kingdom scene switches underneath, then parts smoothly.
 */
export const CloudTransitionOverlay: React.FC<CloudTransitionOverlayProps> = ({
  runId,
  label,
  onMidpoint,
  onComplete,
}) => {
  const [frame, setFrame] = useState<CloudTransitionFrame | null>(null);
  const midpointRef = useRef(onMidpoint);
  const completeRef = useRef(onComplete);

  useEffect(() => {
    midpointRef.current = onMidpoint;
  }, [onMidpoint]);

  useEffect(() => {
    completeRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (runId <= 0) return;
    let raf = 0;
    let swapped = false;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      const next = getCloudTransitionFrame(elapsed);
      if (next.shouldSwap && !swapped) {
        swapped = true;
        midpointRef.current();
      }
      if (next.phase === 'done') {
        setFrame(null);
        completeRef.current();
        return;
      }
      setFrame(next);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runId]);

  if (!frame) return null;

  const labelOpacity = Math.max(0, Math.min(1, (frame.coverage - 0.52) / 0.38));

  return (
    <div
      data-testid="cloud-transition-overlay"
      data-phase={frame.phase}
      data-coverage={frame.coverage.toFixed(2)}
      aria-live="polite"
      className="fixed inset-0 z-50 overflow-hidden pointer-events-auto select-none"
      style={{
        backgroundColor: `rgba(219, 232, 242, ${frame.veilOpacity.toFixed(3)})`,
      }}
    >
      {/* Left voxel cloud bank */}
      <div
        className="absolute inset-0 will-change-transform"
        style={{
          transform: `translate3d(${(frame.leftOffset * 100).toFixed(2)}%, 0, 0)`,
        }}
      >
        {LEFT_PUFFS.map((p, idx) => (
          <div
            key={`l-${idx}`}
            className="absolute rounded-[28px] bg-[#f4f7fa] border-b-[10px] border-[#c5d4e2] shadow-sm"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: `${p.w}%`,
              height: `${p.h}%`,
            }}
          />
        ))}
        <div
          className="absolute rounded-[22px] bg-[#ffffff]/80"
          style={{ left: '4%', top: '8%', width: '56%', height: '24%' }}
        />
        <div
          className="absolute rounded-[22px] bg-[#ffffff]/75"
          style={{ left: '12%', top: '52%', width: '50%', height: '22%' }}
        />
      </div>

      {/* Right voxel cloud bank */}
      <div
        className="absolute inset-0 will-change-transform"
        style={{
          transform: `translate3d(${(frame.rightOffset * 100).toFixed(2)}%, 0, 0)`,
        }}
      >
        {RIGHT_PUFFS.map((p, idx) => (
          <div
            key={`r-${idx}`}
            className="absolute rounded-[28px] bg-[#f4f7fa] border-b-[10px] border-[#c5d4e2] shadow-sm"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: `${p.w}%`,
              height: `${p.h}%`,
            }}
          />
        ))}
        <div
          className="absolute rounded-[22px] bg-[#ffffff]/80"
          style={{ left: '38%', top: '12%', width: '52%', height: '22%' }}
        />
        <div
          className="absolute rounded-[22px] bg-[#ffffff]/75"
          style={{ left: '34%', top: '56%', width: '54%', height: '20%' }}
        />
      </div>

      {/* Subtle centered destination text while clouds fully cover the viewport */}
      {label && labelOpacity > 0.02 && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ opacity: labelOpacity }}
        >
          <div className="px-5 py-2.5 rounded-lg bg-[#262d36]/92 border border-[#a89878]/70 text-[#eee8dc] text-sm font-bold tracking-wide shadow-md">
            {label}
          </div>
        </div>
      )}

      {/* Hidden metadata for automated checks */}
      <span className="sr-only" data-hold-ms={CLOUD_TRANSITION_TIMINGS.holdMs}>
        {label || 'Viajando entre reinos'}
      </span>
    </div>
  );
};
