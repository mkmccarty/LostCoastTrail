import React, { useId, useRef } from 'react';
import { DayTideData, ZoneCrossingEvaluation } from '../utils/tideService';
import { PlannedZoneCrossing } from '../utils/hikeTiming';
import { formatMinutesAsTime, getDaylightForDate } from '../utils/solarUtils';

interface ZoneSectionTideGraphProps {
  dateStr: string;
  dayNumber: number;
  dayStartMinutes: number;
  dayData: DayTideData | undefined;
  planned: PlannedZoneCrossing;
  optimalEval: ZoneCrossingEvaluation;
  onChangeDayStart: (newStartMinutes: number) => void;
}

const W = 680;
const H = 156;
const PAD_L = 40;
const PAD_R = 14;
const PAD_T = 18;
const PAD_B = 24;

function statusColor(status: 'SAFE' | 'TIGHT' | 'IMPASSABLE'): string {
  if (status === 'IMPASSABLE') return '#ef4444';
  if (status === 'TIGHT') return '#f59e0b';
  return '#10b981';
}

function zoneAccent(num: 1 | 2 | 3): string {
  if (num === 1) return '#a78bfa';
  if (num === 2) return '#10b981';
  return '#f59e0b';
}

function compactTime(mins: number): string {
  return formatMinutesAsTime(mins)
    .replace(':00 ', '')
    .replace(' AM', 'a')
    .replace(' PM', 'p');
}

