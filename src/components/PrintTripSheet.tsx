import React, { useId, useMemo } from 'react';
import {
  Direction,
  ItineraryDayTemplate,
  TIDE_ZONES,
  TideZone,
  WAYPOINTS,
  WAYPOINT_BY_ID,
  ZONE_BY_ID,
  getWaypointDistanceMiles,
  getZoneLegSegment,
} from '../data/trailData';
import {
  DayHikePlan,
  PlannedZoneCrossing,
  travelMinutesBetweenMiles,
} from '../utils/hikeTiming';
import { DayTideData, evaluateZoneCrossing } from '../utils/tideService';
import {
  addDaysYMD,
  formatDisplayDate,
  formatShortDate,
  getPermitDetails,
} from '../utils/permitUtils';
import { formatMinutesAsTime, getDaylightForDate } from '../utils/solarUtils';
import { getMoonPhase } from '../utils/moonUtils';
import { CHECKLIST_ITEMS } from './TrailChecklistCard';
import { APP_VERSION } from '../version';

interface PrintTripSheetProps {
  startDateStr: string;
  direction: Direction;
  itinerary: ItineraryDayTemplate[];
  dayPlans: DayHikePlan[];
  tidesByDate: Record<string, DayTideData>;
  groupSize: number;
  checklistChecked: Record<string, boolean>;
  shareUrl: string;
  source: 'noaa' | 'offline-estimate';
}

// Print Map geometry
const LAT_MAX = 40.315;
const LAT_MIN = 40.002;
const LON_MIN = -124.405;
const LON_MAX = -123.875;
const MAP_W = 470;
const MAP_H = 690;
const MAP_PAD_L = 42;
const MAP_PAD_R = 18;
const MAP_PAD_T = 24;
const MAP_PAD_B = 30;

function projectMap(lat: number, lon: number): { x: number; y: number } {
  const xNorm = (lon - LON_MIN) / (LON_MAX - LON_MIN);
  const yNorm = (LAT_MAX - lat) / (LAT_MAX - LAT_MIN);
  return {
    x: MAP_PAD_L + xNorm * (MAP_W - MAP_PAD_L - MAP_PAD_R),
    y: MAP_PAD_T + yNorm * (MAP_H - MAP_PAD_T - MAP_PAD_B),
  };
}

function printStatusColor(
  status: 'SAFE' | 'TIGHT' | 'IMPASSABLE' | 'NO_ZONES'
): string {
  if (status === 'IMPASSABLE') return '#dc2626';
  if (status === 'TIGHT') return '#d97706';
  if (status === 'SAFE') return '#059669';
  return '#0284c7';
}

function printStatusBg(
  status: 'SAFE' | 'TIGHT' | 'IMPASSABLE' | 'NO_ZONES'
): string {
  if (status === 'IMPASSABLE') return '#fef2f2';
  if (status === 'TIGHT') return '#fffbeb';
  if (status === 'SAFE') return '#ecfdf5';
  return '#f0f9ff';
}

function compactClock(mins: number): string {
  return formatMinutesAsTime(mins)
    .replace(' AM', 'a')
    .replace(' PM', 'p');
}

function ultraCompactClock(mins: number): string {
  return formatMinutesAsTime(mins)
    .replace(':00 ', '')
    .replace(' AM', 'a')
    .replace(' PM', 'p');
}

function resolveDateWithOffset(baseDateStr: string, minutesFromMidnight: number): string {
  const dayOffset = Math.floor(minutesFromMidnight / 1440);
  const effectiveDate = dayOffset === 0 ? baseDateStr : addDaysYMD(baseDateStr, dayOffset);
  return formatShortDate(effectiveDate);
}

