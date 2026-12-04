import React, { useId, useRef } from 'react';
import { DayTideData } from '../utils/tideService';
import { DayHikePlan } from '../utils/hikeTiming';
import {
  DayEndStepOptions,
  WAYPOINT_BY_ID,
  getWaypointDistanceMiles,
} from '../data/trailData';
import { formatDisplayDate } from '../utils/permitUtils';
import { formatMinutesAsTime, getDaylightForDate } from '../utils/solarUtils';
import { getMoonPhase } from '../utils/moonUtils';
import {
  Sun,
  Moon,
  Footprints,
  RotateCcw,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface TideChartProps {
  dateStr: string;
  dayNumber: number;
  fromId: string;
  toId: string;
  stepOptions: DayEndStepOptions | null;
  onSlideDayEnd: (boundaryDayIdx: number, newEndWaypointId: string) => void;
  dayData: DayTideData | undefined;
  dayPlan: DayHikePlan;
  onChangeDayStart: (mins: number) => void;
  onResetDayStart: () => void;
  selectedMinutes: number;
  onSelectMinutes: (mins: number) => void;
}

const W = 720;
const H = 232;
const PAD_L = 44;
const PAD_R = 16;
const PAD_T = 24;
const PAD_B = 30;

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

export const TideChart: React.FC<TideChartProps> = ({
  dateStr,
  dayNumber,
  fromId,
  toId,
  stepOptions,
  onSlideDayEnd,
  dayData,
  dayPlan,
  onChangeDayStart,
  onResetDayStart,
  selectedMinutes,
  onSelectMinutes,
}) => {
  const gradId = useId().replace(/:/g, '');
  const clipId = `${gradId}-clip`;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const daylight = getDaylightForDate(dateStr);
  const moon = getMoonPhase(dateStr);

  const fromWp = WAYPOINT_BY_ID[fromId];
  const toWp = WAYPOINT_BY_ID[toId];
  const legMiles = getWaypointDistanceMiles(fromId, toId);

  const points = dayData?.points ?? [];
  const extremes = dayData?.extremes ?? [];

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

  const handlePointer = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(PAD_L, Math.min(W - PAD_R, relX));
    const mins = Math.round((((clamped - PAD_L) / plotW) * 1434) / 6) * 6;
    onSelectMinutes(Math.max(0, Math.min(1434, mins)));
  };

  const closestPt =
    points.length > 0
      ? points.reduce((best, p) =>
          Math.abs(p.minutes - selectedMinutes) < Math.abs(best.minutes - selectedMinutes)
            ? p
            : best
        )
      : null;

  const planColor = statusColor(dayPlan.overallStatus);
  const startX = xForMin(dayPlan.startMinutes);

  return (
    <div className="overview-day-detail-inner">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 8,
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              fontSize: '0.9rem',
              fontWeight: 600,
            }}
          >
            <span style={{ color: 'var(--accent-ocean)' }}>Day {dayNumber} Detail</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span>{formatDisplayDate(dateStr)}</span>
            {fromWp && toWp && (
              <>
                <span style={{ color: 'var(--text-muted)' }}>·</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                    fontWeight: 500,
                  }}
                >
                  {stepOptions && stepOptions.isAdjustingStartOfFinalDay ? (
                    <>
                      <span className="endpoint-stepper">
                        <button
                          type="button"
                          className="endpoint-stepper-btn"
                          disabled={!stepOptions.prevLocation}
                          title={
                            stepOptions.prevLocation
                              ? `Slide start camp back to ${stepOptions.prevLocation.name}`
                              : 'No earlier camp available after previous day start'
                          }
                          onClick={() => {
                            if (stepOptions.prevLocation) {
                              onSlideDayEnd(
                                stepOptions.boundaryDayIdx,
                                stepOptions.prevLocation.id
                              );
                            }
                          }}
                        >
                          <ChevronLeft size={13} />
                        </button>
                        <span className="endpoint-stepper-label">
                          {fromWp.name.replace(' (Shelter Cove)', '')}
                        </span>
                        <button
                          type="button"
                          className="endpoint-stepper-btn"
                          disabled={!stepOptions.nextLocation}
                          title={
                            stepOptions.nextLocation
                              ? `Slide start camp forward to ${stepOptions.nextLocation.name}`
                              : 'No further camp before trailhead terminus'
                          }
                          onClick={() => {
                            if (stepOptions.nextLocation) {
                              onSlideDayEnd(
                                stepOptions.boundaryDayIdx,
                                stepOptions.nextLocation.id
                              );
                            }
                          }}
                        >
                          <ChevronRight size={13} />
                        </button>
                      </span>
                      <ArrowRight size={12} style={{ opacity: 0.7 }} />
                      <span>{toWp.name.replace(' (Shelter Cove)', '')}</span>
                    </>
                  ) : stepOptions ? (
                    <>
                      <span>{fromWp.name.replace(' (Shelter Cove)', '')}</span>
                      <ArrowRight size={12} style={{ opacity: 0.7 }} />
                      <span className="endpoint-stepper">
                        <button
                          type="button"
                          className="endpoint-stepper-btn"
                          disabled={!stepOptions.prevLocation}
                          title={
                            stepOptions.prevLocation
                              ? `Slide Day ${dayNumber} end back to ${stepOptions.prevLocation.name}`
                              : 'Already at first camp after today’s start'
                          }
                          onClick={() => {
                            if (stepOptions.prevLocation) {
                              onSlideDayEnd(
                                stepOptions.boundaryDayIdx,
                                stepOptions.prevLocation.id
                              );
                            }
                          }}
                        >
                          <ChevronLeft size={13} />
                        </button>
                        <span className="endpoint-stepper-label">
                          {toWp.name.replace(' (Shelter Cove)', '')}
                        </span>
                        <button
                          type="button"
                          className="endpoint-stepper-btn"
                          disabled={!stepOptions.nextLocation}
                          title={
                            stepOptions.nextLocation
                              ? `Slide Day ${dayNumber} end forward to ${stepOptions.nextLocation.name}`
                              : 'Blocked by next day’s camp — advance next day first'
                          }
                          onClick={() => {
                            if (stepOptions.nextLocation) {
                              onSlideDayEnd(
                                stepOptions.boundaryDayIdx,
                                stepOptions.nextLocation.id
                              );
                            }
                          }}
                        >
                          <ChevronRight size={13} />
                        </button>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{fromWp.name.replace(' (Shelter Cove)', '')}</span>
                      <ArrowRight size={12} style={{ opacity: 0.7 }} />
                      <span>{toWp.name.replace(' (Shelter Cove)', '')}</span>
                    </>
                  )}
                  <span>({legMiles} mi)</span>
                </span>
              </>
            )}
          </div>
          <div
            style={{
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              marginTop: 2,
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Sun size={12} color="#f59e0b" /> Daylight: {daylight.sunriseLabel} –{' '}
              {daylight.sunsetLabel}
            </span>
            <span
              title={`${moon.illuminationPct}% illuminated · ${moon.tideNote} tidal range`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <span>{moon.emoji}</span> {moon.name}
              {moon.tideNote !== 'Moderate' && (
                <span style={{ color: moon.tideNote === 'Spring Tide' ? '#2dd4bf' : '#94a3b8' }}>
                  ({moon.tideNote})
                </span>
              )}
            </span>
            {dayPlan.totalDurationMinutes > 0 && (
              <span className="mono" style={{ color: 'var(--text-muted)' }}>
                Hike window: {dayPlan.startLabel} → ~{dayPlan.endLabel}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* SVG Tide Chart */}
      <div style={{ width: '100%', overflow: 'hidden' }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair' }}
          onClick={handlePointer}
          onMouseMove={(e) => {
            if (e.buttons === 1) handlePointer(e);
          }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(56, 189, 248, 0.35)" />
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
            fill="rgba(5, 10, 16, 0.55)"
          />
          <rect
            x={xForMin(daylight.sunsetMinutes)}
            y={PAD_T}
            width={Math.max(0, W - PAD_R - xForMin(daylight.sunsetMinutes))}
            height={plotH}
            fill="rgba(5, 10, 16, 0.55)"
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

          {/* Planned Zone Crossing Windows */}
          <g clipPath={`url(#${clipId})`}>
            {dayPlan.totalDurationMinutes > 0 && (
              <rect
                x={startX}
                y={H - PAD_B - 5}
                width={Math.max(3, xForMin(dayPlan.endMinutes) - startX)}
                height={4}
                rx={2}
                fill={planColor}
                opacity={0.75}
              />
            )}

            {dayPlan.zones.map((zc) => {
              const zx0 = xForMin(zc.plannedEntryMinutes);
              const zx1 = xForMin(zc.plannedExitMinutes);
              const threshY = yForFt(zc.zone.thresholdFt);
              const col = statusColor(zc.status);
              const labelX = Math.max(PAD_L + 56, Math.min(W - PAD_R - 72, (zx0 + zx1) / 2));
              return (
                <g key={zc.zone.id}>
                  <rect
                    x={zx0}
                    y={threshY}
                    width={Math.max(4, zx1 - zx0)}
                    height={Math.max(4, H - PAD_B - threshY)}
                    fill={col}
                    opacity={0.2}
                    stroke={col}
                    strokeWidth={1.3}
                  />
                  <text
                    x={labelX}
                    y={Math.max(PAD_T + 11, threshY - 5)}
                    textAnchor="middle"
                    fill={col}
                    fontSize={9.2}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {zc.segment.compactLabel} ({compactTime(zc.plannedEntryMinutes)}–
                    {compactTime(zc.plannedExitMinutes)})
                  </text>
                </g>
              );
            })}
          </g>

          {/* Zone Threshold lines */}
          {[
            { ft: 6.0, label: 'Z1 (6.0ft)', color: '#a78bfa' },
            { ft: 3.0, label: 'Z3 (3.0ft)', color: '#f59e0b' },
            { ft: 2.5, label: 'Z2 (2.5ft)', color: '#10b981' },
          ].map((th) => {
            const y = yForFt(th.ft);
            return (
              <g key={th.label}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke={th.color}
                  strokeWidth={1.2}
                  strokeDasharray="5 4"
                  opacity={0.75}
                />
                <text
                  x={W - PAD_R - 4}
                  y={y - 4}
                  textAnchor="end"
                  fill={th.color}
                  fontSize={9.5}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {th.label}
                </text>
              </g>
            );
          })}

          {/* Tide area & curve */}
          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {curvePath && (
            <path
              d={curvePath}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2.4}
              strokeLinecap="round"
            />
          )}

          {/* High / Low Extremes (clamped horizontally so labels never collide with Y-axis or right edge) */}
          {extremes.map((ex, i) => {
            const x = xForMin(ex.minutes);
            const y = yForFt(ex.heightFt);
            const isLow = ex.type === 'L';
            const labelX = Math.max(PAD_L + 46, Math.min(W - PAD_R - 46, x));
            return (
              <g key={i}>
                <circle
                  cx={x}
                  cy={y}
                  r={3.5}
                  fill={isLow ? '#10b981' : '#f43f5e'}
                  stroke="#0b1218"
                  strokeWidth={1.2}
                />
                <text
                  x={labelX}
                  y={isLow ? Math.min(H - PAD_B - 6, y + 13) : Math.max(PAD_T - 4, y - 7)}
                  textAnchor="middle"
                  fill={isLow ? '#2dd4bf' : '#fda4af'}
                  fontSize={9.5}
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {ex.heightFt.toFixed(1)}ft (
                  {formatMinutesAsTime(ex.minutes).replace(':00 ', '').replace(' ', '')})
                </text>
              </g>
            );
          })}

          {/* Planned Day Departure Marker (badge anchored near bottom so it never overlaps Z1 line at top) */}
          <g>
            <line
              x1={startX}
              y1={PAD_T}
              x2={startX}
              y2={H - PAD_B}
              stroke={planColor}
              strokeWidth={1.6}
              strokeDasharray="4 2"
            />
            <rect
              x={Math.max(PAD_L + 2, Math.min(W - PAD_R - 70, startX - 35))}
              y={H - PAD_B - 22}
              width={70}
              height={15}
              rx={4}
              fill="rgba(11, 18, 24, 0.92)"
              stroke={planColor}
              strokeWidth={1.2}
            />
            <text
              x={Math.max(PAD_L + 37, Math.min(W - PAD_R - 35, startX))}
              y={H - PAD_B - 11.5}
              textAnchor="middle"
              fill={planColor}
              fontSize={8.8}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              Start {compactTime(dayPlan.startMinutes)}
            </text>
          </g>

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
                y={H - 8}
                textAnchor="middle"
                fill="#6c8296"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
              >
                {label}
              </text>
            );
          })}

          {/* Selected Map Inspection Time Cursor */}
          <line
            x1={xForMin(selectedMinutes)}
            y1={PAD_T}
            x2={xForMin(selectedMinutes)}
            y2={H - PAD_B}
            stroke="#eef4f8"
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
          {closestPt && (
            <circle
              cx={xForMin(closestPt.minutes)}
              cy={yForFt(closestPt.heightFt)}
              r={5.5}
              fill="#eef4f8"
              stroke="#38bdf8"
              strokeWidth={2.5}
            />
          )}
        </svg>
      </div>

      {/* Synced Day Start Time + Map Scrubber Controls */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          marginTop: 8,
          paddingTop: 10,
          borderTop: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-primary)',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              minWidth: 132,
            }}
          >
            <Footprints size={14} color={planColor} />
            Day {dayNumber} Start:
          </span>
          <input
            type="range"
            min={0}
            max={1380}
            step={6}
            value={dayPlan.startMinutes}
            onChange={(e) => onChangeDayStart(Number(e.target.value))}
            style={{ flex: 1, minWidth: 140, accentColor: planColor, cursor: 'pointer' }}
          />
          <span
            className="mono"
            style={{ fontSize: '0.84rem', fontWeight: 600, minWidth: 74, textAlign: 'right' }}
          >
            {dayPlan.startLabel}
          </span>
          {dayPlan.isUserAdjusted && (
            <button
              type="button"
              className="btn"
              style={{ fontSize: '0.72rem', padding: '3px 7px' }}
              onClick={onResetDayStart}
              title={`Snap back to optimal departure (${formatMinutesAsTime(dayPlan.optimalStartMinutes)})`}
            >
              <RotateCcw size={11} /> Optimal
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              minWidth: 132,
            }}
          >
            {selectedMinutes >= daylight.sunriseMinutes &&
            selectedMinutes <= daylight.sunsetMinutes ? (
              <Sun size={14} color="#f59e0b" />
            ) : (
              <Moon size={14} color="#94a3b8" />
            )}
            Inspect Map Tide:
          </span>
          <input
            type="range"
            min={0}
            max={1434}
            step={6}
            value={selectedMinutes}
            onChange={(e) => onSelectMinutes(Number(e.target.value))}
            style={{ flex: 1, minWidth: 140, accentColor: '#38bdf8', cursor: 'pointer' }}
          />
          <span
            className="mono"
            style={{
              fontSize: '0.82rem',
              color: 'var(--text-secondary)',
              fontWeight: 600,
              minWidth: 74,
              textAlign: 'right',
            }}
          >
            {formatMinutesAsTime(selectedMinutes)}
          </span>
        </div>
      </div>
    </div>
  );
};
