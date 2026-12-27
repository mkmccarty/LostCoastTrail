import React, { useEffect, useRef, useState } from 'react';
import { CandidateStartSummary } from '../utils/tripScorer';
import { addDaysYMD, formatShortDate, parseYMD } from '../utils/permitUtils';
import { useIsMobile } from '../hooks/useIsMobile';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Star,
  GripHorizontal,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface BestDatesStripProps {
  selectedStartDateStr: string;
  stripCenterDateStr: string;
  candidates: CandidateStartSummary[];
  loading: boolean;
  onSelectTile: (ymd: string, index: number) => void;
  onDragCenterTo: (newCenterYmd: string) => void;
}

const StarRating: React.FC<{ stars: 0 | 1 | 2 | 3; label: string }> = ({ stars, label }) => {
  if (stars === 0) {
    return (
      <span
        className="mono"
        title={label}
        style={{ fontSize: '0.68rem', color: 'var(--danger)', fontWeight: 600 }}
      >
        ✕ No window
      </span>
    );
  }
  const color = stars === 3 ? '#fbbf24' : stars === 2 ? '#38bdf8' : '#94a3b8';
  return (
    <span
      title={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
      }}
    >
      {[1, 2, 3].map((idx) => (
        <Star
          key={idx}
          size={11}
          fill={idx <= stars ? color : 'transparent'}
          color={idx <= stars ? color : '#334e68'}
        />
      ))}
    </span>
  );
};