export const PrintTripSheet: React.FC<PrintTripSheetProps> = ({
  startDateStr,
  direction,
  itinerary,
  dayPlans,
  tidesByDate,
  groupSize,
  checklistChecked,
  shareUrl,
  source,
}) => {
  const uid = useId().replace(/:/g, '');
  const numDays = Math.max(1, itinerary.length);
  const endDateStr = addDaysYMD(startDateStr, numDays - 1);
  const permit = getPermitDetails(startDateStr);
  const totalPermitCost = permit.reservationFee + permit.perPersonFee * groupSize;

  const anyImpassable = dayPlans.some((p) => p.overallStatus === 'IMPASSABLE');
  const anyTight = dayPlans.some((p) => p.overallStatus === 'TIGHT');
  const tripOverallStatus: 'SAFE' | 'TIGHT' | 'IMPASSABLE' = anyImpassable
    ? 'IMPASSABLE'
    : anyTight
      ? 'TIGHT'
      : 'SAFE';

  // Projected map points
  const projectedWaypoints = useMemo(
    () => WAYPOINTS.map((wp) => ({ ...wp, ...projectMap(wp.lat, wp.lon) })),
    []
  );

  const trailPolyline = useMemo(
    () => projectedWaypoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    [projectedWaypoints]
  );

  const landPolygon = useMemo(() => {
    const pts = projectedWaypoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    return `${MAP_W},0 ${MAP_W},${MAP_H} ${pts.slice().reverse().join(' ')} ${projectedWaypoints[0].x.toFixed(1)},0`;
  }, [projectedWaypoints]);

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
      pts.push({ x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 });
      pts.push({ x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 });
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
          return { zone: z, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
      }
      return { zone: z, x: 200, y: 300 };
    });
  }, [projectedWaypoints]);

  const plannedByZoneId = useMemo(() => {
    const byZone: Record<'zone-1' | 'zone-2' | 'zone-3', PlannedZoneCrossing[]> = {
      'zone-1': [],
      'zone-2': [],
      'zone-3': [],
    };
    for (const plan of dayPlans) {
      for (const zc of plan.zones) {
        byZone[zc.zone.id].push(zc);
      }
    }
    return byZone;
  }, [dayPlans]);

  const getZoneAggregateStatus = (zone: TideZone): 'SAFE' | 'TIGHT' | 'IMPASSABLE' => {
    const list = plannedByZoneId[zone.id];
    if (list.some((e) => e.status === 'IMPASSABLE')) return 'IMPASSABLE';
    if (list.some((e) => e.status === 'TIGHT')) return 'TIGHT';
    return 'SAFE';
  };

  const waypointMetaById = useMemo(() => {
    const map: Record<
      string,
      { isDayBreakCamp: boolean; nightNumbers: number[]; scheduleLabel: string | null }
    > = {};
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
          scheduleLabel = `${resolveDateWithOffset(arrPlan.dateStr, arrPlan.endMinutes)} ${compactClock(arrPlan.endMinutes)} → ${resolveDateWithOffset(depPlan.dateStr, depPlan.startMinutes)} ${compactClock(depPlan.startMinutes)}`;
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
      map[wp.id] = { isDayBreakCamp, nightNumbers: nights, scheduleLabel };
    }
    return map;
  }, [itinerary, dayPlans]);

  // Multi-day overview chart geometry
  const OV_W = 620;
  const OV_H = 165;
  const OV_PL = 36;
  const OV_PR = 12;
  const OV_PT = 22;
  const OV_PB = 20;
  const ovPlotW = OV_W - OV_PL - OV_PR;
  const ovPlotH = OV_H - OV_PT - OV_PB;
  const totalTripMins = numDays * 1440;

  const allTripPoints: Array<{ absMin: number; heightFt: number }> = [];
  for (let i = 0; i < numDays; i++) {
    const dStr = addDaysYMD(startDateStr, i);
    const dData = tidesByDate[dStr];
    if (!dData) continue;
    for (const p of dData.points) {
      allTripPoints.push({ absMin: i * 1440 + p.minutes, heightFt: p.heightFt });
    }
  }
  const ovMinFt = Math.min(-2, ...allTripPoints.map((p) => p.heightFt), 0);
  const ovMaxFt = Math.max(7.5, ...allTripPoints.map((p) => p.heightFt));
  const ovX = (absMin: number) => OV_PL + (absMin / totalTripMins) * ovPlotW;
  const ovY = (ft: number) => OV_PT + ((ovMaxFt - ft) / (ovMaxFt - ovMinFt)) * ovPlotH;
  const ovCurve = allTripPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${ovX(p.absMin).toFixed(1)} ${ovY(p.heightFt).toFixed(1)}`)
    .join(' ');
  const ovArea =
    allTripPoints.length > 0
      ? `${ovCurve} L ${ovX(allTripPoints[allTripPoints.length - 1].absMin).toFixed(1)} ${ovY(ovMinFt).toFixed(1)} L ${ovX(allTripPoints[0].absMin).toFixed(1)} ${ovY(ovMinFt).toFixed(1)} Z`
      : '';

  return (
    <div className="print-trip-sheet">
      {/* ==================== PAGE 1: EXECUTIVE SUMMARY, MAP, PERMIT & CHECKLIST ==================== */}
      <div className="print-header">
        <div>
          <h1 className="print-title">Lost Coast Trail · Tide &amp; Backcountry Plan</h1>
          <div className="print-subtitle">
            <strong>
              {formatDisplayDate(startDateStr)} – {formatDisplayDate(endDateStr)}
            </strong>{' '}
            · {numDays} Days · 24.6 mi ·{' '}
            {direction === 'N_TO_S'
              ? 'North → South (Mattole to Black Sands Beach)'
              : 'South → North (Black Sands Beach to Mattole)'}{' '}
            · NOAA #9418024 ({source === 'noaa' ? 'Live Predictions' : 'Harmonic Estimate'})
          </div>
        </div>
        <div
          className="print-status-pill"
          style={{
            color: printStatusColor(tripOverallStatus),
            background: printStatusBg(tripOverallStatus),
            borderColor: printStatusColor(tripOverallStatus),
          }}
        >
          {tripOverallStatus === 'IMPASSABLE'
            ? 'IMPASSABLE SECTION(S)'
            : tripOverallStatus === 'TIGHT'
              ? 'TIGHT TIDE MARGIN'
              : 'ALL PLANNED CROSSINGS SAFE'}
        </div>
      </div>

      <div className="print-share-link">
        <strong>Saved Plan Link:</strong> <span className="mono">{shareUrl}</span>
      </div>

      <div className="print-page1-grid">
        {/* Left Column: Coastal Map with Tents & Live ETAs */}
        <div className="print-box">
          <div className="print-box-title">Coastal Route, Day-Break Camps &amp; Planned ETAs</div>
          <div className="print-map-legend">
            <span>
              <i style={{ background: '#059669' }} /> Safe
            </span>
            <span>
              <i style={{ background: '#d97706' }} /> Tight
            </span>
            <span>
              <i style={{ background: '#dc2626' }} /> Impassable
            </span>
            <span>▲ Day-Break Camp</span>
          </div>
          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
            }}
          >
            {/* Ocean & Land */}
            <rect x={0} y={0} width={MAP_W} height={MAP_H} fill="#e0f2fe" />
            <polygon points={landPolygon} fill="#ecfdf5" stroke="#94a3b8" strokeWidth={0.8} />

            <text
              x={18}
              y={MAP_H - 18}
              fill="#0369a1"
              opacity={0.55}
              fontSize={10}
              fontWeight={700}
              letterSpacing="0.14em"
            >
              PACIFIC OCEAN
            </text>
            <text
              x={295}
              y={70}
              fill="#047857"
              opacity={0.55}
              fontSize={9.5}
              fontWeight={700}
              letterSpacing="0.12em"
            >
              KING RANGE NCA
            </text>

            {/* Direction pill */}
            <g transform="translate(14, 14)">
              <rect
                x={0}
                y={0}
                width={114}
                height={22}
                rx={4}
                fill="#ffffff"
                stroke="#0284c7"
                strokeWidth={1}
              />
              <text x={8} y={14.5} fill="#0369a1" fontSize={10} fontWeight={700}>
                {direction === 'N_TO_S' ? '↓ Hiking N → S' : '↑ Hiking S → N'}
              </text>
            </g>

            {/* Base Trail */}
            <polyline
              points={trailPolyline}
              fill="none"
              stroke="#64748b"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Tide Zone Segments */}
            {TIDE_ZONES.map((zone) => {
              const entries = plannedByZoneId[zone.id];
              if (entries.length === 0) {
                return (
                  <polyline
                    key={zone.id}
                    points={getMileRangePolyline(zone.mileStartNtoS, zone.mileEndNtoS)}
                    fill="none"
                    stroke="#64748b"
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                );
              }
              return (
                <g key={zone.id}>
                  {entries.map((zc, idx) => {
                    const lo = Math.min(zc.segment.entryMile, zc.segment.exitMile);
                    const hi = Math.max(zc.segment.entryMile, zc.segment.exitMile);
                    return (
                      <polyline
                        key={idx}
                        points={getMileRangePolyline(lo, hi)}
                        fill="none"
                        stroke={printStatusColor(zc.status)}
                        strokeWidth={6}
                        strokeLinecap="round"
                      />
                    );
                  })}
                </g>
              );
            })}

            {/* Zone Badges */}
            {zoneMidpoints.map(({ zone, x, y }) => {
              const st = getZoneAggregateStatus(zone);
              const col = printStatusColor(st);
              return (
                <g key={zone.id} transform={`translate(${x - 24}, ${y})`}>
                  <rect
                    x={-48}
                    y={-11}
                    width={60}
                    height={20}
                    rx={4}
                    fill="#ffffff"
                    stroke={col}
                    strokeWidth={1.3}
                  />
                  <text
                    x={-18}
                    y={3}
                    textAnchor="middle"
                    fill={col}
                    fontSize={9.2}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Z{zone.number} &lt;{zone.thresholdFt.toFixed(1)}ft
                  </text>
                </g>
              );
            })}

            {/* Waypoints, Day-Break Tents & Live ETAs */}
            {projectedWaypoints.map((wp) => {
              const meta = waypointMetaById[wp.id];
              const isDayBreak = meta?.isDayBreakCamp ?? false;
              const isEndpoint = wp.type === 'trailhead';
              const showLabel =
                isEndpoint ||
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

              const labelX = wp.x + (isDayBreak ? 12 : 9);

              return (
                <g key={wp.id}>
                  {isDayBreak ? (
                    <g transform={`translate(${wp.x.toFixed(1)}, ${wp.y.toFixed(1)})`}>
                      <circle
                        cx={0}
                        cy={0}
                        r={8.8}
                        fill="#fffbeb"
                        stroke="#b45309"
                        strokeWidth={1.5}
                      />
                      <path d="M -5.4 3.8 L 0 -4.8 L 5.4 3.8 Z" fill="#d97706" />
                      <path d="M -1.9 3.8 L 0 0.2 L 1.9 3.8 Z" fill="#fffbeb" />
                    </g>
                  ) : (
                    <circle
                      cx={wp.x}
                      cy={wp.y}
                      r={isEndpoint ? 5.5 : 3.6}
                      fill={isEndpoint ? '#0284c7' : wp.hasCamp ? '#0f172a' : '#64748b'}
                      stroke="#ffffff"
                      strokeWidth={1.4}
                    />
                  )}

                  {showLabel && (
                    <g>
                      <text
                        x={labelX}
                        y={wp.y - (meta?.scheduleLabel ? 1.5 : -3)}
                        fill={isDayBreak ? '#92400e' : '#0f172a'}
                        fontSize={isEndpoint ? 10 : 9}
                        fontWeight={isEndpoint || isDayBreak ? 700 : 600}
                      >
                        {wp.name.replace(' (Shelter Cove)', '')}
                        {isDayBreak && meta.nightNumbers.length > 0
                          ? ` (N${meta.nightNumbers.join(',')})`
                          : ''}
                      </text>
                      {meta?.scheduleLabel && (
                        <text
                          x={labelX}
                          y={wp.y + 8.8}
                          fill={isDayBreak ? '#b45309' : '#334155'}
                          fontSize={7.8}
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

        {/* Right Column: Trip Overview Chart + Itinerary Table + Zone Threshold Reference */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Multi-Day Tide Overview */}
          <div className="print-box">
            <div className="print-box-title">
              Entire Trip Tide Overview ({formatShortDate(startDateStr)} –{' '}
              {formatShortDate(endDateStr)} · Shelter Cove MLLW)
            </div>
            <svg
              viewBox={`0 0 ${OV_W} ${OV_H}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
            >
              <defs>
                <clipPath id={`${uid}-ov-clip`}>
                  <rect x={OV_PL} y={OV_PT} width={ovPlotW} height={ovPlotH} />
                </clipPath>
              </defs>
              <rect
                x={OV_PL}
                y={OV_PT}
                width={ovPlotW}
                height={ovPlotH}
                fill="#f8fafc"
                stroke="#cbd5e1"
                strokeWidth={0.8}
              />

              {/* Day columns & nighttime bands */}
              {dayPlans.map((plan, idx) => {
                const dayColW = ovPlotW / numDays;
                const colX = OV_PL + idx * dayColW;
                const dl = getDaylightForDate(plan.dateStr);
                const srX = ovX(idx * 1440 + dl.sunriseMinutes);
                const ssX = ovX(idx * 1440 + dl.sunsetMinutes);
                return (
                  <g key={plan.dayNumber}>
                    <rect
                      x={colX}
                      y={OV_PT}
                      width={Math.max(0, srX - colX)}
                      height={ovPlotH}
                      fill="rgba(15, 23, 42, 0.1)"
                    />
                    <rect
                      x={ssX}
                      y={OV_PT}
                      width={Math.max(0, colX + dayColW - ssX)}
                      height={ovPlotH}
                      fill="rgba(15, 23, 42, 0.1)"
                    />
                    {idx > 0 && (
                      <line
                        x1={colX}
                        y1={OV_PT}
                        x2={colX}
                        y2={OV_H - OV_PB}
                        stroke="#94a3b8"
                        strokeWidth={0.9}
                      />
                    )}
                    <text
                      x={colX + dayColW / 2}
                      y={14}
                      textAnchor="middle"
                      fill="#0f172a"
                      fontSize={9}
                      fontWeight={700}
                    >
                      D{plan.dayNumber} · {formatShortDate(plan.dateStr)}
                    </text>
                    <text
                      x={colX + dayColW / 2}
                      y={OV_H - 6}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize={8}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      12p
                    </text>
                  </g>
                );
              })}

              {/* Y gridlines */}
              {[0, 2, 4, 6].map((ft) => (
                <g key={ft}>
                  <line
                    x1={OV_PL}
                    y1={ovY(ft)}
                    x2={OV_W - OV_PR}
                    y2={ovY(ft)}
                    stroke="#e2e8f0"
                    strokeWidth={0.8}
                  />
                  <text
                    x={OV_PL - 5}
                    y={ovY(ft) + 3}
                    textAnchor="end"
                    fill="#475569"
                    fontSize={8.5}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {ft}ft
                  </text>
                </g>
              ))}

              {/* Threshold lines */}
              {[
                { ft: 6.0, label: 'Z1 6.0ft', color: '#7c3aed' },
                { ft: 3.0, label: 'Z3 3.0ft', color: '#d97706' },
                { ft: 2.5, label: 'Z2 2.5ft', color: '#059669' },
              ].map((th) => (
                <g key={th.label}>
                  <line
                    x1={OV_PL}
                    y1={ovY(th.ft)}
                    x2={OV_W - OV_PR}
                    y2={ovY(th.ft)}
                    stroke={th.color}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                </g>
              ))}

              <g clipPath={`url(#${uid}-ov-clip)`}>
                {ovArea && <path d={ovArea} fill="rgba(2, 132, 199, 0.14)" />}
                {ovCurve && (
                  <path d={ovCurve} fill="none" stroke="#0284c7" strokeWidth={1.8} />
                )}

                {dayPlans.map((plan, idx) => {
                  const base = idx * 1440;
                  const sx = ovX(base + plan.startMinutes);
                  return (
                    <g key={plan.dayNumber}>
                      <line
                        x1={sx}
                        y1={OV_PT}
                        x2={sx}
                        y2={OV_H - OV_PB}
                        stroke="#0f172a"
                        strokeWidth={1}
                        strokeDasharray="2 2"
                      />
                      {plan.zones.map((zc) => {
                        const zx0 = ovX(base + zc.plannedEntryMinutes);
                        const zx1 = ovX(base + zc.plannedExitMinutes);
                        const ty = ovY(zc.zone.thresholdFt);
                        const col = printStatusColor(zc.status);
                        return (
                          <rect
                            key={zc.zone.id}
                            x={zx0}
                            y={ty}
                            width={Math.max(2, zx1 - zx0)}
                            height={Math.max(3, OV_H - OV_PB - ty)}
                            fill={col}
                            opacity={0.22}
                            stroke={col}
                            strokeWidth={1}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Quick Day-by-Day Summary Table */}
          <div className="print-box">
            <div className="print-box-title">Itinerary &amp; Departure Summary</div>
            <table className="print-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Date</th>
                  <th>Segment</th>
                  <th>Mi</th>
                  <th>Start → Camp</th>
                  <th>Tide Zones</th>
                </tr>
              </thead>
              <tbody>
                {itinerary.map((day, idx) => {
                  const plan = dayPlans[idx];
                  const fromName =
                    WAYPOINT_BY_ID[day.fromId]?.name.replace(' (Shelter Cove)', '') ?? day.fromId;
                  const toName =
                    WAYPOINT_BY_ID[day.toId]?.name.replace(' (Shelter Cove)', '') ?? day.toId;
                  const mi = getWaypointDistanceMiles(day.fromId, day.toId);
                  return (
                    <tr key={day.dayNumber}>
                      <td className="mono">
                        <strong>D{day.dayNumber}</strong>
                      </td>
                      <td className="mono">{formatShortDate(plan.dateStr)}</td>
                      <td>
                        {fromName} → <strong>{toName}</strong>
                      </td>
                      <td className="mono">{mi}</td>
                      <td className="mono">
                        {compactClock(plan.startMinutes)} → {compactClock(plan.endMinutes)}
                      </td>
                      <td className="mono">
                        {plan.zones.length > 0 ? (
                          plan.zones.map((z, zi) => (
                            <span
                              key={zi}
                              style={{
                                color: printStatusColor(z.status),
                                fontWeight: 700,
                                marginRight: 6,
                              }}
                            >
                              {z.segment.compactLabel} ({ultraCompactClock(z.plannedEntryMinutes)}–
                              {ultraCompactClock(z.plannedExitMinutes)} {z.status})
                            </span>
                          ))
                        ) : (
                          <span style={{ color: '#64748b' }}>None</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Zone Threshold Quick Reference */}
          <div className="print-box">
            <div className="print-box-title">Tidal Pinch Zone Thresholds (MLLW)</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '8pt' }}>
              {TIDE_ZONES.map((z) => (
                <div key={z.id}>
                  <strong>
                    {z.shortName} ({z.lengthMiles} mi · &lt;{z.thresholdFt.toFixed(1)} ft):
                  </strong>{' '}
                  <span style={{ color: '#334155' }}>{z.blmNote}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ==================== PAGE 2+: INDIVIDUAL DAILY PLANS & 24H TIDE GRAPHS ==================== */}
      <div className="print-page-break">
        <h2 className="print-section-heading">
          Individual Daily Hiking &amp; Tide Crossing Plans (Days 1–{numDays})
        </h2>

        {itinerary.map((day, idx) => {
          const plan = dayPlans[idx];
          const dateStr = plan.dateStr;
          const dayData = tidesByDate[dateStr];
          const pts = dayData?.points ?? [];
          const extremes = dayData?.extremes ?? [];
          const daylight = getDaylightForDate(dateStr);
          const moon = getMoonPhase(dateStr);
          const fromName =
            WAYPOINT_BY_ID[day.fromId]?.name.replace(' (Shelter Cove)', '') ?? day.fromId;
          const toName =
            WAYPOINT_BY_ID[day.toId]?.name.replace(' (Shelter Cove)', '') ?? day.toId;
          const miles = getWaypointDistanceMiles(day.fromId, day.toId);

          // Daily SVG geometry
          const DW = 700;
          const DH = 155;
          const DPL = 38;
          const DPR = 14;
          const DPT = 18;
          const DPB = 22;
          const dPlotW = DW - DPL - DPR;
          const dPlotH = DH - DPT - DPB;
          const dMinFt = Math.min(-2, ...pts.map((p) => p.heightFt), 0);
          const dMaxFt = Math.max(7.5, ...pts.map((p) => p.heightFt));
          const dx = (m: number) => DPL + (m / 1440) * dPlotW;
          const dy = (ft: number) => DPT + ((dMaxFt - ft) / (dMaxFt - dMinFt)) * dPlotH;
          const dCurve = pts
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${dx(p.minutes).toFixed(1)} ${dy(p.heightFt).toFixed(1)}`)
            .join(' ');
          const dArea =
            pts.length > 0
              ? `${dCurve} L ${dx(pts[pts.length - 1].minutes).toFixed(1)} ${dy(dMinFt).toFixed(1)} L ${dx(pts[0].minutes).toFixed(1)} ${dy(dMinFt).toFixed(1)} Z`
              : '';
          const dayClipId = `${uid}-day-${idx}`;
          const pCol = printStatusColor(plan.overallStatus);

          return (
            <div key={day.dayNumber} className="print-day-card">
              <div className="print-day-header">
                <div>
                  <span className="print-day-badge">DAY {day.dayNumber}</span>
                  <strong>
                    {fromName} → {toName}
                  </strong>{' '}
                  <span>
                    ({miles} mi) · {formatDisplayDate(dateStr)}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: '8.5pt', fontWeight: 700 }}>
                  Depart {plan.startLabel}
                  {plan.totalDurationMinutes > 0 ? ` → Camp ~${plan.endLabel}` : ''}
                </div>
              </div>

              <div className="print-day-meta">
                <span>
                  <strong>Daylight:</strong> {daylight.sunriseLabel} – {daylight.sunsetLabel}
                </span>
                <span>
                  <strong>Moon:</strong> {moon.emoji} {moon.name} ({moon.illuminationPct}%)
                </span>
                {extremes.length > 0 && (
                  <span className="mono">
                    <strong>Tides:</strong>{' '}
                    {extremes
                      .map(
                        (ex) =>
                          `${ex.type} ${ex.heightFt.toFixed(1)}ft @ ${compactClock(ex.minutes)}`
                      )
                      .join(' · ')}
                  </span>
                )}
              </div>

              <div style={{ fontSize: '8.2pt', color: '#334155', marginBottom: 6 }}>
                {day.campNote}
              </div>

              {/* Zone Crossings on this Day */}
              {day.zonesCrossed.length > 0 ? (
                <div className="print-zone-list">
                  {day.zonesCrossed.map((zId) => {
                    const zone = ZONE_BY_ID[zId];
                    const seg = getZoneLegSegment(zone, day.fromId, day.toId, direction);
                    if (!seg) return null;
                    const optEval = evaluateZoneCrossing(
                      dayData,
                      dateStr,
                      zone.thresholdFt,
                      seg.crossingHours,
                      {
                        safeBufferMinutes: zone.safeBufferMinutes,
                        requiresRecedingEntry: zone.requiresRecedingEntry,
                      }
                    );
                    const planned = plan.zones.find((z) => z.zone.id === zId);
                    const st = planned?.status ?? optEval.status;
                    const col = printStatusColor(st);
                    return (
                      <div
                        key={zId}
                        className="print-zone-item"
                        style={{
                          borderLeft: `3px solid ${col}`,
                          background: printStatusBg(st),
                        }}
                      >
                        <div>
                          <strong style={{ color: col }}>[{st}]</strong>{' '}
                          <strong>
                            {seg.displayLabel} (&lt;{zone.thresholdFt.toFixed(1)} ft ·{' '}
                            {seg.segmentMiles} mi)
                          </strong>{' '}
                          — {planned ? planned.summary : optEval.reason}
                        </div>
                        <div className="mono" style={{ fontSize: '7.8pt', color: '#334155' }}>
                          {planned && (
                            <>
                              <strong>Planned:</strong> {planned.plannedEntryLabel} →{' '}
                              {planned.plannedExitLabel}
                              {planned.maxHeightFt !== null
                                ? ` (tide ${planned.minHeightFt?.toFixed(1)}–${planned.maxHeightFt.toFixed(1)} ft)`
                                : ''}{' '}
                              ·{' '}
                            </>
                          )}
                          {optEval.entryMinutes !== null ? (
                            zone.requiresRecedingEntry ? (
                              <>
                                Target low-tide window: {optEval.entryTimeLabel} –{' '}
                                {optEval.exitTimeLabel} (hit-it-by {optEval.enterByDeadlineLabel})
                              </>
                            ) : (
                              <>
                                Daylight passable span:{' '}
                                {optEval.windowStartMinutes !== null &&
                                optEval.windowEndMinutes !== null
                                  ? `${formatMinutesAsTime(optEval.windowStartMinutes)} – ${formatMinutesAsTime(optEval.windowEndMinutes)}`
                                  : `${optEval.entryTimeLabel} – ${optEval.exitTimeLabel}`}
                              </>
                            )
                          ) : (
                            <span style={{ color: '#dc2626' }}>{optEval.reason}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  style={{
                    fontSize: '8pt',
                    color: '#047857',
                    marginBottom: 6,
                    fontWeight: 600,
                  }}
                >
                  ✓ No impassable tide zones on this leg — hike at any daylight hour.
                </div>
              )}

              {/* 24-Hour Daily Tide Curve SVG */}
              <svg
                viewBox={`0 0 ${DW} ${DH}`}
                style={{ width: '100%', height: 'auto', display: 'block' }}
              >
                <defs>
                  <clipPath id={dayClipId}>
                    <rect x={DPL} y={DPT} width={dPlotW} height={dPlotH} />
                  </clipPath>
                </defs>

                <rect
                  x={DPL}
                  y={DPT}
                  width={dPlotW}
                  height={dPlotH}
                  fill="#f8fafc"
                  stroke="#cbd5e1"
                  strokeWidth={0.8}
                />

                {/* Nighttime bands */}
                <rect
                  x={DPL}
                  y={DPT}
                  width={Math.max(0, dx(daylight.sunriseMinutes) - DPL)}
                  height={dPlotH}
                  fill="rgba(15, 23, 42, 0.1)"
                />
                <rect
                  x={dx(daylight.sunsetMinutes)}
                  y={DPT}
                  width={Math.max(0, DW - DPR - dx(daylight.sunsetMinutes))}
                  height={dPlotH}
                  fill="rgba(15, 23, 42, 0.1)"
                />

                {/* Y-axis gridlines */}
                {[0, 2, 4, 6].map((ft) => (
                  <g key={ft}>
                    <line
                      x1={DPL}
                      y1={dy(ft)}
                      x2={DW - DPR}
                      y2={dy(ft)}
                      stroke="#e2e8f0"
                      strokeWidth={0.8}
                    />
                    <text
                      x={DPL - 5}
                      y={dy(ft) + 3}
                      textAnchor="end"
                      fill="#475569"
                      fontSize={8.5}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {ft}ft
                    </text>
                  </g>
                ))}

                {/* Planned Hike & Zone Windows */}
                <g clipPath={`url(#${dayClipId})`}>
                  {plan.totalDurationMinutes > 0 && (
                    <rect
                      x={dx(plan.startMinutes)}
                      y={DH - DPB - 4}
                      width={Math.max(3, dx(plan.endMinutes) - dx(plan.startMinutes))}
                      height={3.5}
                      fill={pCol}
                      opacity={0.8}
                    />
                  )}

                  {plan.zones.map((zc) => {
                    const zx0 = dx(zc.plannedEntryMinutes);
                    const zx1 = dx(zc.plannedExitMinutes);
                    const ty = dy(zc.zone.thresholdFt);
                    const col = printStatusColor(zc.status);
                    const lx = Math.max(DPL + 54, Math.min(DW - DPR - 68, (zx0 + zx1) / 2));
                    return (
                      <g key={zc.zone.id}>
                        <rect
                          x={zx0}
                          y={ty}
                          width={Math.max(4, zx1 - zx0)}
                          height={Math.max(4, DH - DPB - ty)}
                          fill={col}
                          opacity={0.18}
                          stroke={col}
                          strokeWidth={1.2}
                        />
                        <text
                          x={lx}
                          y={Math.max(DPT + 10, ty - 4)}
                          textAnchor="middle"
                          fill={col}
                          fontSize={8.5}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {zc.segment.compactLabel} ({ultraCompactClock(zc.plannedEntryMinutes)}–
                          {ultraCompactClock(zc.plannedExitMinutes)})
                        </text>
                      </g>
                    );
                  })}

                  {dArea && <path d={dArea} fill="rgba(2, 132, 199, 0.14)" />}
                  {dCurve && (
                    <path d={dCurve} fill="none" stroke="#0284c7" strokeWidth={2} />
                  )}
                </g>

                {/* Zone Threshold lines */}
                {[
                  { ft: 6.0, label: 'Z1 (6.0ft)', color: '#7c3aed' },
                  { ft: 3.0, label: 'Z3 (3.0ft)', color: '#d97706' },
                  { ft: 2.5, label: 'Z2 (2.5ft)', color: '#059669' },
                ].map((th) => (
                  <g key={th.label}>
                    <line
                      x1={DPL}
                      y1={dy(th.ft)}
                      x2={DW - DPR}
                      y2={dy(th.ft)}
                      stroke={th.color}
                      strokeWidth={1}
                      strokeDasharray="4 3"
                    />
                    <text
                      x={DW - DPR - 3}
                      y={dy(th.ft) - 3}
                      textAnchor="end"
                      fill={th.color}
                      fontSize={8}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {th.label}
                    </text>
                  </g>
                ))}

                {/* High / Low Extremes */}
                {extremes.map((ex, i) => {
                  const x = dx(ex.minutes);
                  const y = dy(ex.heightFt);
                  const isLow = ex.type === 'L';
                  const lx = Math.max(DPL + 44, Math.min(DW - DPR - 44, x));
                  return (
                    <g key={i}>
                      <circle
                        cx={x}
                        cy={y}
                        r={3}
                        fill={isLow ? '#059669' : '#e11d48'}
                      />
                      <text
                        x={lx}
                        y={isLow ? Math.min(DH - DPB - 5, y + 11) : Math.max(DPT + 9, y - 5)}
                        textAnchor="middle"
                        fill={isLow ? '#047857' : '#be123c'}
                        fontSize={8.2}
                        fontWeight={700}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {ex.heightFt.toFixed(1)}ft ({ultraCompactClock(ex.minutes)})
                      </text>
                    </g>
                  );
                })}

                {/* Departure line & badge */}
                <g>
                  <line
                    x1={dx(plan.startMinutes)}
                    y1={DPT}
                    x2={dx(plan.startMinutes)}
                    y2={DH - DPB}
                    stroke={pCol}
                    strokeWidth={1.4}
                    strokeDasharray="3 2"
                  />
                  <rect
                    x={Math.max(DPL + 2, Math.min(DW - DPR - 64, dx(plan.startMinutes) - 32))}
                    y={DH - DPB - 18}
                    width={64}
                    height={13}
                    rx={3}
                    fill="#ffffff"
                    stroke={pCol}
                    strokeWidth={1}
                  />
                  <text
                    x={Math.max(DPL + 34, Math.min(DW - DPR - 32, dx(plan.startMinutes)))}
                    y={DH - DPB - 8.5}
                    textAnchor="middle"
                    fill={pCol}
                    fontSize={8}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Start {ultraCompactClock(plan.startMinutes)}
                  </text>
                </g>

                {/* X-axis hours */}
                {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hr) => {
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
                      x={dx(hr * 60)}
                      y={DH - 6}
                      textAnchor="middle"
                      fill="#475569"
                      fontSize={8.2}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {label}
                    </text>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>

      {/* ==================== FINAL PAGE: PERMIT DETAILS & SAFETY CHECKLIST ==================== */}
      <div className="print-page-break">
        <h2 className="print-section-heading">
          Wilderness Permit Details &amp; Pre-Trip Safety Checklist
        </h2>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Permit Details Box */}
          <div className="print-box" style={{ padding: '12px 14px' }}>
            <div className="print-box-title">
              King Range Wilderness Permit &amp; Booking Window (Recreation.gov #445864)
            </div>
            <div
              className="print-permit-grid"
              style={{ gap: '8px 16px', fontSize: '9pt', marginTop: 6 }}
            >
              <div>
                <strong>Entry Date:</strong> {formatDisplayDate(startDateStr)}
              </div>
              <div>
                <strong>90-Day Release Opens:</strong> {permit.bookingOpensLabel}
              </div>
              <div>
                <strong>Permit Status:</strong> {permit.statusLabel}
              </div>
              <div>
                <strong>Daily Wilderness Quota:</strong> {permit.quotaPerDay} people/day (
                {permit.seasonName}, shared w/ upland)
              </div>
              <div>
                <strong>Estimated Permit Fees ({groupSize} hikers):</strong> ${totalPermitCost}{' '}
                total ($6 non-refundable res + $12/adult; under 16 free)
              </div>
              <div>
                <strong>Refund / Group-Change Deadline:</strong>{' '}
                {formatDisplayDate(permit.refundDeadlineStr)} (7 days before entry)
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <strong>Campfire Regulations:</strong>{' '}
                <span style={{ color: permit.campfireBanActive ? '#dc2626' : '#059669' }}>
                  {permit.campfireBanActive
                    ? 'Campfires BANNED (~June 19 – Sept 30). Backpacking stove with free CAL FIRE permit only.'
                    : 'Allowed with a free CAL FIRE permit (verify current BLM seasonal fire restrictions before departure).'}
                </span>
              </div>
            </div>
            <div
              style={{
                fontSize: '8.5pt',
                color: '#334155',
                marginTop: 8,
                paddingTop: 6,
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <div>
                <strong>King Range Visitor Center (Shelter Cove):</strong> (707) 986-5400 · Walk-up
                backstop: up to 3 starts/day via 8:00 AM lottery (Mon–Sat).
              </div>
              <div className="mono" style={{ fontSize: '7.8pt', color: '#475569' }}>
                recreation.gov/permits/445864 · tidesandcurrents.noaa.gov (#9418024) ·
                permit.preventwildfiresca.org · weather.gov/eka
              </div>
            </div>
          </div>

          {/* Safety & Non-Negotiables Checklist */}
          <div className="print-box" style={{ padding: '12px 14px' }}>
            <div className="print-box-title">Non-Negotiables &amp; Pre-Trip Safety Checklist</div>
            <div className="print-checklist" style={{ gap: 8, fontSize: '8.8pt', marginTop: 6 }}>
              {CHECKLIST_ITEMS.map((item) => {
                const isChecked = !!checklistChecked[item.id];
                return (
                  <div key={item.id} className="print-checklist-row" style={{ gap: 9 }}>
                    <span className="print-checkbox" style={{ fontSize: '11pt' }}>
                      {isChecked ? '☑' : '☐'}
                    </span>
                    <div>
                      <strong>{item.label}</strong>
                      <div style={{ fontSize: '8.2pt', color: '#475569', marginTop: 1 }}>
                        {item.detail}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="print-footer-disclaimer" style={{ marginTop: 14 }}>
          <div>
            <strong>Safety Notice:</strong> Astronomical tide predictions (NOAA #9418024, MLLW) do
            not account for storm surge, wave run-up, sneaker waves, or high wind/swell. Always
            verify current NWS Eureka marine forecasts, buoy swell heights, and official BLM King
            Range trail/tide advisories before entering any tidal pinch zone.
          </div>
          <div style={{ marginTop: 3 }}>
            <strong>Attribution &amp; License:</strong> Lost Coast Trail Tide &amp; Permit Planner (
            <span className="mono">{APP_VERSION}</span>) · Data from NOAA CO-OPS, Open-Meteo, BLM
            King Range NCA &amp; BigDirtyHikes · Licensed under CC BY 4.0 · Source:
            github.com/mkmccarty/LostCoastTrail
          </div>
        </div>
      </div>
    </div>
  );
};
