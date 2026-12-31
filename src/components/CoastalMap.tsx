import React, { useId, useMemo, useState } from 'react';
import {
  Direction,
  ItineraryDayTemplate,
  TIDE_ZONES,
  TideZone,
  WAYPOINTS,
  WAYPOINT_BY_ID,
  Waypoint,
  getDirectionalMile,
} from '../data/trailData';
import {
  DayHikePlan,
  PlannedZoneCrossing,
  travelMinutesBetweenMiles,
} from '../utils/hikeTiming';
import { addDaysYMD, formatShortDate } from '../utils/permitUtils';
import { formatMinutesAsTime } from '../utils/solarUtils';
import {
  Compass,
  Droplets,
  Tent,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  ExternalLink,
} from 'lucide-react';

interface CoastalMapProps {
  direction: Direction;
  itinerary: ItineraryDayTemplate[];
  dayPlans: DayHikePlan[];
  activeFromId: string;
  activeToId: string;
  currentHeightFt: number | null;
  currentSlopeFtPerHr: number;
  selectedMinutes: number;
  selectedDateStr: string;
}

// Bounding box sized with extra east & south breathing room so lower-right labels never squeeze
const LAT_MAX = 40.315;
const LAT_MIN = 40.002;
const LON_MIN = -124.405;
const LON_MAX = -123.875;

const SVG_W = 490;
const SVG_H = 740;
const PAD_L = 44;
const PAD_R = 20;
const PAD_T = 28;
const PAD_B = 36;

function project(lat: number, lon: number): { x: number; y: number } {
  const xNorm = (lon - LON_MIN) / (LON_MAX - LON_MIN);
  const yNorm = (LAT_MAX - lat) / (LAT_MAX - LAT_MIN);
  return {
    x: PAD_L + xNorm * (SVG_W - PAD_L - PAD_R),
    y: PAD_T + yNorm * (SVG_H - PAD_T - PAD_B),
  };
}

function statusToVisual(status: 'SAFE' | 'TIGHT' | 'IMPASSABLE'): {
  color: string;
  label: string;
  passable: boolean;
} {
  if (status === 'IMPASSABLE') {
    return { color: '#ef4444', label: 'Impassable', passable: false };
  }
  if (status === 'TIGHT') {
    return { color: '#f59e0b', label: 'Tight Margin', passable: true };
  }
  return { color: '#10b981', label: 'Safe Crossing', passable: true };
}

function resolveDateWithOffset(baseDateStr: string, minutesFromMidnight: number): string {
  const dayOffset = Math.floor(minutesFromMidnight / 1440);
  const effectiveDate = dayOffset === 0 ? baseDateStr : addDaysYMD(baseDateStr, dayOffset);
  return formatShortDate(effectiveDate);
}

function compactClock(mins: number): string {
  return formatMinutesAsTime(mins)
    .replace(' AM', 'a')
    .replace(' PM', 'p');
}

interface WaypointScheduleMeta {
  isDayBreakCamp: boolean;
  nightNumbers: number[];
  scheduleLabel: string | null;
}

interface PlannedSegmentEntry {
  dayNumber: number;
  dateStr: string;
  crossing: PlannedZoneCrossing;
}

const TRAIL_GUIDE_LINKS = [
  {
    label: 'AllTrails',
    url: 'https://www.alltrails.com/trail/us/california/lost-coast-trail-mattole-to-black-sands-beach',
  },
  {
    label: 'Gaia GPS',
    url: 'https://www.gaiagps.com/hike/1831/black-sands-beach-via-lost-coast-trail/',
  },
  {
    label: 'onX Backcountry',
    url: 'https://www.onxmaps.com/backcountry/trails/hiking/us/california/the-lost-coast-trail-jx06pg48e6ko',
  },
];

