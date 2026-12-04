import { getDaylightForDate, formatMinutesAsTime } from './solarUtils';
import { addDaysYMD } from './permitUtils';

export interface TidePoint {
  timeStr: string; // "YYYY-MM-DD HH:MM"
  dateStr: string; // "YYYY-MM-DD"
  minutes: number; // 0..1434
  heightFt: number;
  slopeFtPerHr: number; // negative = receding, positive = rising
}

export interface TideExtreme {
  timeStr: string;
  dateStr: string;
  minutes: number;
  heightFt: number;
  type: 'H' | 'L';
}

export interface DayTideData {
  dateStr: string;
  points: TidePoint[];
  extremes: TideExtreme[];
}

export interface ZoneCrossingEvaluation {
  status: 'SAFE' | 'TIGHT' | 'IMPASSABLE';
  entryMinutes: number | null;
  enterByMinutes: number | null;
  exitMinutes: number | null;
  windowStartMinutes: number | null;
  windowEndMinutes: number | null;
  lowTideMinutes: number | null;
  entryTimeLabel: string;
  enterByDeadlineLabel: string;
  exitTimeLabel: string;
  minTideFt: number | null;
  windowDurationHours: number;
  isRecedingAtEntry: boolean;
  reason: string;
}

export interface ZoneEvalOptions {
  safeBufferMinutes?: number;
  requiresRecedingEntry?: boolean;
}

export interface TideFetchResult {
  source: 'noaa' | 'offline-estimate';
  stationId: string;
  stationName: string;
  byDate: Record<string, DayTideData>;
  error?: string;
}

const NOAA_STATION_ID = '9418024';
const NOAA_STATION_NAME = 'Shelter Cove, CA';

const cache = new Map<string, TideFetchResult>();
const annualCache = new Map<number, TideFetchResult>();

