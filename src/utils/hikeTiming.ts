import {
  Direction,
  ItineraryDayTemplate,
  TIDE_ZONES,
  TideZone,
  WAYPOINT_BY_ID,
  ZONE_BY_ID,
  ZoneLegSegment,
  getZoneLegSegment,
} from '../data/trailData';
import { DayTideData, TidePoint, evaluateZoneCrossing } from './tideService';
import { formatMinutesAsTime, getDaylightForDate } from './solarUtils';

/** Assumed hiking speed outside the 3 rocky boulder pinch zones (bluffs & flat sand). */
export const APPROACH_PACE_MPH = 2.0;

export interface PlannedZoneCrossing {
  zone: TideZone;
  segment: ZoneLegSegment;
  approachMinutes: number;
  plannedEntryMinutes: number;
  plannedExitMinutes: number;
  plannedEntryLabel: string;
  plannedExitLabel: string;
  entryHeightFt: number | null;
  minHeightFt: number | null;
  maxHeightFt: number | null;
  isRecedingAtEntry: boolean;
  inDarkness: boolean;
  status: 'SAFE' | 'TIGHT' | 'IMPASSABLE';
  summary: string;
}

export interface DayHikePlan {
  dayIdx: number;
  dayNumber: number;
  dateStr: string;
  startMinutes: number;
  optimalStartMinutes: number;
  isUserAdjusted: boolean;
  totalDurationMinutes: number;
  endMinutes: number;
  startLabel: string;
  endLabel: string;
  zones: PlannedZoneCrossing[];
  overallStatus: 'SAFE' | 'TIGHT' | 'IMPASSABLE' | 'NO_ZONES';
}

/**
 * Travel duration in minutes between two N->S mile markers, using each tide zone's
 * conservative crossingHours pace inside tide zones and APPROACH_PACE_MPH outside.
 */
export function travelMinutesBetweenMiles(mileA: number, mileB: number): number {
  const lo = Math.min(mileA, mileB);
  const hi = Math.max(mileA, mileB);
  if (hi <= lo) return 0;

  let zoneMiles = 0;
  let zoneMinutes = 0;

  for (const z of TIDE_ZONES) {
    const overlap = Math.max(0, Math.min(hi, z.mileEndNtoS) - Math.max(lo, z.mileStartNtoS));
    if (overlap > 0) {
      zoneMiles += overlap;
      zoneMinutes += (overlap / z.lengthMiles) * (z.crossingHours * 60);
    }
  }

  const regularMiles = Math.max(0, hi - lo - zoneMiles);
  const regularMinutes = (regularMiles / APPROACH_PACE_MPH) * 60;
  return zoneMinutes + regularMinutes;
}

function buildExtendedPoints(
  dayData: DayTideData | undefined,
  nextDayData?: DayTideData
): Array<TidePoint & { absMinutes: number }> {
  const pts: Array<TidePoint & { absMinutes: number }> = [];
  if (dayData) {
    for (const p of dayData.points) {
      pts.push({ ...p, absMinutes: p.minutes });
    }
  }
  if (nextDayData) {
    for (const p of nextDayData.points) {
      pts.push({ ...p, absMinutes: 1440 + p.minutes });
    }
  }
  return pts;
}

function formatClockMaybeNextDay(mins: number): string {
  const base = formatMinutesAsTime(mins);
  return mins >= 1440 ? `${base} (+1d)` : base;
}