export const ZoneSectionTideGraph: React.FC<ZoneSectionTideGraphProps> = ({
  dateStr,
  dayNumber,
  dayStartMinutes,
  dayData,
  planned,
  optimalEval,
  onChangeDayStart,
}) => {
  const gradId = useId().replace(/:/g, '');
  const clipId = `${gradId}-clip`;
  const svgRef = useRef<SVGSVGElement | null>(null);

  const daylight = getDaylightForDate(dateStr);
  const points = dayData?.points ?? [];
  const extremes = dayData?.extremes ?? [];
  const { zone } = planned;

  const minFt = Math.min(-2, ...points.map((p) => p.heightFt), 0);
  const maxFt = Math.max(7.5, ...points.map((p) => p.heightFt));

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const xForMin = (m: number) => PAD_L + (m / 1440) * plotW;
  const yForFt = (ft: number) => PAD_T + ((maxFt - ft) / (maxFt - minFt)) * plotH;

  const curvePath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForMin(p.minutes).toFixed(1)} ${yForFt(p.heightFt).toFixed(1)}`
    )
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${curvePath} L ${xForMin(points[points.length - 1].minutes).toFixed(1)} ${yForFt(minFt).toFixed(1)} L ${xForMin(points[0].minutes).toFixed(1)} ${yForFt(minFt).toFixed(1)} Z`
      : '';

  const handleDragEntry = (e: React.MouseEvent<SVGSVGElement>) => {
    e.stopPropagation();
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
    const targetEntryMin = ((clamped - PAD_L) / plotW) * 1434;
    const desiredStart = Math.round((targetEntryMin - planned.approachMinutes) / 6) * 6;
    onChangeDayStart(Math.max(0, Math.min(1380, desiredStart)));
  };

  const crossColor = statusColor(planned.status);
  const zColor = zoneAccent(zone.number);
  const threshY = yForFt(zone.thresholdFt);

  const zx0 = xForMin(planned.plannedEntryMinutes);
  const zx1 = xForMin(planned.plannedExitMinutes);
  const startX = xForMin(dayStartMinutes);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        width: '100%',
        marginTop: 6,
        paddingTop: 8,
        borderTop: '1px solid rgba(35, 53, 70, 0.8)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          fontSize: '0.71rem',
          color: 'var(--text-muted)',
          marginBottom: 4,
        }}
      >
        <span>
          Day {dayNumber} Tide Curve for{' '}
          <strong style={{ color: 'var(--text-secondary)' }}>
            {planned.segment.displayLabel}
          </strong>{' '}
          · Click/drag graph to place zone entry time
        </span>
        <span className="mono">
          Depart {compactTime(dayStartMinutes)}
          {planned.approachMinutes > 0
            ? ` (+${Math.round((planned.approachMinutes / 60) * 10) / 10}h approach)`
            : ''}{' '}
          → Enter {planned.plannedEntryLabel}
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        style={{
          width: '100%',
          height: 'auto',
          display: 'block',
          cursor: 'ew-resize',
          userSelect: 'none',
        }}
        onClick={handleDragEntry}
        onMouseMove={(e) => {
          if (e.buttons === 1) handleDragEntry(e);
        }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(56, 189, 248, 0.28)" />
            <stop offset="100%" stopColor="rgba(56, 189, 248, 0.02)" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} />
          </clipPath>
        </defs>

        {/* Nighttime shading */}
        <rect
          x={PAD_L}
          y={PAD_T}
          width={Math.max(0, xForMin(daylight.sunriseMinutes) - PAD_L)}
          height={plotH}
          fill="rgba(5, 10, 16, 0.58)"
        />
        <rect
          x={xForMin(daylight.sunsetMinutes)}
          y={PAD_T}
          width={Math.max(0, W - PAD_R - xForMin(daylight.sunsetMinutes))}
          height={plotH}
          fill="rgba(5, 10, 16, 0.58)"
        />

        {/* Y-axis gridlines */}
        {[0, 2, 4, 6].map((ft) => {
          const y = yForFt(ft);
          return (
            <g key={ft}>
              <line
                x1={PAD_L}
                y1={y}
                x2={W - PAD_R}
                y2={y}
                stroke="rgba(148, 163, 184, 0.12)"
                strokeWidth={1}
              />
              <text
                x={PAD_L - 6}
                y={y + 3}
                textAnchor="end"
                fill="#6c8296"
                fontSize={9}
                fontFamily="JetBrains Mono, monospace"
              >
                {ft}ft
              </text>
            </g>
          );
        })}

        <g clipPath={`url(#${clipId})`}>
          {/* Full daylight passable window outline (if available) */}
          {optimalEval.windowStartMinutes !== null &&
            optimalEval.windowEndMinutes !== null && (
              <rect
                x={xForMin(optimalEval.windowStartMinutes)}
                y={threshY}
                width={Math.max(
                  3,
                  xForMin(optimalEval.windowEndMinutes) -
                    xForMin(optimalEval.windowStartMinutes)
                )}
                height={Math.max(4, H - PAD_B - threshY)}
                fill="rgba(45, 212, 191, 0.06)"
                stroke="rgba(45, 212, 191, 0.35)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
            )}

          {/* Approach connector line from Day Start to Zone Entry */}
          {planned.approachMinutes > 0 && (
            <line
              x1={startX}
              y1={H - PAD_B - 6}
              x2={zx0}
              y2={H - PAD_B - 6}
              stroke="#94a3b8"
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
          )}

          {/* Planned Crossing Window for this Zone */}
          <rect
            x={zx0}
            y={threshY}
            width={Math.max(4, zx1 - zx0)}
            height={Math.max(4, H - PAD_B - threshY)}
            fill={crossColor}
            opacity={0.24}
            stroke={crossColor}
            strokeWidth={1.5}
          />

          {/* Tide area & curve */}
          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {curvePath && (
            <path
              d={curvePath}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2}
              strokeLinecap="round"
            />
          )}

          {/* Day Departure vertical dashed line */}
          <line
            x1={startX}
            y1={PAD_T}
            x2={startX}
            y2={H - PAD_B}
            stroke="#e2e8f0"
            strokeWidth={1.2}
            strokeDasharray="2 3"
            opacity={0.8}
          />
        </g>

        {/* Zone-specific threshold line */}
        <line
          x1={PAD_L}
          y1={threshY}
          x2={W - PAD_R}
          y2={threshY}
          stroke={zColor}
          strokeWidth={1.5}
          strokeDasharray="5 3"
        />
        <text
          x={W - PAD_R - 4}
          y={threshY - 4}
          textAnchor="end"
          fill={zColor}
          fontSize={9}
          fontWeight={700}
          fontFamily="JetBrains Mono, monospace"
        >
          Max &lt;{zone.thresholdFt.toFixed(1)}ft
        </text>

        {/* Planned crossing window label */}
        <text
          x={Math.max(PAD_L + 48, Math.min(W - PAD_R - 48, (zx0 + zx1) / 2))}
          y={Math.max(PAD_T + 10, threshY - 4)}
          textAnchor="middle"
          fill={crossColor}
          fontSize={9}
          fontWeight={700}
          fontFamily="JetBrains Mono, monospace"
        >
          {compactTime(planned.plannedEntryMinutes)} → {compactTime(planned.plannedExitMinutes)}
          {planned.maxHeightFt !== null ? ` (pk ${planned.maxHeightFt.toFixed(1)}ft)` : ''}
        </text>

        {/* Low / High Extremes */}
        {extremes.map((ex, i) => {
          const x = xForMin(ex.minutes);
          const y = yForFt(ex.heightFt);
          const isLow = ex.type === 'L';
          return (
            <g key={i}>
              <circle
                cx={x}
                cy={y}
                r={3}
                fill={isLow ? '#10b981' : '#f43f5e'}
                stroke="#0b1218"
                strokeWidth={1}
              />
              {isLow && (
                <text
                  x={x}
                  y={Math.min(H - PAD_B - 3, y + 11)}
                  textAnchor="middle"
                  fill="#2dd4bf"
                  fontSize={8.5}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {ex.heightFt.toFixed(1)}ft ({compactTime(ex.minutes)})
                </text>
              )}
            </g>
          );
        })}

        {/* X-axis hours */}
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hr) => {
          const x = xForMin(hr * 60);
          const label =
            hr === 0 || hr === 24
              ? '12a'
              : hr === 12
                ? '12p'
                : hr < 12
                  ? `${hr}a`
                  : `${hr - 12}p`;
          return (
            <text
              key={hr}
              x={x}
              y={H - 6}
              textAnchor="middle"
              fill="#6c8296"
              fontSize={9}
              fontFamily="JetBrains Mono, monospace"
            >
              {label}
            </text>
          );
        })}
      </svg>
    </div>
  );
};