function toNoaaDate(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function parseNoaaTimestamp(t: string): { dateStr: string; minutes: number } {
  const [dateStr, hm] = t.split(' ');
  const [h, m] = hm.split(':').map(Number);
  return { dateStr, minutes: h * 60 + m };
}

/**
 * Fallback synthetic harmonic tide generator if NOAA API is unreachable offline.
 */
function generateOfflineEstimate(startDate: string, endDate: string): TideFetchResult {
  const byDate: Record<string, DayTideData> = {};
  let curr = startDate;
  let dayIdx = 0;

  while (curr <= endDate) {
    const points: TidePoint[] = [];
    const phaseShift = dayIdx * 0.85; // ~50 min/day tidal progression

    for (let m = 0; m < 1440; m += 6) {
      const tHr = m / 60;
      const m2 = 2.3 * Math.cos(((tHr - phaseShift) * 2 * Math.PI) / 12.42);
      const k1 = 1.3 * Math.cos(((tHr - phaseShift * 0.5 - 2) * 2 * Math.PI) / 23.93);
      const heightFt = Math.round((3.2 + m2 + k1) * 100) / 100;
      points.push({
        timeStr: `${curr} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
        dateStr: curr,
        minutes: m,
        heightFt,
        slopeFtPerHr: 0,
      });
    }

    for (let i = 0; i < points.length; i++) {
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      const dtHr = (next.minutes - prev.minutes) / 60 || 0.1;
      points[i].slopeFtPerHr = (next.heightFt - prev.heightFt) / dtHr;
    }

    const extremes: TideExtreme[] = [];
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i - 1].heightFt;
      const b = points[i].heightFt;
      const c = points[i + 1].heightFt;
      if (b > a && b >= c) {
        extremes.push({
          timeStr: points[i].timeStr,
          dateStr: curr,
          minutes: points[i].minutes,
          heightFt: b,
          type: 'H',
        });
      } else if (b < a && b <= c) {
        extremes.push({
          timeStr: points[i].timeStr,
          dateStr: curr,
          minutes: points[i].minutes,
          heightFt: b,
          type: 'L',
        });
      }
    }

    byDate[curr] = { dateStr: curr, points, extremes };
    curr = addDaysYMD(curr, 1);
    dayIdx++;
  }

  return {
    source: 'offline-estimate',
    stationId: NOAA_STATION_ID,
    stationName: NOAA_STATION_NAME,
    byDate,
    error: 'Could not reach NOAA CO-OPS API; showing offline harmonic estimate.',
  };
}

export async function fetchShelterCoveTides(
  startDate: string,
  endDate: string
): Promise<TideFetchResult> {
  const key = `${startDate}_${endDate}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const begin = toNoaaDate(startDate);
  const end = toNoaaDate(endDate);

  const baseUrl =
    'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter' +
    `?begin_date=${begin}&end_date=${end}&station=${NOAA_STATION_ID}` +
    '&product=predictions&datum=MLLW&time_zone=lst_ldt&units=english&format=json';

  try {
    const [curveRes, hiloRes] = await Promise.all([
      fetch(`${baseUrl}&interval=6`),
      fetch(`${baseUrl}&interval=hilo`),
    ]);

    if (!curveRes.ok || !hiloRes.ok) {
      throw new Error(`NOAA HTTP ${curveRes.status}/${hiloRes.status}`);
    }

    const curveJson = (await curveRes.json()) as {
      predictions?: Array<{ t: string; v: string }>;
      error?: { message: string };
    };
    const hiloJson = (await hiloRes.json()) as {
      predictions?: Array<{ t: string; v: string; type: 'H' | 'L' }>;
      error?: { message: string };
    };

    if (curveJson.error || !curveJson.predictions?.length) {
      throw new Error(curveJson.error?.message || 'Empty NOAA curve response');
    }

    const byDate: Record<string, DayTideData> = {};
    let curr = startDate;
    while (curr <= endDate) {
      byDate[curr] = { dateStr: curr, points: [], extremes: [] };
      curr = addDaysYMD(curr, 1);
    }

    const allPoints: TidePoint[] = curveJson.predictions.map((p) => {
      const { dateStr, minutes } = parseNoaaTimestamp(p.t);
      return {
        timeStr: p.t,
        dateStr,
        minutes,
        heightFt: parseFloat(p.v),
        slopeFtPerHr: 0,
      };
    });

    for (let i = 0; i < allPoints.length; i++) {
      const prev = allPoints[Math.max(0, i - 1)];
      const next = allPoints[Math.min(allPoints.length - 1, i + 1)];
      const dtHr = i === 0 || i === allPoints.length - 1 ? 0.1 : 0.2;
      allPoints[i].slopeFtPerHr = (next.heightFt - prev.heightFt) / dtHr;
      if (byDate[allPoints[i].dateStr]) {
        byDate[allPoints[i].dateStr].points.push(allPoints[i]);
      }
    }

    for (const h of hiloJson.predictions ?? []) {
      const { dateStr, minutes } = parseNoaaTimestamp(h.t);
      if (byDate[dateStr]) {
        byDate[dateStr].extremes.push({
          timeStr: h.t,
          dateStr,
          minutes,
          heightFt: parseFloat(h.v),
          type: h.type,
        });
      }
    }

    const result: TideFetchResult = {
      source: 'noaa',
      stationId: NOAA_STATION_ID,
      stationName: NOAA_STATION_NAME,
      byDate,
    };
    cache.set(key, result);
    return result;
  } catch (err) {
    const fallback = generateOfflineEstimate(startDate, endDate);
    fallback.error =
      err instanceof Error
        ? `NOAA API unavailable (${err.message}); showing offline estimate.`
        : 'NOAA API unavailable; showing offline estimate.';
    return fallback;
  }
}

/**
 * Fetches a full year (+6 days into Jan of next year) of hourly NOAA predictions
 * for the annual calendar rating view.
 */
export async function fetchAnnualHourlyTides(year: number): Promise<TideFetchResult> {
  const cached = annualCache.get(year);
  if (cached) return cached;

  const startDate = `${year}-01-01`;
  const endDate = `${year + 1}-01-06`;
  const begin = toNoaaDate(startDate);
  const end = toNoaaDate(endDate);

  const url =
    'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter' +
    `?begin_date=${begin}&end_date=${end}&station=${NOAA_STATION_ID}` +
    '&product=predictions&datum=MLLW&time_zone=lst_ldt&units=english&format=json&interval=h';

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`NOAA HTTP ${res.status}`);
    const json = (await res.json()) as {
      predictions?: Array<{ t: string; v: string }>;
      error?: { message: string };
    };
    if (json.error || !json.predictions?.length) {
      throw new Error(json.error?.message || 'Empty annual NOAA response');
    }

    const byDate: Record<string, DayTideData> = {};
    const hourlyPoints = json.predictions.map((p) => {
      const { dateStr, minutes } = parseNoaaTimestamp(p.t);
      return {
        dateStr,
        minutes,
        heightFt: parseFloat(p.v),
      };
    });

    // Upsample 1-hour NOAA points to 6-minute resolution via Catmull-Rom spline
    // so annual calendar ratings match the main page's 6-minute tide evaluation.
    const catmullRom = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
      const t2 = t * t;
      const t3 = t2 * t;
      return (
        0.5 *
        (2 * p1 +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      );
    };

    const allPoints: TidePoint[] = [];
    for (let i = 0; i < hourlyPoints.length - 1; i++) {
      const p0 = hourlyPoints[Math.max(0, i - 1)].heightFt;
      const p1 = hourlyPoints[i].heightFt;
      const p2 = hourlyPoints[i + 1].heightFt;
      const p3 = hourlyPoints[Math.min(hourlyPoints.length - 1, i + 2)].heightFt;
      const base = hourlyPoints[i];

      for (let sub = 0; sub < 10; sub++) {
        const t = sub / 10;
        const mins = base.minutes + sub * 6;
        if (mins >= 1440) continue;
        const h = Math.round(catmullRom(p0, p1, p2, p3, t) * 1000) / 1000;
        allPoints.push({
          timeStr: `${base.dateStr} ${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`,
          dateStr: base.dateStr,
          minutes: mins,
          heightFt: h,
          slopeFtPerHr: 0,
        });
      }
    }

    for (let i = 0; i < allPoints.length; i++) {
      const prev = allPoints[Math.max(0, i - 1)];
      const next = allPoints[Math.min(allPoints.length - 1, i + 1)];
      const dtHr = i === 0 || i === allPoints.length - 1 ? 0.1 : 0.2;
      allPoints[i].slopeFtPerHr = (next.heightFt - prev.heightFt) / dtHr;
      if (!byDate[allPoints[i].dateStr]) {
        byDate[allPoints[i].dateStr] = { dateStr: allPoints[i].dateStr, points: [], extremes: [] };
      }
      byDate[allPoints[i].dateStr].points.push(allPoints[i]);
    }

    const result: TideFetchResult = {
      source: 'noaa',
      stationId: NOAA_STATION_ID,
      stationName: NOAA_STATION_NAME,
      byDate,
    };
    annualCache.set(year, result);
    return result;
  } catch (err) {
    const fallback = generateOfflineEstimate(startDate, endDate);
    fallback.error =
      err instanceof Error
        ? `NOAA API unavailable (${err.message}); showing offline estimate.`
        : 'NOAA API unavailable; showing offline estimate.';
    return fallback;
  }
}

/**
 * Evaluates whether a daylight passable window exists on `dateStr` for a given
 * zone threshold (ft MLLW) and crossing duration (hours at 1 mph).
 */
export function evaluateZoneCrossing(
  dayData: DayTideData | undefined,
  dateStr: string,
  thresholdFt: number,
  crossingHours: number,
  options?: ZoneEvalOptions
): ZoneCrossingEvaluation {
  const safeBufferMinutes = options?.safeBufferMinutes ?? 30;
  const requiresRecedingEntry = options?.requiresRecedingEntry ?? true;

  if (!dayData || dayData.points.length === 0) {
    return {
      status: 'IMPASSABLE',
      entryMinutes: null,
      enterByMinutes: null,
      exitMinutes: null,
      windowStartMinutes: null,
      windowEndMinutes: null,
      lowTideMinutes: null,
      entryTimeLabel: '—',
      enterByDeadlineLabel: '—',
      exitTimeLabel: '—',
      minTideFt: null,
      windowDurationHours: 0,
      isRecedingAtEntry: false,
      reason: 'No tide data loaded for this date.',
    };
  }

  const daylight = getDaylightForDate(dateStr);
  const pts = dayData.points;
  const needMinutes = Math.round(crossingHours * 60);

  // Find contiguous daylight intervals where heightFt <= thresholdFt
  interface Window {
    startIdx: number;
    endIdx: number;
    startMin: number;
    endMin: number;
    durationMin: number;
    minHeight: number;
    troughMin: number;
  }

  const daylightWindows: Window[] = [];
  let inWin = false;
  let startIdx = 0;

  const pushWindow = (sIdx: number, eIdx: number) => {
    const slice = pts.slice(sIdx, eIdx + 1);
    let minPt = slice[0];
    for (const s of slice) {
      if (s.heightFt < minPt.heightFt) minPt = s;
    }
    daylightWindows.push({
      startIdx: sIdx,
      endIdx: eIdx,
      startMin: pts[sIdx].minutes,
      endMin: pts[eIdx].minutes,
      durationMin: pts[eIdx].minutes - pts[sIdx].minutes,
      minHeight: minPt.heightFt,
      troughMin: minPt.minutes,
    });
  };

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const isDay = p.minutes >= daylight.sunriseMinutes && p.minutes <= daylight.sunsetMinutes;
    const ok = isDay && p.heightFt <= thresholdFt;
    if (ok && !inWin) {
      inWin = true;
      startIdx = i;
    } else if (!ok && inWin) {
      inWin = false;
      pushWindow(startIdx, i - 1);
    }
  }
  if (inWin) {
    pushWindow(startIdx, pts.length - 1);
  }

  if (daylightWindows.length === 0) {
    const nightLow = pts.some((p) => p.heightFt <= thresholdFt);
    const minAny = Math.min(...pts.map((p) => p.heightFt));
    return {
      status: 'IMPASSABLE',
      entryMinutes: null,
      enterByMinutes: null,
      exitMinutes: null,
      windowStartMinutes: null,
      windowEndMinutes: null,
      lowTideMinutes: null,
      entryTimeLabel: 'None',
      enterByDeadlineLabel: 'None',
      exitTimeLabel: '—',
      minTideFt: Math.round(minAny * 10) / 10,
      windowDurationHours: 0,
      isRecedingAtEntry: false,
      reason: nightLow
        ? `Low tide under ${thresholdFt.toFixed(1)} ft only occurs at night (BLM advises against night hiking).`
        : `Tide never drops below ${thresholdFt.toFixed(1)} ft on this date (min ${minAny.toFixed(1)} ft).`,
    };
  }

  // Pick the best daylight window (preferring longest window, or lowest trough if tied)
  daylightWindows.sort((a, b) => b.durationMin - a.durationMin || a.minHeight - b.minHeight);
  const best = daylightWindows[0];
  const durationHours = Math.round((best.durationMin / 60) * 10) / 10;

  const latestSafeEntry = Math.max(best.startMin, best.endMin - needMinutes);

  // For the big 4+ mi zones, center crossing ~half before & ~half after low tide (~2h before / ~2h after).
  // For short ¼-mi Punta Gorda, also align near low tide or comfortable mid-window without requiring ±2h.
  const idealCentered = Math.round((best.troughMin - needMinutes / 2) / 6) * 6;
  const entryMinutes = Math.max(best.startMin, Math.min(latestSafeEntry, idealCentered));
  const enterByMinutes = latestSafeEntry;
  const exitMinutes = Math.min(best.endMin, entryMinutes + needMinutes);

  const entrySample = pts.reduce((closest, p) =>
    Math.abs(p.minutes - entryMinutes) < Math.abs(closest.minutes - entryMinutes) ? p : closest
  );
  const isRecedingAtEntry = entrySample.slopeFtPerHr <= 0.05;

  if (best.durationMin >= needMinutes) {
    const marginMin = best.durationMin - needMinutes;
    const recedingOk = !requiresRecedingEntry || isRecedingAtEntry;
    const status = marginMin >= safeBufferMinutes && recedingOk ? 'SAFE' : 'TIGHT';

    const lowTimeStr = formatMinutesAsTime(best.troughMin);
    return {
      status,
      entryMinutes,
      enterByMinutes,
      exitMinutes,
      windowStartMinutes: best.startMin,
      windowEndMinutes: best.endMin,
      lowTideMinutes: best.troughMin,
      entryTimeLabel: formatMinutesAsTime(entryMinutes),
      enterByDeadlineLabel: formatMinutesAsTime(enterByMinutes),
      exitTimeLabel: formatMinutesAsTime(exitMinutes),
      minTideFt: Math.round(best.minHeight * 10) / 10,
      windowDurationHours: durationHours,
      isRecedingAtEntry,
      reason:
        status === 'SAFE'
          ? requiresRecedingEntry
            ? `${durationHours.toFixed(1)} hr daylight window under ${thresholdFt.toFixed(1)} ft · Centered around ${lowTimeStr} low tide (+${Math.round(marginMin)}m buffer).`
            : `Passable for ${durationHours.toFixed(1)} daylight hrs under ${thresholdFt.toFixed(1)} ft (only ~${needMinutes}m needed at 1 mph).`
          : `${durationHours.toFixed(1)} hr daylight window under ${thresholdFt.toFixed(1)} ft · Tight margin (${Math.round(marginMin)}m buffer${requiresRecedingEntry && !isRecedingAtEntry ? ', rising tide at entry' : ''}).`,
    };
  }

  // Window exists in daylight, but slightly shorter than crossingHours at 1 mph
  if (best.durationMin >= needMinutes * 0.8) {
    return {
      status: 'TIGHT',
      entryMinutes: best.startMin,
      enterByMinutes: best.startMin,
      exitMinutes: best.endMin,
      windowStartMinutes: best.startMin,
      windowEndMinutes: best.endMin,
      lowTideMinutes: best.troughMin,
      entryTimeLabel: formatMinutesAsTime(best.startMin),
      enterByDeadlineLabel: formatMinutesAsTime(best.startMin),
      exitTimeLabel: formatMinutesAsTime(best.endMin),
      minTideFt: Math.round(best.minHeight * 10) / 10,
      windowDurationHours: durationHours,
      isRecedingAtEntry,
      reason: `Only ${durationHours.toFixed(1)} hr daylight window under ${thresholdFt.toFixed(1)} ft (1 mph pace needs ${crossingHours.toFixed(2).replace(/\.?0+$/, '')} hr).`,
    };
  }

  return {
    status: 'IMPASSABLE',
    entryMinutes: null,
    enterByMinutes: null,
    exitMinutes: null,
    windowStartMinutes: best.startMin,
    windowEndMinutes: best.endMin,
    lowTideMinutes: best.troughMin,
    entryTimeLabel: 'Too short',
    enterByDeadlineLabel: '—',
    exitTimeLabel: '—',
    minTideFt: Math.round(best.minHeight * 10) / 10,
    windowDurationHours: durationHours,
    isRecedingAtEntry,
    reason: `Daylight window is only ${durationHours.toFixed(1)} hr under ${thresholdFt.toFixed(1)} ft (need ${crossingHours.toFixed(2).replace(/\.?0+$/, '')} hr at 1 mph) — Split day or move dates.`,
  };
}