export function evaluatePlannedZoneCrossing(
  segment: ZoneLegSegment,
  fromMile: number,
  dayStartMinutes: number,
  dateStr: string,
  dayData: DayTideData | undefined,
  nextDayData?: DayTideData
): PlannedZoneCrossing {
  const { zone } = segment;
  const approachMinutes = Math.round(travelMinutesBetweenMiles(fromMile, segment.entryMile));
  const plannedEntryMinutes = Math.round(dayStartMinutes + approachMinutes);
  const plannedExitMinutes = Math.round(plannedEntryMinutes + segment.crossingHours * 60);

  const plannedEntryLabel = formatClockMaybeNextDay(plannedEntryMinutes);
  const plannedExitLabel = formatClockMaybeNextDay(plannedExitMinutes);

  const extPts = buildExtendedPoints(dayData, nextDayData);
  if (extPts.length === 0) {
    return {
      zone,
      segment,
      approachMinutes,
      plannedEntryMinutes,
      plannedExitMinutes,
      plannedEntryLabel,
      plannedExitLabel,
      entryHeightFt: null,
      minHeightFt: null,
      maxHeightFt: null,
      isRecedingAtEntry: false,
      inDarkness: false,
      status: 'IMPASSABLE',
      summary: 'Loading tide data…',
    };
  }

  const daylight = getDaylightForDate(dateStr);
  const inWindow = extPts.filter(
    (p) => p.absMinutes >= plannedEntryMinutes - 3 && p.absMinutes <= plannedExitMinutes + 3
  );
  const samplePts =
    inWindow.length > 0
      ? inWindow
      : [
          extPts.reduce((best, p) =>
            Math.abs(p.absMinutes - plannedEntryMinutes) <
            Math.abs(best.absMinutes - plannedEntryMinutes)
              ? p
              : best
          ),
        ];

  const entryPt = samplePts[0];
  const entryHeightFt = entryPt.heightFt;
  const minHeightFt = Math.min(...samplePts.map((p) => p.heightFt));
  const maxHeightFt = Math.max(...samplePts.map((p) => p.heightFt));
  const isRecedingAtEntry = entryPt.slopeFtPerHr <= 0.05;

  const beforeDawnMin = daylight.sunriseMinutes - plannedEntryMinutes;
  const afterDuskMin = plannedExitMinutes - daylight.sunsetMinutes;
  const inDarkness = beforeDawnMin > 15 || afterDuskMin > 15 || plannedExitMinutes >= 1440;
  const nearTwilight = !inDarkness && (beforeDawnMin > 0 || afterDuskMin > 0);

  const clearanceFt = zone.thresholdFt - maxHeightFt;
  const needReceding = zone.requiresRecedingEntry;
  const minSafeClearance = zone.safeClearanceFt;

  if (maxHeightFt > zone.thresholdFt) {
    return {
      zone,
      segment,
      approachMinutes,
      plannedEntryMinutes,
      plannedExitMinutes,
      plannedEntryLabel,
      plannedExitLabel,
      entryHeightFt,
      minHeightFt,
      maxHeightFt,
      isRecedingAtEntry,
      inDarkness,
      status: 'IMPASSABLE',
      summary: `Tide reaches ${maxHeightFt.toFixed(1)} ft during ${segment.segmentMiles} mi crossing (exceeds ${zone.thresholdFt.toFixed(1)} ft limit).`,
    };
  }

  if (inDarkness) {
    return {
      zone,
      segment,
      approachMinutes,
      plannedEntryMinutes,
      plannedExitMinutes,
      plannedEntryLabel,
      plannedExitLabel,
      entryHeightFt,
      minHeightFt,
      maxHeightFt,
      isRecedingAtEntry,
      inDarkness: true,
      status: 'IMPASSABLE',
      summary:
        beforeDawnMin > 15
          ? `Enters ${Math.round(beforeDawnMin)}m before sunrise (night crossing unsafe).`
          : `Exits ${Math.round(afterDuskMin)}m after sunset (night crossing unsafe).`,
    };
  }

  if (clearanceFt < minSafeClearance || nearTwilight || (needReceding && !isRecedingAtEntry)) {
    const notes: string[] = [`Peak ${maxHeightFt.toFixed(1)} ft (<${zone.thresholdFt.toFixed(1)} ft)`];
    if (needReceding && !isRecedingAtEntry) notes.push('rising at entry');
    if (nearTwilight) notes.push('twilight edge');
    if (clearanceFt < minSafeClearance) notes.push(`only ${clearanceFt.toFixed(1)} ft clearance`);
    return {
      zone,
      segment,
      approachMinutes,
      plannedEntryMinutes,
      plannedExitMinutes,
      plannedEntryLabel,
      plannedExitLabel,
      entryHeightFt,
      minHeightFt,
      maxHeightFt,
      isRecedingAtEntry,
      inDarkness: false,
      status: 'TIGHT',
      summary: `Tight ${segment.segmentMiles} mi crossing: ${notes.join(' · ')}.`,
    };
  }

  const durLabel =
    segment.crossingHours < 1
      ? `~${Math.round(segment.crossingHours * 60)}m`
      : `~${segment.crossingHours}h`;

  return {
    zone,
    segment,
    approachMinutes,
    plannedEntryMinutes,
    plannedExitMinutes,
    plannedEntryLabel,
    plannedExitLabel,
    entryHeightFt,
    minHeightFt,
    maxHeightFt,
    isRecedingAtEntry,
    inDarkness: false,
    status: 'SAFE',
    summary: `Safe ${segment.segmentMiles} mi crossing (${durLabel}): max ${maxHeightFt.toFixed(1)} ft (${clearanceFt.toFixed(1)} ft below ${zone.thresholdFt.toFixed(1)} ft limit).`,
  };
}