export const BestDatesStrip: React.FC<BestDatesStripProps> = ({
  selectedStartDateStr,
  stripCenterDateStr,
  candidates,
  loading,
  onSelectTile,
  onDragCenterTo,
}) => {
  const isMobile = useIsMobile(768);
  const prevCenterRef = useRef<string>(stripCenterDateStr);
  const suppressNextAnimRef = useRef<boolean>(false);
  const [slideDir, setSlideDir] = useState<'left' | 'right' | null>(null);
  const [animKey, setAnimKey] = useState<number>(0);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const pointerDownRef = useRef<boolean>(false);
  const draggingRef = useRef<boolean>(false);
  const didDragRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragOffsetPx, setDragOffsetPx] = useState<number>(0);

  useEffect(() => {
    const prev = prevCenterRef.current;
    if (prev !== stripCenterDateStr) {
      if (suppressNextAnimRef.current) {
        suppressNextAnimRef.current = false;
        setSlideDir(null);
      } else {
        setSlideDir(stripCenterDateStr > prev ? 'right' : 'left');
        setAnimKey((k) => k + 1);
      }
      prevCenterRef.current = stripCenterDateStr;
    }
  }, [stripCenterDateStr]);

  const getTileStepPx = () => {
    const w = gridRef.current?.clientWidth ?? 910;
    return Math.max(120, w / 7);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isMobile) return;
    if (e.button !== 0) return;
    pointerDownRef.current = true;
    draggingRef.current = false;
    didDragRef.current = false;
    dragStartXRef.current = e.clientX;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDownRef.current) return;
    const dx = e.clientX - dragStartXRef.current;

    if (!draggingRef.current && Math.abs(dx) >= 6) {
      draggingRef.current = true;
      didDragRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unavailable
      }
    }

    if (!draggingRef.current) return;

    const step = getTileStepPx();
    if (dx <= -step * 0.75) {
      const daysToAdvance = Math.max(1, Math.floor(-dx / step));
      dragStartXRef.current -= daysToAdvance * step;
      suppressNextAnimRef.current = true;
      onDragCenterTo(addDaysYMD(stripCenterDateStr, daysToAdvance));
      setDragOffsetPx(e.clientX - dragStartXRef.current);
    } else if (dx >= step * 0.75) {
      const daysBack = Math.max(1, Math.floor(dx / step));
      dragStartXRef.current += daysBack * step;
      suppressNextAnimRef.current = true;
      onDragCenterTo(addDaysYMD(stripCenterDateStr, -daysBack));
      setDragOffsetPx(e.clientX - dragStartXRef.current);
    } else {
      setDragOffsetPx(dx);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDownRef.current) return;
    pointerDownRef.current = false;

    if (draggingRef.current) {
      draggingRef.current = false;
      setIsDragging(false);
      setDragOffsetPx(0);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      // Clear didDragRef on next tick so trailing click event is suppressed
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 0);
    }
  };

  const animClass =
    slideDir === 'right'
      ? 'strip-slide-right'
      : slideDir === 'left'
        ? 'strip-slide-left'
        : '';

  return (
    <div
      className="card"
      style={{
        padding: '12px 14px',
        marginBottom: 18,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Sparkles size={15} color="#2dd4bf" />
          <strong style={{ fontSize: '0.86rem' }}>
            Best Start Dates Around Selection (±3 Days)
          </strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            ★★★ Mid-day (≥90m from sunrise/sunset) · ★★☆ Good (≥30m) · ★☆☆ Near dawn/dusk
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {isMobile ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => onDragCenterTo(addDaysYMD(stripCenterDateStr, -3))}
                title="Previous dates"
                aria-label="Previous dates"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => onDragCenterTo(addDaysYMD(stripCenterDateStr, 3))}
                title="Next dates"
                aria-label="Next dates"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          ) : (
            <span
              style={{
                fontSize: '0.71rem',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <GripHorizontal size={12} /> Hold &amp; drag left/right to browse dates
            </span>
          )}
          {loading && (
            <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--accent-ocean)' }}>
              Evaluating 7-day window…
            </span>
          )}
        </div>
      </div>

      <div className={isMobile ? 'best-dates-scroll-wrap' : undefined} style={isMobile ? undefined : { overflow: 'hidden' }}>
        <div
          ref={gridRef}
          key={animKey}
          className={`best-dates-grid ${animClass}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          style={{
            cursor: isMobile ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: isMobile ? 'auto' : 'none',
            touchAction: isMobile ? 'auto' : 'pan-y',
            transform: dragOffsetPx !== 0 ? `translateX(${dragOffsetPx}px)` : undefined,
            transition: isDragging ? 'none' : 'transform 0.15s ease-out',
          }}
        >
          {candidates.map((c, idx) => {
            const isSelected = c.startDateStr === selectedStartDateStr;
            const weekday = parseYMD(c.startDateStr).toLocaleDateString('en-US', {
              weekday: 'short',
            });
            const statusColor =
              c.overallStatus === 'SAFE'
                ? 'var(--safe)'
                : c.overallStatus === 'TIGHT'
                  ? 'var(--tight)'
                  : 'var(--danger)';
            const statusBg =
              c.overallStatus === 'SAFE'
                ? 'var(--safe-bg)'
                : c.overallStatus === 'TIGHT'
                  ? 'var(--tight-bg)'
                  : 'var(--danger-bg)';

            return (
              <button
                key={c.startDateStr}
                type="button"
                className="best-dates-tile"
                onClick={() => {
                  if (didDragRef.current) return;
                  onSelectTile(c.startDateStr, idx);
                }}
                title={c.ratingLabel}
                style={{
                  textAlign: 'left',
                  background: isSelected ? 'rgba(56, 189, 248, 0.14)' : 'var(--bg-app)',
                  border: `1.5px solid ${
                    isSelected
                      ? 'var(--accent-ocean)'
                      : c.isBest
                        ? 'rgba(251, 191, 36, 0.55)'
                        : 'var(--border)'
                  }`,
                  borderRadius: 10,
                  padding: '8px 10px',
                  cursor: isDragging ? 'grabbing' : 'pointer',
                  color: 'var(--text-primary)',
                  fontFamily: 'inherit',
                  transition: 'border-color 0.15s ease, background 0.15s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4,
                  }}
                >
                  <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    {weekday}, {formatShortDate(c.startDateStr)}
                  </span>
                  {c.isBest && (
                    <span
                      style={{
                        fontSize: '0.64rem',
                        fontWeight: 700,
                        background: 'rgba(251, 191, 36, 0.18)',
                        color: '#fbbf24',
                        padding: '1px 5px',
                        borderRadius: 4,
                      }}
                    >
                      BEST
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <StarRating stars={c.stars} label={c.ratingLabel} />
                </div>

                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    color: statusColor,
                    background: statusBg,
                    padding: '2px 6px',
                    borderRadius: 5,
                    width: 'fit-content',
                  }}
                >
                  {c.overallStatus === 'SAFE' ? (
                    <CheckCircle2 size={11} />
                  ) : c.overallStatus === 'TIGHT' ? (
                    <Clock size={11} />
                  ) : (
                    <AlertTriangle size={11} />
                  )}
                  {c.impassableCount > 0
                    ? `${c.impassableCount} Impassable`
                    : c.tightCount > 0
                      ? `${c.safeCount}/${c.totalZones} Safe · ${c.tightCount} Tight`
                      : `${c.safeCount}/${c.totalZones} Safe`}
                </div>

                <div
                  className="mono"
                  style={{
                    fontSize: '0.68rem',
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {c.zone2Preview}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
