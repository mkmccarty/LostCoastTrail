import React, { useId, useRef, useState } from 'react';
import {
  Direction,
  ItineraryDayTemplate,
  getDayEndStepOptions,
} from '../data/trailData';
import { DayTideData } from '../utils/tideService';
import { DayHikePlan } from '../utils/hikeTiming';
import { addDaysYMD, formatShortDate } from '../utils/permitUtils';
import { formatMinutesAsTime, getDaylightForDate } from '../utils/solarUtils';
import { TideChart } from './TideChart';
import {
  Waves,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sliders,
} from 'lucide-react';

interface TripTideOverviewProps {
  startDateStr: string;
  direction: Direction;
  itinerary: ItineraryDayTemplate[];
  dayPlans: DayHikePlan[];
  tidesByDate: Record<string, DayTideData>;
  selectedDayIdx: number;
  onSelectDay: (dayIdx: number) => void;
  onSlideDayEnd: (boundaryDayIdx: number, newEndWaypointId: string) => void;
  onChangeDayStart: (dayIdx: number, startMinutes: number) => void;
  onResetDayStart: (dayIdx: number) => void;
  onResetAllDayStarts: () => void;
  selectedMinutes: number;
  onSelectMinutes: (mins: number) => void;
  source: 'noaa' | 'offline-estimate';
}

const W = 720;
const H = 220;
const PAD_L = 44;
const PAD_R = 16;
const PAD_T = 30;
const PAD_B = 26;

function statusColor(status: 'SAFE' | 'TIGHT' | 'IMPASSABLE' | 'NO_ZONES'): string {
  if (status === 'IMPASSABLE') return '#ef4444';
  if (status === 'TIGHT') return '#f59e0b';
  if (status === 'SAFE') return '#10b981';
  return '#38bdf8';
}

function compactTime(mins: number): string {
  return formatMinutesAsTime(mins)
    .replace(':00 ', '')
    .replace(' AM', 'a')
    .replace(' PM', 'p');
}