function resolveDayZoneSegments(
  day: ItineraryDayTemplate,
  direction: Direction
): ZoneLegSegment[] {
  const segments: ZoneLegSegment[] = [];
  for (const zId of day.zonesCrossed) {
    const zone = ZONE_BY_ID[zId];
    const seg = getZoneLegSegment(zone, day.fromId, day.toId, direction);
    if (seg) {
      segments.push(seg);
    }
  }
  return segments;
}

/**
 * Finds the best departure time (in 6-minute increments) from `day.fromId`
 * for `day` on `dateStr` so all crossed tide-zone segments have maximum daylight & tidal safety.
 */
export function computeOptimalDayStartMinutes(
  day: ItineraryDayTemplate,
  direction: Direction,
  dateStr: string,
  dayData: DayTideData | undefined,
  nextDayData?: DayTideData
): number {
  const daylight = getDaylightForDate(dateStr);
  const defaultMorning = Math.max(7 * 60, Math.ceil((daylight.sunriseMinutes + 30) / 6) * 6);

  const segments = resolveDayZoneSegments(day, direction);
  if (segments.length === 0) {
    return Math.min(9 * 60, defaultMorning);
  }

  const fromWp = WAYPOINT_BY_ID[day.fromId];
  const toWp = WAYPOINT_BY_ID[day.toId];
  if (!fromWp || !toWp || !dayData || dayData.points.length === 0) {
    return defaultMorning;
  }

  const totalHikeMin = travelMinutesBetweenMiles(fromWp.mileNtoS, toWp.mileNtoS);

  let bestMin = defaultMorning;
  let bestScore = -Infinity;

  const minCandidate = Math.max(240, Math.floor((daylight.sunriseMinutes - 60) / 6) * 6);
  const maxCandidate = Math.min(1080, Math.floor((daylight.sunsetMinutes - 30) / 6) * 6);

  for (let startMin = minCandidate; startMin <= maxCandidate; startMin += 6) {
    let score = 0;

    if (startMin < daylight.sunriseMinutes) {
      score -= (daylight.sunriseMinutes - startMin) * 1.2;
    }
    const campArrival = startMin + totalHikeMin;
    if (campArrival > daylight.sunsetMinutes) {
      score -= (campArrival - daylight.sunsetMinutes) * 1.5;
    }

    score -= Math.abs(startMin - 8 * 60) * 0.04;

    for (const seg of segments) {
      const ev = evaluatePlannedZoneCrossing(
        seg,
        fromWp.mileNtoS,
        startMin,
        dateStr,
        dayData,
        nextDayData
      );

      if (seg.zone.requiresRecedingEntry) {
        // Major multi-mile zones (Zone 2 & Zone 3): strongly center ~2h before to ~2h after low tide
        // by minimizing peak tide height across the whole crossing and rewarding receding entry.
        if (ev.status === 'SAFE') {
          score += 550;
        } else if (ev.status === 'TIGHT') {
          score += 220;
        } else {
          score -= 450;
        }
        if (ev.maxHeightFt !== null) {
          score += (seg.zone.thresholdFt - ev.maxHeightFt) * 55;
        }
        if (ev.isRecedingAtEntry) {
          score += 40;
        }
      } else {
        // Short ¼-mi Punta Gorda: as long as it's safely passable in daylight, don't pull
        // departure time away from Zone 2's ±2h low-tide window or a normal morning start.
        if (ev.status === 'SAFE') {
          score += 200;
        } else if (ev.status === 'TIGHT') {
          score += 90;
        } else {
          score -= 350;
        }
        if (ev.maxHeightFt !== null) {
          score += Math.min(1.5, seg.zone.thresholdFt - ev.maxHeightFt) * 8;
        }
      }

      if (!ev.inDarkness) {
        score += 80;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMin = startMin;
    }
  }

  if (segments.length === 1) {
    const seg = segments[0];
    const approach = travelMinutesBetweenMiles(fromWp.mileNtoS, seg.entryMile);
    const optEv = evaluateZoneCrossing(
      dayData,
      dateStr,
      seg.zone.thresholdFt,
      seg.crossingHours,
      {
        safeBufferMinutes: seg.zone.safeBufferMinutes,
        requiresRecedingEntry: seg.zone.requiresRecedingEntry,
      }
    );
    if (optEv.entryMinutes !== null && bestScore < 0) {
      const aligned = Math.round((optEv.entryMinutes - approach) / 6) * 6;
      return Math.max(0, Math.min(1380, aligned));
    }
  }

  return Math.max(0, Math.min(1380, bestMin));
}

export function buildDayHikePlan(
  day: ItineraryDayTemplate,
  dayIdx: number,
  direction: Direction,
  dateStr: string,
  userStartMinutes: number | undefined,
  dayData: DayTideData | undefined,
  nextDayData?: DayTideData
): DayHikePlan {
  const fromWp = WAYPOINT_BY_ID[day.fromId];
  const toWp = WAYPOINT_BY_ID[day.toId];
  const fromMile = fromWp?.mileNtoS ?? 0;
  const toMile = toWp?.mileNtoS ?? 0;

  const optimalStartMinutes = computeOptimalDayStartMinutes(
    day,
    direction,
    dateStr,
    dayData,
    nextDayData
  );
  const startMinutes = userStartMinutes ?? optimalStartMinutes;
  const isUserAdjusted =
    userStartMinutes !== undefined && Math.abs(userStartMinutes - optimalStartMinutes) >= 6;

  const totalDurationMinutes = Math.round(travelMinutesBetweenMiles(fromMile, toMile));
  const endMinutes = startMinutes + totalDurationMinutes;

  const segments = resolveDayZoneSegments(day, direction);
  const zones = segments.map((seg) =>
    evaluatePlannedZoneCrossing(seg, fromMile, startMinutes, dateStr, dayData, nextDayData)
  );

  let overallStatus: DayHikePlan['overallStatus'] = 'NO_ZONES';
  if (zones.length > 0) {
    if (zones.some((z) => z.status === 'IMPASSABLE')) {
      overallStatus = 'IMPASSABLE';
    } else if (zones.some((z) => z.status === 'TIGHT')) {
      overallStatus = 'TIGHT';
    } else {
      overallStatus = 'SAFE';
    }
  }

  return {
    dayIdx,
    dayNumber: day.dayNumber,
    dateStr,
    startMinutes,
    optimalStartMinutes,
    isUserAdjusted,
    totalDurationMinutes,
    endMinutes,
    startLabel: formatMinutesAsTime(startMinutes),
    endLabel: formatClockMaybeNextDay(endMinutes),
    zones,
    overallStatus,
  };
}
