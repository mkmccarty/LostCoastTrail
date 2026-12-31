import {
  Direction,
  ItineraryDayTemplate,
  WAYPOINTS,
  WAYPOINT_BY_ID,
  ZONE_BY_ID,
  getDirectionalMile,
  getWaypointDistanceMiles,
  getZoneLegSegment,
} from '../data/trailData';
import {
  TrackPoint,
  ZONE2_COOSKIE_INDEX,
  ZONE2_PACE_MPH,
  ZONE2_TRACK_POINTS,
} from '../data/zone2Track';
import { pacificWallTimeToUtcDate } from './calendarUtils';
import { DayHikePlan, travelMinutesBetweenMiles } from './hikeTiming';
import { addDaysYMD, formatDisplayDate, formatShortDate } from './permitUtils';
import { formatMinutesAsTime } from './solarUtils';
import { DayTideData, evaluateZoneCrossing } from './tideService';

export interface GpxExportInput {
  startDateStr: string;
  direction: Direction;
  itinerary: ItineraryDayTemplate[];
  dayPlans: DayHikePlan[];
  tidesByDate: Record<string, DayTideData>;
  groupSize: number;
  shareUrl?: string;
}

const INTERPOLATION_STEP_MILES = 0.5;

const ZONE2_NODE_INDEX: Record<string, number> = {
  'sea-lion-gulch': 0,
  'cooskie-creek': ZONE2_COOSKIE_INDEX,
  'randall-creek': ZONE2_TRACK_POINTS.length - 1,
};

/**
 * Returns the real GPX track points for a consecutive waypoint pair inside Zone 2
 * (Sea Lion Gulch <-> Cooskie Creek <-> Randall Creek), or null otherwise.
 */