export const CoastalMap: React.FC<CoastalMapProps> = ({
  direction,
  itinerary,
  dayPlans,
  activeFromId,
  activeToId,
  currentHeightFt,
  currentSlopeFtPerHr,
  selectedMinutes,
  selectedDateStr,
}) => {
  const uid = useId().replace(/:/g, '');
  const oceanGradId = `${uid}-ocean`;
  const landGradId = `${uid}-land`;

  const [selectedItem, setSelectedItem] = useState<
    { kind: 'zone'; zone: TideZone } | { kind: 'waypoint'; wp: Waypoint } | null
  >({ kind: 'zone', zone: TIDE_ZONES[1] });

  const projectedWaypoints = useMemo(
    () =>
      WAYPOINTS.map((wp) => ({
        ...wp,
        ...project(wp.lat, wp.lon),
      })),
    []
  );

  // Collect each zone's planned crossing segment(s) from the actual day(s) that hike it,
  // so selecting a different day tab never changes colors on other days' sections.
  const plannedByZoneId = useMemo(() => {
    const byZone: Record<'zone-1' | 'zone-2' | 'zone-3', PlannedSegmentEntry[]> = {
      'zone-1': [],
      'zone-2': [],
      'zone-3': [],
    };
    for (const plan of dayPlans) {
      for (const zc of plan.zones) {
        byZone[zc.zone.id].push({
          dayNumber: plan.dayNumber,
          dateStr: plan.dateStr,
          crossing: zc,
        });
      }
    }
    return byZone;
  }, [dayPlans]);

  const getZoneAggregateVisual = (zone: TideZone) => {
    const entries = plannedByZoneId[zone.id];
    if (!entries || entries.length === 0) {
      return { color: '#64748b', label: 'Unscheduled', passable: true };
    }
    if (entries.some((e) => e.crossing.status === 'IMPASSABLE')) {
      return statusToVisual('IMPASSABLE');
    }
    if (entries.some((e) => e.crossing.status === 'TIGHT')) {
      return statusToVisual('TIGHT');
    }
    return statusToVisual('SAFE');
  };

  // Compute live arrival / departure date & time and day-break camp status for each waypoint
  const waypointMetaById = useMemo(() => {
    const map: Record<string, WaypointScheduleMeta> = {};
    const nightMap: Record<string, number[]> = {};

    for (let i = 0; i < itinerary.length - 1; i++) {
      const campId = itinerary[i].toId;
      if (!nightMap[campId]) nightMap[campId] = [];
      nightMap[campId].push(i + 1);
    }

    const lastIdx = itinerary.length - 1;

    for (const wp of WAYPOINTS) {
      const nights = nightMap[wp.id] ?? [];
      const isDayBreakCamp = nights.length > 0;
      let scheduleLabel: string | null = null;

      if (itinerary.length > 0 && dayPlans.length === itinerary.length) {
        if (isDayBreakCamp) {
          let arrIdx = itinerary.findIndex(
            (d, idx) => idx < lastIdx && d.toId === wp.id && d.fromId !== wp.id
          );
          if (arrIdx === -1) {
            arrIdx = itinerary.findIndex((d, idx) => idx < lastIdx && d.toId === wp.id);
          }
          let depIdx = -1;
          for (let idx = itinerary.length - 1; idx >= 1; idx--) {
            if (itinerary[idx].fromId === wp.id && itinerary[idx].toId !== wp.id) {
              depIdx = idx;
              break;
            }
          }
          if (depIdx === -1) {
            depIdx = itinerary.findIndex((d, idx) => idx >= 1 && d.fromId === wp.id);
          }

          const arrPlan = dayPlans[Math.max(0, arrIdx)];
          const depPlan = dayPlans[Math.max(0, depIdx)];
          const arrStr = `${resolveDateWithOffset(arrPlan.dateStr, arrPlan.endMinutes)} ${compactClock(arrPlan.endMinutes)}`;
          const depStr = `${resolveDateWithOffset(depPlan.dateStr, depPlan.startMinutes)} ${compactClock(depPlan.startMinutes)}`;
          scheduleLabel = `${arrStr} → ${depStr}`;
        } else if (wp.id === itinerary[0].fromId) {
          const p0 = dayPlans[0];
          scheduleLabel = `${resolveDateWithOffset(p0.dateStr, p0.startMinutes)} · Dep ${compactClock(p0.startMinutes)}`;
        } else if (wp.id === itinerary[lastIdx].toId) {
          const pLast = dayPlans[lastIdx];
          scheduleLabel = `${resolveDateWithOffset(pLast.dateStr, pLast.endMinutes)} · Arr ${compactClock(pLast.endMinutes)}`;
        } else {
          for (let idx = 0; idx < itinerary.length; idx++) {
            const leg = itinerary[idx];
            const a = WAYPOINT_BY_ID[leg.fromId];
            const b = WAYPOINT_BY_ID[leg.toId];
            if (!a || !b || a.id === b.id) continue;
            const lo = Math.min(a.mileNtoS, b.mileNtoS);
            const hi = Math.max(a.mileNtoS, b.mileNtoS);
            if (wp.mileNtoS >= lo - 0.01 && wp.mileNtoS <= hi + 0.01) {
              const elapsed = Math.round(travelMinutesBetweenMiles(a.mileNtoS, wp.mileNtoS));
              const passMin = dayPlans[idx].startMinutes + elapsed;
              scheduleLabel = `${resolveDateWithOffset(dayPlans[idx].dateStr, passMin)} · ${compactClock(passMin)}`;
              break;
            }
          }
        }
      }

      map[wp.id] = {
        isDayBreakCamp,
        nightNumbers: nights,
        scheduleLabel,
      };
    }

    return map;
  }, [itinerary, dayPlans]);

  const trailPolyline = useMemo(
    () => projectedWaypoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    [projectedWaypoints]
  );

  // Land polygon (east of coastline)
  const landPolygon = useMemo(() => {
    const pts = projectedWaypoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    return `${SVG_W},0 ${SVG_W},${SVG_H} ${pts.slice().reverse().join(' ')} ${projectedWaypoints[0].x.toFixed(1)},0`;
  }, [projectedWaypoints]);

  // Active day segment
  const activeSegmentPoints = useMemo(() => {
    const idxA = projectedWaypoints.findIndex((w) => w.id === activeFromId);
    const idxB = projectedWaypoints.findIndex((w) => w.id === activeToId);
    if (idxA === -1 || idxB === -1) return '';
    const lo = Math.min(idxA, idxB);
    const hi = Math.max(idxA, idxB);
    return projectedWaypoints
      .slice(lo, hi + 1)
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
  }, [projectedWaypoints, activeFromId, activeToId]);

  // Interpolate any [mileLo, mileHi] range along the coastal trail
  const getMileRangePolyline = (mileLo: number, mileHi: number): string => {
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < projectedWaypoints.length - 1; i++) {
      const a = projectedWaypoints[i];
      const b = projectedWaypoints[i + 1];
      const segMin = a.mileNtoS;
      const segMax = b.mileNtoS;
      if (segMax < mileLo || segMin > mileHi) continue;

      const t0 = Math.max(0, (mileLo - segMin) / (segMax - segMin));
      const t1 = Math.min(1, (mileHi - segMin) / (segMax - segMin));
      pts.push({
        x: a.x + (b.x - a.x) * t0,
        y: a.y + (b.y - a.y) * t0,
      });
      pts.push({
        x: a.x + (b.x - a.x) * t1,
        y: a.y + (b.y - a.y) * t1,
      });
    }
    return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  };

  const zoneMidpoints = useMemo(() => {
    return TIDE_ZONES.map((z) => {
      const midMile = (z.mileStartNtoS + z.mileEndNtoS) / 2;
      for (let i = 0; i < projectedWaypoints.length - 1; i++) {
        const a = projectedWaypoints[i];
        const b = projectedWaypoints[i + 1];
        if (midMile >= a.mileNtoS && midMile <= b.mileNtoS) {
          const t = (midMile - a.mileNtoS) / (b.mileNtoS - a.mileNtoS);
          return {
            zone: z,
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
          };
        }
      }
      return { zone: z, x: 200, y: 300 };
    });
  }, [projectedWaypoints]);

  const tideTrend =
    currentSlopeFtPerHr < -0.05
      ? 'Receding ↓'
      : currentSlopeFtPerHr > 0.05
        ? 'Rising ↑'
        : 'Slack ~';

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card-header" style={{ marginBottom: 0 }}>
        <h2 className="card-title">
          <Compass size={17} color="#38bdf8" />
          Coastal Tide Map (24.6 mi)
        </h2>
        <span
          className="badge badge-ocean mono"
          title="Inspected tide on currently selected day tab"
        >
          {formatShortDate(selectedDateStr)} {compactClock(selectedMinutes)} ·{' '}
          {currentHeightFt !== null ? `${currentHeightFt.toFixed(1)} ft` : '—'} · {tideTrend}
        </span>
      </div>

      {/* Legend */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          fontSize: '0.73rem',
          color: 'var(--text-secondary)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 4, background: '#10b981', borderRadius: 2 }} />
          Safe Crossing
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 4, background: '#f59e0b', borderRadius: 2 }} />
          Tight Margin
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 4, background: '#ef4444', borderRadius: 2 }} />
          Impassable
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 10, height: 4, background: '#38bdf8', borderRadius: 2 }} />
          Selected Day Leg
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Tent size={12} color="#fbbf24" />
          Day-Break Camp
        </span>
      </div>

      {/* SVG Map */}
      <div
        style={{
          position: 'relative',
          borderRadius: 10,
          overflow: 'hidden',
          border: '1px solid var(--border)',
          background: '#081521',
        }}
      >
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
        >
          <defs>
            <linearGradient id={oceanGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#071524" />
              <stop offset="100%" stopColor="#0c263b" />
            </linearGradient>
            <linearGradient id={landGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#142420" />
              <stop offset="100%" stopColor="#1a2c24" />
            </linearGradient>
          </defs>

          {/* Ocean */}
          <rect x={0} y={0} width={SVG_W} height={SVG_H} fill={`url(#${oceanGradId})`} />

          {/* Subtle bathymetry waves */}
          {[0.14, 0.28, 0.42].map((f, idx) => (
            <path
              key={idx}
              d={`M ${SVG_W * f - 40} 0 Q ${SVG_W * f - 20} ${SVG_H * 0.35}, ${SVG_W * f + 20} ${SVG_H * 0.65} T ${SVG_W * f + 50} ${SVG_H}`}
              fill="none"
              stroke="rgba(56, 189, 248, 0.08)"
              strokeWidth={1.2}
              strokeDasharray="4 6"
            />
          ))}

          {/* Landmass */}
          <polygon points={landPolygon} fill={`url(#${landGradId})`} />

          {/* King Range topographic contour hints */}
          <path
            d={`M 260 30 Q 300 210, 350 380 T 450 700`}
            fill="none"
            stroke="rgba(45, 212, 191, 0.08)"
            strokeWidth={1.5}
          />
          <path
            d={`M 320 10 Q 360 190, 405 350 T 478 650`}
            fill="none"
            stroke="rgba(45, 212, 191, 0.06)"
            strokeWidth={1.2}
          />

          {/* Labels for Ocean & King Range */}
          <text
            x={24}
            y={SVG_H - 28}
            fill="rgba(56, 189, 248, 0.35)"
            fontSize={11}
            fontWeight={600}
            letterSpacing="0.16em"
          >
            PACIFIC OCEAN
          </text>
          <text
            x={305}
            y={82}
            fill="rgba(45, 212, 191, 0.32)"
            fontSize={10}
            fontWeight={600}
            letterSpacing="0.14em"
          >
            KING RANGE NCA
          </text>

          {/* Direction indicator */}
          <g transform="translate(18, 18)">
            <rect
              x={0}
              y={0}
              width={118}
              height={25}
              rx={6}
              fill="rgba(11, 18, 24, 0.85)"
              stroke="rgba(56, 189, 248, 0.35)"
            />
            <text x={10} y={16.5} fill="#38bdf8" fontSize={11} fontWeight={600}>
              {direction === 'N_TO_S' ? '↓ Hiking N → S' : '↑ Hiking S → N'}
            </text>
          </g>

          {/* Base trail line */}
          <polyline
            points={trailPolyline}
            fill="none"
            stroke="#475569"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Active Day Leg highlight */}
          {activeSegmentPoints && (
            <polyline
              points={activeSegmentPoints}
              fill="none"
              stroke="rgba(56, 189, 248, 0.55)"
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Impassable Tide Zone Segments (each colored by the actual day & start time that hikes it) */}
          {TIDE_ZONES.map((zone) => {
            const entries = plannedByZoneId[zone.id];
            const isSel = selectedItem?.kind === 'zone' && selectedItem.zone.id === zone.id;

            if (!entries || entries.length === 0) {
              const pts = getMileRangePolyline(zone.mileStartNtoS, zone.mileEndNtoS);
              return (
                <g
                  key={zone.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedItem({ kind: 'zone', zone })}
                >
                  <polyline
                    points={pts}
                    fill="none"
                    stroke="#64748b"
                    strokeWidth={isSel ? 9 : 6.5}
                    strokeLinecap="round"
                    opacity={0.9}
                  />
                </g>
              );
            }

            return (
              <g
                key={zone.id}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelectedItem({ kind: 'zone', zone })}
              >
                {entries.map((entry, sIdx) => {
                  const seg = entry.crossing.segment;
                  const lo = Math.min(seg.entryMile, seg.exitMile);
                  const hi = Math.max(seg.entryMile, seg.exitMile);
                  const pts = getMileRangePolyline(lo, hi);
                  const vis = statusToVisual(entry.crossing.status);
                  return (
                    <g key={`${zone.id}-${sIdx}`}>
                      <polyline
                        points={pts}
                        fill="none"
                        stroke={vis.color}
                        strokeWidth={isSel ? 9 : 6.5}
                        strokeLinecap="round"
                        opacity={0.95}
                      />
                      {!vis.passable && (
                        <polyline
                          points={pts}
                          fill="none"
                          stroke="#fff"
                          strokeWidth={1.5}
                          strokeDasharray="3 5"
                          opacity={0.7}
                        />
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Zone Callout Badges */}
          {zoneMidpoints.map(({ zone, x, y }) => {
            const st = getZoneAggregateVisual(zone);
            const isSel = selectedItem?.kind === 'zone' && selectedItem.zone.id === zone.id;
            return (
              <g
                key={`badge-${zone.id}`}
                transform={`translate(${x - 24}, ${y})`}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelectedItem({ kind: 'zone', zone })}
              >
                <rect
                  x={-48}
                  y={-12}
                  width={62}
                  height={22}
                  rx={5}
                  fill="#0b1218"
                  stroke={st.color}
                  strokeWidth={isSel ? 2 : 1.2}
                />
                <text
                  x={-17}
                  y={3}
                  textAnchor="middle"
                  fill={st.color}
                  fontSize={10}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  Z{zone.number} &lt;{zone.thresholdFt.toFixed(1)}ft
                </text>
              </g>
            );
          })}

          {/* Waypoint Markers, Day-Break Tents & Live Date/Time Labels */}
          {projectedWaypoints.map((wp) => {
            const meta = waypointMetaById[wp.id];
            const isDayBreak = meta?.isDayBreakCamp ?? false;
            const isEndpoint = wp.type === 'trailhead';
            const isActiveEnd = wp.id === activeFromId || wp.id === activeToId;
            const isSel = selectedItem?.kind === 'waypoint' && selectedItem.wp.id === wp.id;

            const showLabel =
              isEndpoint ||
              isActiveEnd ||
              isDayBreak ||
              [
                'punta-gorda',
                'sea-lion-gulch',
                'cooskie-creek',
                'randall-creek',
                'spanish-flat',
                'kinsey-creek',
                'big-flat',
                'miller-flat',
                'shipman-creek',
                'buck-creek',
                'gitchell-creek',
              ].includes(wp.id);

            const labelX = wp.x + (isDayBreak ? 13 : 10);

            return (
              <g
                key={wp.id}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelectedItem({ kind: 'waypoint', wp })}
              >
                {isDayBreak ? (
                  /* Day-Break Tent Icon Marker */
                  <g transform={`translate(${wp.x.toFixed(1)}, ${wp.y.toFixed(1)})`}>
                    <circle
                      cx={0}
                      cy={0}
                      r={9.5}
                      fill="#0b1218"
                      stroke={isActiveEnd ? '#38bdf8' : '#fbbf24'}
                      strokeWidth={isActiveEnd ? 2 : 1.5}
                    />
                    <path d="M -5.8 4.2 L 0 -5.2 L 5.8 4.2 Z" fill="#fbbf24" />
                    <path d="M -2.1 4.2 L 0 0.2 L 2.1 4.2 Z" fill="#0b1218" />
                    <path
                      d="M -1.3 -6.6 L 0 -4.8 L 1.3 -6.6"
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={1.1}
                      strokeLinecap="round"
                    />
                  </g>
                ) : (
                  <circle
                    cx={wp.x}
                    cy={wp.y}
                    r={isEndpoint ? 6 : isActiveEnd ? 5.5 : 3.8}
                    fill={
                      isEndpoint
                        ? '#38bdf8'
                        : isActiveEnd
                          ? '#2dd4bf'
                          : wp.hasCamp
                            ? '#e2e8f0'
                            : '#94a3b8'
                    }
                    stroke="#0b1218"
                    strokeWidth={1.8}
                  />
                )}

                {isSel && (
                  <circle
                    cx={wp.x}
                    cy={wp.y}
                    r={isDayBreak ? 12.5 : 9}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={1.5}
                  />
                )}

                {showLabel && (
                  <g>
                    <text
                      x={labelX}
                      y={wp.y - (meta?.scheduleLabel ? 1.5 : -3.5)}
                      fill={
                        isDayBreak
                          ? '#fde68a'
                          : isEndpoint || isActiveEnd
                            ? '#eef4f8'
                            : '#c2d3e0'
                      }
                      fontSize={isEndpoint ? 10.5 : 9.4}
                      fontWeight={isEndpoint || isActiveEnd || isDayBreak ? 700 : 600}
                    >
                      {wp.name.replace(' (Shelter Cove)', '')}
                      {isDayBreak && meta.nightNumbers.length > 0
                        ? ` (N${meta.nightNumbers.join(',')})`
                        : ''}
                    </text>

                    {meta?.scheduleLabel && (
                      <text
                        x={labelX}
                        y={wp.y + 9.5}
                        fill={
                          isDayBreak
                            ? '#fbbf24'
                            : isActiveEnd
                              ? '#38bdf8'
                              : '#7fa0b8'
                        }
                        fontSize={8.1}
                        fontWeight={500}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {meta.scheduleLabel}
                      </text>
                    )}
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Zone / Waypoint Inspector */}
      {selectedItem && (
        <div
          style={{
            background: 'var(--bg-panel-alt)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: '10px 12px',
            fontSize: '0.82rem',
          }}
        >
          {selectedItem.kind === 'zone' ? (
            (() => {
              const z = selectedItem.zone;
              const st = getZoneAggregateVisual(z);
              const entries = plannedByZoneId[z.id];
              const m1 = getDirectionalMile(z.mileStartNtoS, direction);
              const m2 = getDirectionalMile(z.mileEndNtoS, direction);
              const loMile = Math.min(m1, m2);
              const hiMile = Math.max(m1, m2);
              return (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {z.shortName} ({z.lengthMiles} mi)
                    </strong>
                    <span
                      className={`badge ${
                        !st.passable
                          ? 'badge-danger'
                          : st.label === 'Tight Margin'
                            ? 'badge-tight'
                            : 'badge-safe'
                      }`}
                    >
                      {!st.passable ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                      {st.label}
                    </span>
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: '0.75rem', color: 'var(--accent-ocean)', marginBottom: 4 }}
                  >
                    Mile {loMile}–{hiMile} ({direction === 'N_TO_S' ? 'N→S' : 'S→N'}) · Threshold
                    &lt; {z.thresholdFt.toFixed(1)} ft ·{' '}
                    {z.crossingHours < 1
                      ? `~${Math.round(z.crossingHours * 60)}m`
                      : `~${z.crossingHours} hr`}{' '}
                    @ 1 mph
                  </div>
                  {entries.length > 0 && (
                    <div
                      className="mono"
                      style={{
                        fontSize: '0.73rem',
                        color: 'var(--text-primary)',
                        marginBottom: 5,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      {entries.map((e, i) => (
                        <div key={i}>
                          Day {e.dayNumber} ({formatShortDate(e.dateStr)}):{' '}
                          {e.crossing.plannedEntryLabel} → {e.crossing.plannedExitLabel}
                          {e.crossing.maxHeightFt !== null
                            ? ` · max ${e.crossing.maxHeightFt.toFixed(1)} ft (${e.crossing.status})`
                            : ''}
                        </div>
                      ))}
                    </div>
                  )}
                  <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.79rem' }}>
                    {z.blmNote}
                  </p>
                </>
              );
            })()
          ) : (
            (() => {
              const wp = selectedItem.wp;
              const dirMile = getDirectionalMile(wp.mileNtoS, direction);
              const meta = waypointMetaById[wp.id];
              return (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)' }}>{wp.name}</strong>
                    <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-ocean)' }}>
                      Mile {dirMile} ({direction === 'N_TO_S' ? 'N→S' : 'S→N'})
                    </span>
                  </div>
                  {meta?.scheduleLabel && (
                    <div
                      className="mono"
                      style={{
                        fontSize: '0.75rem',
                        color: meta.isDayBreakCamp ? '#fbbf24' : 'var(--text-primary)',
                        marginBottom: 4,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      {meta.isDayBreakCamp ? (
                        <Tent size={13} color="#fbbf24" />
                      ) : (
                        <Clock size={13} color="#38bdf8" />
                      )}
                      <span>
                        {meta.isDayBreakCamp
                          ? `Night ${meta.nightNumbers.join(', ')} Camp: ${meta.scheduleLabel}`
                          : `Planned ETA: ${meta.scheduleLabel}`}
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      display: 'flex',
                      gap: 10,
                      marginBottom: 4,
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Droplets size={13} color={wp.hasWater ? '#38bdf8' : '#64748b'} />
                      {wp.hasWater ? 'Creek/Spring Water' : 'No Water'}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Tent size={13} color={wp.hasCamp ? '#10b981' : '#64748b'} />
                      {wp.hasCamp ? 'Camping Available' : 'No Camping'}
                    </span>
                  </div>
                  {wp.note && (
                    <p
                      style={{
                        margin: 0,
                        color: 'var(--text-secondary)',
                        fontSize: '0.79rem',
                        display: 'flex',
                        gap: 5,
                      }}
                    >
                      <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{wp.note}</span>
                    </p>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}

      {/* External Backpacking & Trail Map Links */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 6,
          paddingTop: 4,
          borderTop: '1px solid var(--border)',
        }}
      >
        <span
          style={{
            fontSize: '0.72rem',
            color: 'var(--text-secondary)',
            marginRight: 2,
          }}
        >
          Trail maps:
        </span>
        {TRAIL_GUIDE_LINKS.map((link) => (
          <a
            key={link.label}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn"
            style={{
              fontSize: '0.73rem',
              padding: '4px 8px',
              textDecoration: 'none',
            }}
          >
            {link.label}
            <ExternalLink size={11} style={{ opacity: 0.75 }} />
          </a>
        ))}
      </div>
    </div>
  );
};
