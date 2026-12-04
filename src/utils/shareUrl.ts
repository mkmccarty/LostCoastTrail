import {
  Direction,
  ItineraryDayTemplate,
  buildItineraryFromStops,
} from '../data/trailData';

export interface ShareableTripState {
  startDateStr: string;
  tripDays: number;
  direction: Direction;
  customItinerary: ItineraryDayTemplate[] | null;
  dayStartOverrides: Record<number, number>;
  selectedDayIdx: number;
}

/**
 * Encodes all current trip settings (start date, trip length, direction, custom splits/camps,
 * per-day start time overrides, and selected day tab) into a shareable URL string.
 */
export function buildShareableTripUrl(state: ShareableTripState): string {
  const url = new URL(window.location.href);
  const params = new URLSearchParams();

  params.set('date', state.startDateStr);
  params.set('days', String(state.tripDays));
  params.set('dir', state.direction);

  if (state.customItinerary && state.customItinerary.length > 0) {
    const stops = [
      state.customItinerary[0].fromId,
      ...state.customItinerary.map((d) => d.toId),
    ];
    params.set('stops', stops.join(','));
  }

  const startEntries = Object.entries(state.dayStartOverrides)
    .map(([k, v]) => [Number(k), v] as const)
    .filter(([idx, mins]) => Number.isInteger(idx) && idx >= 0 && Number.isFinite(mins))
    .sort((a, b) => a[0] - b[0]);

  if (startEntries.length > 0) {
    const formatted = startEntries
      .map(([idx, mins]) => {
        const clamped = Math.max(0, Math.min(1434, Math.round(mins)));
        const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
        const mm = String(clamped % 60).padStart(2, '0');
        return `${idx + 1}:${hh}${mm}`;
      })
      .join(',');
    params.set('starts', formatted);
  }

  if (state.selectedDayIdx > 0) {
    params.set('day', String(state.selectedDayIdx + 1));
  }

  url.search = params.toString();
  return url.toString();
}

/**
 * Parses trip settings from `window.location.search` if URL query parameters are present.
 * Returns `null` if no valid `date` query parameter is in the URL.
 */
export function parseTripStateFromUrl(): Partial<ShareableTripState> | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const dateParam = params.get('date');
    if (!dateParam || !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      return null;
    }

    const daysRaw = Number(params.get('days'));
    const tripDays =
      Number.isInteger(daysRaw) && daysRaw >= 2 && daysRaw <= 6 ? daysRaw : 3;

    const dirParam = params.get('dir');
    const direction: Direction = dirParam === 'S_TO_N' ? 'S_TO_N' : 'N_TO_S';

    let customItinerary: ItineraryDayTemplate[] | null = null;
    const stopsParam = params.get('stops');
    if (stopsParam) {
      const stopIds = stopsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      customItinerary = buildItineraryFromStops(stopIds, direction);
    }

    const dayStartOverrides: Record<number, number> = {};
    const startsParam = params.get('starts');
    if (startsParam) {
      for (const token of startsParam.split(',')) {
        const match = /^(\d+):(\d{2})(\d{2})$/.exec(token.trim());
        if (!match) continue;
        const dayNum = Number(match[1]);
        const hh = Number(match[2]);
        const mm = Number(match[3]);
        if (dayNum >= 1 && dayNum <= 12 && hh >= 0 && hh < 24 && mm >= 0 && mm < 60) {
          const snapped = Math.max(0, Math.min(1380, Math.round((hh * 60 + mm) / 6) * 6));
          dayStartOverrides[dayNum - 1] = snapped;
        }
      }
    }

    const dayParam = Number(params.get('day'));
    const selectedDayIdx =
      Number.isInteger(dayParam) && dayParam >= 1 ? dayParam - 1 : 0;

    return {
      startDateStr: dateParam,
      tripDays,
      direction,
      customItinerary,
      dayStartOverrides,
      selectedDayIdx,
    };
  } catch {
    return null;
  }
}