export const TripTideOverview: React.FC<TripTideOverviewProps> = ({
  startDateStr,
  direction,
  itinerary,
  dayPlans,
  tidesByDate,
  selectedDayIdx,
  onSelectDay,
  onSlideDayEnd,
  onChangeDayStart,
  onResetDayStart,
  onResetAllDayStarts,
  selectedMinutes,
  onSelectMinutes,
  source,
}) => {
  const gradId = useId().replace(/:/g, '');
  const clipId = `${gradId}-clip`;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingDayIdx, setDraggingDayIdx] = useState<number | null>(null);

  const numDays = Math.max(1, itinerary.length);
  const totalMinutes = numDays * 1440;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const dayColW = plotW / numDays;

  const endDateStr = addDaysYMD(startDateStr, numDays - 1);

  // Collect continuous points across all trip days
  const allTripPoints: Array<{ absMin: number; heightFt: number }> = [];
  const lowExtremes: Array<{ absMin: number; heightFt: number }> = [];

  for (let i = 0; i < numDays; i++) {
    const dStr = addDaysYMD(startDateStr, i);
    const dayData = tidesByDate[dStr];
    if (!dayData) continue;
    for (const p of dayData.points) {
      allTripPoints.push({ absMin: i * 1440 + p.minutes, heightFt: p.heightFt });
    }
    for (const ex of dayData.extremes) {
      if (ex.type === 'L') {
        lowExtremes.push({ absMin: i * 1440 + ex.minutes, heightFt: ex.heightFt });
      }
    }
  }

  const minFt = Math.min(-2, ...allTripPoints.map((p) => p.heightFt), 0);
  const maxFt = Math.max(7.5, ...allTripPoints.map((p) => p.heightFt));

  const xForAbsMin = (absMin: number) => PAD_L + (absMin / totalMinutes) * plotW;
  const yForFt = (ft: number) => PAD_T + ((maxFt - ft) / (maxFt - minFt)) * plotH;

  const curvePath = allTripPoints
    .map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${xForAbsMin(p.absMin).toFixed(1)} ${yForFt(p.heightFt).toFixed(1)}`
    )
    .join(' ');

  const areaPath =
    allTripPoints.length > 0
      ? `${curvePath} L ${xForAbsMin(allTripPoints[allTripPoints.length - 1].absMin).toFixed(1)} ${yForFt(minFt).toFixed(1)} L ${xForAbsMin(allTripPoints[0].absMin).toFixed(1)} ${yForFt(minFt).toFixed(1)} Z`
      : '';

  const anyUserAdjusted = dayPlans.some((p) => p.isUserAdjusted);
  const anyImpassable = dayPlans.some((p) => p.overallStatus === 'IMPASSABLE');
  const anyTight = dayPlans.some((p) => p.overallStatus === 'TIGHT');

  const updateDayFromClientX = (dayIdx: number, clientX: number) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * W;
    const colStart = PAD_L + dayIdx * dayColW;
    const rel = Math.max(0, Math.min(dayColW, svgX - colStart));
    const rawMin = (rel / dayColW) * 1380;
    const snapped = Math.round(rawMin / 6) * 6;
    onChangeDayStart(dayIdx, Math.max(0, Math.min(1380, snapped)));
  };

  return (
    <div className="card">
      <div className="card-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 className="card-title">
            <Waves size={17} color="#2dd4bf" />
            Entire Trip Tide Overview · {numDays} Days ({formatShortDate(startDateStr)} –{' '}
            {formatShortDate(endDateStr)})
          </h2>
          <div
            style={{
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              marginTop: 2,
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span>
              Drag any day&apos;s start slider (or flag handle on the chart) to shift hike &amp; zone crossing windows
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {anyUserAdjusted && (
            <button
              type="button"
              className="btn"
              style={{ fontSize: '0.74rem', padding: '4px 9px' }}
              onClick={onResetAllDayStarts}
              title="Snap every day back to its optimal low-tide departure time"
            >
              <RotateCcw size={12} /> Auto-Optimize Starts
            </button>
          )}
          <span
            className={`badge ${
              anyImpassable ? 'badge-danger' : anyTight ? 'badge-tight' : 'badge-safe'
            }`}
          >
            {anyImpassable ? (
              <>
                <AlertTriangle size={12} /> Planned Crossing Impassable
              </>
            ) : anyTight ? (
              <>
                <Clock size={12} /> Tight Planned Margin
              </>
            ) : (
              <>
                <CheckCircle2 size={12} /> All Planned Crossings Safe
              </>
            )}
          </span>
          <span className={`badge ${source === 'noaa' ? 'badge-ocean' : 'badge-tight'}`}>
            {source === 'noaa' ? 'NOAA MLLW' : 'Offline Est.'}
          </span>
        </div>
      </div>

      {/* Multi-Day Continuous Tide SVG */}
      <div style={{ width: '100%', overflow: 'hidden', userSelect: 'none' }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            cursor: draggingDayIdx !== null ? 'ew-resize' : 'default',
            touchAction: 'pan-y',
          }}
          onPointerMove={(e) => {
            if (draggingDayIdx !== null) {
              updateDayFromClientX(draggingDayIdx, e.clientX);
            }
          }}
          onPointerUp={() => setDraggingDayIdx(null)}
          onPointerCancel={() => setDraggingDayIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.32)" />
              <stop offset="100%" stopColor="rgba(56, 189, 248, 0.02)" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect x={PAD_L} y={PAD_T} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          {/* Day Columns: active highlight, nighttime shading, clickable headers */}
          {dayPlans.map((plan, idx) => {
            const colX = PAD_L + idx * dayColW;
            const daylight = getDaylightForDate(plan.dateStr);
            const isSelected = idx === selectedDayIdx;
            const sunriseX = xForAbsMin(idx * 1440 + daylight.sunriseMinutes);
            const sunsetX = xForAbsMin(idx * 1440 + daylight.sunsetMinutes);
            const colEnd = colX + dayColW;

            return (
              <g key={plan.dayNumber}>
                {/* Active day backdrop */}
                {isSelected && (
                  <rect
                    x={colX}
                    y={PAD_T}
                    width={dayColW}
                    height={plotH}
                    fill="rgba(56, 189, 248, 0.07)"
                  />
                )}

                {/* Nighttime shading before sunrise & after sunset */}
                <rect
                  x={colX}
                  y={PAD_T}
                  width={Math.max(0, sunriseX - colX)}
                  height={plotH}
                  fill="rgba(5, 10, 16, 0.52)"
                />
                <rect
                  x={sunsetX}
                  y={PAD_T}
                  width={Math.max(0, colEnd - sunsetX)}
                  height={plotH}
                  fill="rgba(5, 10, 16, 0.52)"
                />

                {/* Clickable day column background to select day */}
                <rect
                  x={colX}
                  y={0}
                  width={dayColW}
                  height={H}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectDay(idx)}
                />

                {/* Day boundary line */}
                {idx > 0 && (
                  <line
                    x1={colX}
                    y1={6}
                    x2={colX}
                    y2={H - PAD_B}
                    stroke="rgba(148, 163, 184, 0.28)"
                    strokeWidth={1}
                  />
                )}

                {/* Active day top indicator bar */}
                {isSelected && (
                  <line
                    x1={colX + 2}
                    y1={4}
                    x2={colEnd - 2}
                    y2={4}
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />
                )}

                {/* Top Day Header Label */}
                <text
                  x={colX + dayColW / 2}
                  y={18}
                  textAnchor="middle"
                  fill={isSelected ? '#38bdf8' : '#eef4f8'}
                  fontSize={numDays >= 6 ? 9.5 : 10.5}
                  fontWeight={isSelected ? 700 : 600}
                  style={{ pointerEvents: 'none' }}
                >
                  D{plan.dayNumber} · {formatShortDate(plan.dateStr)}
                </text>

                {/* Noon tick at bottom */}
                <text
                  x={colX + dayColW / 2}
                  y={H - 8}
                  textAnchor="middle"
                  fill="#6c8296"
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  style={{ pointerEvents: 'none' }}
                >
                  12p
                </text>
              </g>
            );
          })}

          {/* Y-axis gridlines */}
          {[0, 2, 4, 6].map((ft) => {
            const y = yForFt(ft);
            return (
              <g key={ft} style={{ pointerEvents: 'none' }}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.14)"
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#6c8296"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {ft}ft
                </text>
              </g>
            );
          })}

          {/* Zone Threshold horizontal lines */}
          {[
            { ft: 6.0, label: 'Z1 6.0ft', color: '#a78bfa' },
            { ft: 3.0, label: 'Z3 3.0ft', color: '#f59e0b' },
            { ft: 2.5, label: 'Z2 2.5ft', color: '#10b981' },
          ].map((th) => {
            const y = yForFt(th.ft);
            return (
              <g key={th.label} style={{ pointerEvents: 'none' }}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke={th.color}
                  strokeWidth={1.1}
                  strokeDasharray="4 4"
                  opacity={0.7}
                />
                <text
                  x={W - PAD_R - 3}
                  y={y - 3}
                  textAnchor="end"
                  fill={th.color}
                  fontSize={8.8}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {th.label}
                </text>
              </g>
            );
          })}

          {/* Continuous Tide Curve & Area */}
          <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }}>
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

            {/* Planned Hike Bars & Zone Crossing Windows */}
            {dayPlans.map((plan, idx) => {
              const baseAbs = idx * 1440;
              const hikeX0 = xForAbsMin(baseAbs + plan.startMinutes);
              const hikeX1 = xForAbsMin(baseAbs + plan.endMinutes);

              return (
                <g key={`plan-${plan.dayNumber}`}>
                  {/* Hike duration span along bottom of plot */}
                  {plan.totalDurationMinutes > 0 && (
                    <rect
                      x={hikeX0}
                      y={H - PAD_B - 5}
                      width={Math.max(2, hikeX1 - hikeX0)}
                      height={4}
                      rx={2}
                      fill={statusColor(plan.overallStatus)}
                      opacity={0.75}
                    />
                  )}

                  {/* Each crossed zone's [entry, exit] window shaded against its threshold */}
                  {plan.zones.map((zc) => {
                    const zx0 = xForAbsMin(baseAbs + zc.plannedEntryMinutes);
                    const zx1 = xForAbsMin(baseAbs + zc.plannedExitMinutes);
                    const threshY = yForFt(zc.zone.thresholdFt);
                    const col = statusColor(zc.status);

                    return (
                      <g key={zc.zone.id}>
                        <rect
                          x={zx0}
                          y={threshY}
                          width={Math.max(3, zx1 - zx0)}
                          height={Math.max(4, H - PAD_B - threshY)}
                          fill={col}
                          opacity={0.24}
                          stroke={col}
                          strokeWidth={1.2}
                        />
                        <text
                          x={(zx0 + zx1) / 2}
                          y={Math.max(PAD_T + 11, threshY - 3)}
                          textAnchor="middle"
                          fill={col}
                          fontSize={8.5}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {zc.segment.compactLabel}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* Low tide dots */}
            {lowExtremes.map((ex, i) => {
              const x = xForAbsMin(ex.absMin);
              const y = yForFt(ex.heightFt);
              return (
                <g key={i}>
                  <circle
                    cx={x}
                    cy={y}
                    r={2.8}
                    fill="#10b981"
                    stroke="#0b1218"
                    strokeWidth={1}
                  />
                  {numDays <= 5 && (
                    <text
                      x={x}
                      y={Math.min(H - PAD_B - 6, y + 11)}
                      textAnchor="middle"
                      fill="#2dd4bf"
                      fontSize={8.2}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {ex.heightFt.toFixed(1)}&apos;
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Draggable Start-Time Flag Handles per Day */}
          {dayPlans.map((plan, idx) => {
            const startX = xForAbsMin(idx * 1440 + plan.startMinutes);
            const col = statusColor(plan.overallStatus);
            const isSel = idx === selectedDayIdx;

            return (
              <g
                key={`handle-${plan.dayNumber}`}
                style={{ cursor: 'ew-resize' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  onSelectDay(idx);
                  setDraggingDayIdx(idx);
                }}
              >
                {/* Invisible wider grab target */}
                <line
                  x1={startX}
                  y1={PAD_T}
                  x2={startX}
                  y2={H - PAD_B}
                  stroke="transparent"
                  strokeWidth={14}
                />
                {/* Visible vertical start line */}
                <line
                  x1={startX}
                  y1={PAD_T}
                  x2={startX}
                  y2={H - PAD_B}
                  stroke={isSel ? '#eef4f8' : col}
                  strokeWidth={isSel ? 1.8 : 1.3}
                  strokeDasharray="3 2"
                />
                {/* Flag pill at top of start line */}
                <rect
                  x={startX - 18}
                  y={PAD_T + 2}
                  width={36}
                  height={14}
                  rx={4}
                  fill="#0b1218"
                  stroke={col}
                  strokeWidth={isSel ? 1.6 : 1.1}
                />
                <text
                  x={startX}
                  y={PAD_T + 11.5}
                  textAnchor="middle"
                  fill="#eef4f8"
                  fontSize={8.2}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {compactTime(plan.startMinutes)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Connected Day Tabs + Selected Day Detail Panel */}
      <div className="overview-tabs-wrap">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            <Sliders size={12} color="#38bdf8" />
            Daily Hike Start Times &amp; Day Tabs
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Select a day tab to inspect &amp; fine-tune its tide curve below
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Trip days"
          className="overview-tabs-row"
          style={{
            gridTemplateColumns: `repeat(${numDays}, minmax(0, 1fr))`,
          }}
        >
          {dayPlans.map((plan, idx) => {
            const isSelected = idx === selectedDayIdx;
            const col = statusColor(plan.overallStatus);
            return (
              <div
                key={plan.dayNumber}
                role="tab"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={() => onSelectDay(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDay(idx);
                  }
                }}
                className={`overview-day-tab ${isSelected ? 'active' : ''}`}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4,
                    marginBottom: 4,
                  }}
                >
                  <span
                    className="mono"
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color: isSelected ? 'var(--accent-ocean)' : 'var(--text-primary)',
                    }}
                  >
                    Day {plan.dayNumber}
                  </span>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {plan.isUserAdjusted && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onResetDayStart(idx);
                        }}
                        title={`Reset to optimal (${formatMinutesAsTime(plan.optimalStartMinutes)})`}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          padding: 0,
                          cursor: 'pointer',
                          display: 'inline-flex',
                        }}
                      >
                        <RotateCcw size={11} />
                      </button>
                    )}
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: col,
                        display: 'inline-block',
                      }}
                      title={
                        plan.overallStatus === 'NO_ZONES'
                          ? 'No impassable tide zones on this day'
                          : `Planned status: ${plan.overallStatus}`
                      }
                    />
                  </span>
                </div>

                <div
                  className="mono"
                  style={{
                    fontSize: '0.79rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: 3,
                  }}
                >
                  {plan.startLabel}
                </div>

                <input
                  type="range"
                  min={0}
                  max={1380}
                  step={6}
                  value={plan.startMinutes}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    onSelectDay(idx);
                    onChangeDayStart(idx, Number(e.target.value));
                  }}
                  style={{
                    width: '100%',
                    accentColor: col,
                    cursor: 'pointer',
                    margin: '2px 0',
                  }}
                  aria-label={`Day ${plan.dayNumber} start time`}
                />

                <div
                  className="mono"
                  style={{
                    fontSize: '0.67rem',
                    color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    marginTop: 2,
                    lineHeight: 1.35,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={
                    plan.zones.length > 0
                      ? plan.zones
                          .map(
                            (z) =>
                              `${z.segment.compactLabel}: ${z.plannedEntryLabel} → ${z.plannedExitLabel} (${z.status})`
                          )
                          .join(' | ')
                      : `Arrive camp ~${plan.endLabel} (no tide zones)`
                  }
                >
                  {plan.zones.length > 0
                    ? plan.zones
                        .map(
                          (z) =>
                            `${z.segment.compactLabel} ${compactTime(z.plannedEntryMinutes)}`
                        )
                        .join(' · ')
                    : plan.totalDurationMinutes > 0
                      ? `Camp ~${compactTime(plan.endMinutes)}`
                      : 'Layover'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Day Detail Tab Panel */}
        {(() => {
          const activeDay = itinerary[selectedDayIdx] ?? itinerary[0];
          const activePlan = dayPlans[selectedDayIdx] ?? dayPlans[0];
          if (!activeDay || !activePlan) return null;
          const stepOptions = getDayEndStepOptions(itinerary, selectedDayIdx, direction);
          return (
            <div
              role="tabpanel"
              className={`overview-day-detail-panel ${
                selectedDayIdx === 0 ? 'flush-left' : ''
              } ${selectedDayIdx === numDays - 1 ? 'flush-right' : ''}`}
            >
              <TideChart
                dateStr={activePlan.dateStr}
                dayNumber={activeDay.dayNumber}
                fromId={activeDay.fromId}
                toId={activeDay.toId}
                stepOptions={stepOptions}
                onSlideDayEnd={onSlideDayEnd}
                dayData={tidesByDate[activePlan.dateStr]}
                dayPlan={activePlan}
                onChangeDayStart={(mins) => onChangeDayStart(selectedDayIdx, mins)}
                onResetDayStart={() => onResetDayStart(selectedDayIdx)}
                selectedMinutes={selectedMinutes}
                onSelectMinutes={onSelectMinutes}
              />
            </div>
          );
        })()}
      </div>
    </div>
  );
};