function getZone2SubTrack(fromId: string, toId: string): TrackPoint[] | null {
  const iA = ZONE2_NODE_INDEX[fromId];
  const iB = ZONE2_NODE_INDEX[toId];
  if (iA === undefined || iB === undefined || iA === iB) return null;
  if (iA < iB) {
    return ZONE2_TRACK_POINTS.slice(iA, iB + 1);
  }
  return ZONE2_TRACK_POINTS.slice(iB, iA + 1).reverse();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatIsoUtcFromPacificMinutes(baseDateYmd: string, absMinutes: number): string {
  const dayOffset = Math.floor(absMinutes / 1440);
  const minsInDay = ((absMinutes % 1440) + 1440) % 1440;
  const effectiveDate = dayOffset === 0 ? baseDateYmd : addDaysYMD(baseDateYmd, dayOffset);
  const hour = Math.floor(minsInDay / 60);
  const minute = Math.floor(minsInDay % 60);
  const utc = pacificWallTimeToUtcDate(effectiveDate, hour, minute);
  return utc.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function formatDateTimeLabel(baseDateYmd: string, absMinutes: number): string {
  const dayOffset = Math.floor(absMinutes / 1440);
  const minsInDay = ((absMinutes % 1440) + 1440) % 1440;
  const effectiveDate = dayOffset === 0 ? baseDateYmd : addDaysYMD(baseDateYmd, dayOffset);
  return `${formatShortDate(effectiveDate)} ${formatMinutesAsTime(minsInDay)}`;
}

export function buildGpxFilename(
  input: Pick<GpxExportInput, 'startDateStr' | 'itinerary' | 'direction'>
): string {
  const numDays = Math.max(1, input.itinerary.length);
  const dirSlug = input.direction === 'N_TO_S' ? 'N-to-S' : 'S-to-N';
  return `Lost-Coast-Trail-${input.startDateStr}-${numDays}d-${dirSlug}.gpx`;
}

/**
 * Generates a clean, standards-compliant GPX 1.1 document containing:
 * - One unified <trk> with one <trkseg> per hiking day (interpolated ~0.5 mi points
 *   with planned UTC timestamps derived from the user's itinerary and tide timing)
 * - <wpt> waypoints along the route with camp nights, water/camp availability,
 *   scheduled arrival/departure times, and tide-zone notes
 */
export function buildTripGpxContent(input: GpxExportInput): string {
  const { startDateStr, direction, itinerary, dayPlans, tidesByDate, groupSize, shareUrl } = input;
  const numDays = Math.max(1, itinerary.length);
  const endDateStr = addDaysYMD(startDateStr, numDays - 1);
  const dirShort = direction === 'N_TO_S' ? 'N→S' : 'S→N';
  const dirLabel =
    direction === 'N_TO_S'
      ? 'North to South (Mattole Trailhead to Black Sands Beach)'
      : 'South to North (Black Sands Beach to Mattole Trailhead)';

  const totalMiles =
    Math.round(
      itinerary.reduce((sum, d) => sum + getWaypointDistanceMiles(d.fromId, d.toId), 0) * 10
    ) / 10;

  const orderedWaypoints = direction === 'N_TO_S' ? WAYPOINTS : [...WAYPOINTS].reverse();

  // Map overnight camp waypoint IDs -> night numbers (e.g., [1], [2, 3] for a layover)
  const nightMap: Record<string, number[]> = {};
  for (let i = 0; i < itinerary.length - 1; i++) {
    const campId = itinerary[i].toId;
    if (!nightMap[campId]) nightMap[campId] = [];
    nightMap[campId].push(i + 1);
  }

  // Compute route bounds from all waypoints
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const wp of orderedWaypoints) {
    if (wp.lat < minLat) minLat = wp.lat;
    if (wp.lat > maxLat) maxLat = wp.lat;
    if (wp.lon < minLon) minLon = wp.lon;
    if (wp.lon > maxLon) maxLon = wp.lon;
  }

  // Daily summary lines for the unified track description
  const daySummaryLines: string[] = [];
  itinerary.forEach((day, idx) => {
    const dateStr = addDaysYMD(startDateStr, idx);
    const fromWp = WAYPOINT_BY_ID[day.fromId];
    const toWp = WAYPOINT_BY_ID[day.toId];
    const fromName = fromWp?.name.replace(' (Shelter Cove)', '') ?? day.fromId;
    const toName = toWp?.name.replace(' (Shelter Cove)', '') ?? day.toId;
    const miles = getWaypointDistanceMiles(day.fromId, day.toId);
    const plan = dayPlans[idx];

    if (day.fromId === day.toId) {
      daySummaryLines.push(`Day ${day.dayNumber} (${formatShortDate(dateStr)}): Rest/layover at ${fromName}`);
      return;
    }

    const timing = plan ? ` | ${plan.startLabel}–${plan.endLabel}` : '';
    const zoneParts: string[] = [];
    for (const zId of day.zonesCrossed) {
      const zone = ZONE_BY_ID[zId];
      const seg = getZoneLegSegment(zone, day.fromId, day.toId, direction);
      if (!seg) continue;
      const planned = plan?.zones.find((z) => z.zone.id === zId);
      const dayData = tidesByDate[dateStr];
      const evalRes = evaluateZoneCrossing(dayData, dateStr, zone.thresholdFt, seg.crossingHours, {
        safeBufferMinutes: zone.safeBufferMinutes,
        requiresRecedingEntry: zone.requiresRecedingEntry,
      });
      const status = planned?.status ?? evalRes.status;
      const windowLabel = planned
        ? `${planned.plannedEntryLabel}–${planned.plannedExitLabel}`
        : evalRes.entryTimeLabel && evalRes.exitTimeLabel
          ? `${evalRes.entryTimeLabel}–${evalRes.exitTimeLabel}`
          : '';
      zoneParts.push(
        `Z${zone.number} ${status}${windowLabel ? ` (${windowLabel}, <${zone.thresholdFt.toFixed(1)} ft)` : ''}`
      );
    }

    daySummaryLines.push(
      `Day ${day.dayNumber} (${formatShortDate(dateStr)}): ${fromName} → ${toName} (${miles} mi${timing})${
        zoneParts.length > 0 ? ` | Tide zones: ${zoneParts.join('; ')}` : ''
      }`
    );
  });

  const metaDesc = [
    `Lost Coast Trail ${numDays}-day backpacking itinerary (${formatDisplayDate(startDateStr)} – ${formatDisplayDate(endDateStr)}).`,
    `Direction: ${dirLabel}. Distance: ${totalMiles} mi. Group size: ${groupSize}.`,
    `Tide reference: NOAA Station #9418024 (Shelter Cove). Permit: BLM King Range #445864.`,
    shareUrl ? `Interactive plan: ${shareUrl}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Lost Coast Trail Tide &amp; Permit Planner" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(`Lost Coast Trail (${numDays}-Day · ${dirShort})`)}</name>`,
    `    <desc>${escapeXml(metaDesc)}</desc>`,
    '    <author>',
    '      <name>Lost Coast Trail Tide &amp; Permit Planner</name>',
    '    </author>',
  ];

  if (shareUrl) {
    lines.push('    <link href="' + escapeXml(shareUrl) + '">');
    lines.push('      <text>Interactive Trip &amp; Tide Plan</text>');
    lines.push('    </link>');
  }

  lines.push(
    `    <time>${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</time>`,
    `    <bounds minlat="${minLat.toFixed(6)}" minlon="${minLon.toFixed(6)}" maxlat="${maxLat.toFixed(6)}" maxlon="${maxLon.toFixed(6)}"/>`,
    '  </metadata>'
  );

  // Waypoints in hiking order
  const lastIdx = itinerary.length - 1;
  for (const wp of orderedWaypoints) {
    const nights = nightMap[wp.id] ?? [];
    const isOvernightCamp = nights.length > 0;
    const baseName = wp.name.replace(' (Shelter Cove)', '');
    const wpName = isOvernightCamp
      ? `${baseName} (Night ${nights.join(',')})`
      : baseName;

    const dirMile = getDirectionalMile(wp.mileNtoS, direction);
    const amenities = [
      wp.hasCamp ? 'Camping' : null,
      wp.hasWater ? 'Water' : null,
    ]
      .filter(Boolean)
      .join(', ');

    // Find scheduled arrival / departure time if available
    let scheduleInfo = '';
    if (itinerary.length > 0 && dayPlans.length === itinerary.length) {
      if (isOvernightCamp) {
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
        scheduleInfo = `Arrive ${formatDateTimeLabel(arrPlan.dateStr, arrPlan.endMinutes)}, depart ${formatDateTimeLabel(depPlan.dateStr, depPlan.startMinutes)}`;
      } else if (wp.id === itinerary[0].fromId) {
        const p0 = dayPlans[0];
        scheduleInfo = `Start ${formatDateTimeLabel(p0.dateStr, p0.startMinutes)}`;
      } else if (wp.id === itinerary[lastIdx].toId) {
        const pLast = dayPlans[lastIdx];
        scheduleInfo = `Finish ${formatDateTimeLabel(pLast.dateStr, pLast.endMinutes)}`;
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
            scheduleInfo = `ETA ${formatDateTimeLabel(dayPlans[idx].dateStr, passMin)}`;
            break;
          }
        }
      }
    }

    const cmtParts = [`Mi ${dirMile.toFixed(1)} (${dirShort})`];
    if (amenities) cmtParts.push(amenities);
    if (scheduleInfo) cmtParts.push(scheduleInfo);

    const descParts = [cmtParts.join(' · ')];
    if (wp.note) descParts.push(wp.note);

    const sym =
      wp.type === 'trailhead'
        ? 'Trail Head'
        : isOvernightCamp || wp.hasCamp
          ? 'Campground'
          : wp.hasWater
            ? 'Water Source'
            : 'Flag';

    lines.push(
      `  <wpt lat="${wp.lat.toFixed(6)}" lon="${wp.lon.toFixed(6)}">`,
      `    <name>${escapeXml(wpName)}</name>`,
      `    <cmt>${escapeXml(cmtParts.join(' · '))}</cmt>`,
      `    <desc>${escapeXml(descParts.join('\n'))}</desc>`,
      `    <sym>${escapeXml(sym)}</sym>`,
      `    <type>${escapeXml(isOvernightCamp ? 'camp' : wp.type)}</type>`,
      '  </wpt>'
    );
  }

  // Unified track with one <trkseg> per hiking day
  const trackName = `Lost Coast Trail (${dirShort}, ${numDays} Days, ${totalMiles} mi)`;
  const trackDesc = [metaDesc, '', ...daySummaryLines].join('\n');

  lines.push(
    '  <trk>',
    `    <name>${escapeXml(trackName)}</name>`,
    `    <desc>${escapeXml(trackDesc)}</desc>`,
    '    <type>Hiking</type>'
  );

  itinerary.forEach((day, idx) => {
    if (day.fromId === day.toId) return; // Skip zero-length layover days

    const startPos = orderedWaypoints.findIndex((w) => w.id === day.fromId);
    const endPos = orderedWaypoints.findIndex((w) => w.id === day.toId);
    if (startPos === -1 || endPos === -1) return;

    const lo = Math.min(startPos, endPos);
    const hi = Math.max(startPos, endPos);
    const legWaypoints =
      startPos <= endPos
        ? orderedWaypoints.slice(lo, hi + 1)
        : orderedWaypoints.slice(lo, hi + 1).reverse();

    if (legWaypoints.length < 2) return;

    const dateStr = addDaysYMD(startDateStr, idx);
    const plan = dayPlans[idx];
    const startWp = legWaypoints[0];

    lines.push('    <trkseg>');

    for (let i = 0; i < legWaypoints.length - 1; i++) {
      const a = legWaypoints[i];
      const b = legWaypoints[i + 1];
      const jStart = i === 0 ? 0 : 1;

      // Use real GPS coordinates & elevations for Zone 2 (timed at 1.0 mph)
      const z2Points = getZone2SubTrack(a.id, b.id);
      if (z2Points && z2Points.length >= 2) {
        const segStartElapsedMin = travelMinutesBetweenMiles(startWp.mileNtoS, a.mileNtoS);
        const segBaseCumMi = z2Points[0].cumMi;
        for (let j = jStart; j < z2Points.length; j++) {
          const pt = z2Points[j];
          const segDistMi = Math.abs(pt.cumMi - segBaseCumMi);
          const elapsedMin = segStartElapsedMin + (segDistMi / ZONE2_PACE_MPH) * 60;

          lines.push(`      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">`);
          lines.push(`        <ele>${pt.ele.toFixed(1)}</ele>`);
          if (plan) {
            const isoTime = formatIsoUtcFromPacificMinutes(dateStr, plan.startMinutes + elapsedMin);
            lines.push(`        <time>${isoTime}</time>`);
          }
          lines.push('      </trkpt>');
        }
        continue;
      }

      const segMiles = Math.abs(b.mileNtoS - a.mileNtoS);
      const steps = Math.max(1, Math.ceil(segMiles / INTERPOLATION_STEP_MILES));

      // Emit start point on first segment, then interpolated + end points
      for (let j = jStart; j <= steps; j++) {
        const t = j / steps;
        const lat = a.lat + (b.lat - a.lat) * t;
        const lon = a.lon + (b.lon - a.lon) * t;
        const mileNtoS = a.mileNtoS + (b.mileNtoS - a.mileNtoS) * t;

        lines.push(`      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">`);
        if (plan) {
          const elapsedMin = travelMinutesBetweenMiles(startWp.mileNtoS, mileNtoS);
          const isoTime = formatIsoUtcFromPacificMinutes(dateStr, plan.startMinutes + elapsedMin);
          lines.push(`        <time>${isoTime}</time>`);
        }
        lines.push('      </trkpt>');
      }
    }

    lines.push('    </trkseg>');
  });

  lines.push('  </trk>', '</gpx>', '');

  return lines.join('\n');
}

/**
 * Triggers a browser download of the trip itinerary as a GPX 1.1 file.
 */
export function downloadTripGpx(input: GpxExportInput): void {
  const gpx = buildTripGpxContent(input);
  const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildGpxFilename(input);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
