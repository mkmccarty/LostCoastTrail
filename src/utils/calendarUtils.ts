import {
  Direction,
  ItineraryDayTemplate,
  WAYPOINT_BY_ID,
  ZONE_BY_ID,
  getWaypointDistanceMiles,
  getZoneLegSegment,
} from '../data/trailData';
import { DayHikePlan } from './hikeTiming';
import {
  addDaysYMD,
  formatDisplayDate,
  formatShortDate,
  formatYMD,
  getPermitDetails,
} from './permitUtils';
import { formatMinutesAsTime, getDaylightForDate } from './solarUtils';
import { DayTideData, evaluateZoneCrossing } from './tideService';

export interface CalendarEventSpec {
  uid: string;
  filename: string;
  title: string;
  location: string;
  description: string;
  url?: string;
  kind:
    | {
        type: 'timed-pacific';
        dateYmd: string;
        startHour: number;
        startMinute: number;
        durationMinutes: number;
      }
    | {
        type: 'all-day';
        startDateYmd: string;
        /** Exclusive end date in YYYY-MM-DD (last inclusive day + 1) */
        exclusiveEndDateYmd: string;
      };
  alarms?: Array<{
    trigger: string;
    description: string;
  }>;
}

export interface PermitCalendarInput {
  startDateStr: string;
  tripDays: number;
  direction: Direction;
  groupSize: number;
  shareUrl?: string;
}

export interface TripCalendarInput {
  startDateStr: string;
  direction: Direction;
  itinerary: ItineraryDayTemplate[];
  dayPlans: DayHikePlan[];
  tidesByDate: Record<string, DayTideData>;
  groupSize: number;
  shareUrl?: string;
}

const RECREATION_GOV_URL = 'https://www.recreation.gov/permits/445864';

/**
 * Converts a wall-clock time in America/Los_Angeles (Pacific Time, handling PST/PDT automatically)
 * into an exact UTC Date instance.
 */
export function pacificWallTimeToUtcDate(ymd: string, hour: number, minute: number): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const guessUtcMs = Date.UTC(y, m - 1, d, hour + 8, minute, 0, 0);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(new Date(guessUtcMs)).map((p) => [p.type, p.value])
  );
  const asIfUtcMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  const offsetMs = asIfUtcMs - guessUtcMs;
  const targetAsUtcMs = Date.UTC(y, m - 1, d, hour, minute, 0, 0);
  return new Date(targetAsUtcMs - offsetMs);
}

function formatUtcTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function compactYmd(ymd: string): string {
  return ymd.replace(/-/g, '');
}

function formatLocalWallStamp(ymd: string, hour: number, minute: number): string {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${compactYmd(ymd)}T${hh}${mm}00`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Folds a single iCalendar content line at 75 UTF-8 octets per RFC 5545 Section 3.1
 * without splitting multi-byte UTF-8 code points.
 */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) {
    return line;
  }

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > 75) {
      chunks.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks.join('\r\n');
}

const PACIFIC_VTIMEZONE_LINES = [
  'BEGIN:VTIMEZONE',
  'TZID:America/Los_Angeles',
  'X-LIC-LOCATION:America/Los_Angeles',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0800',
  'TZOFFSETTO:-0700',
  'TZNAME:PDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0700',
  'TZOFFSETTO:-0800',
  'TZNAME:PST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/**
 * Serializes a CalendarEventSpec into a standards-compliant RFC 5545 .ics string.
 */
export function buildIcsContent(spec: CalendarEventSpec): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lost Coast Trail Tide & Permit Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  if (spec.kind.type === 'timed-pacific') {
    lines.push(...PACIFIC_VTIMEZONE_LINES);
  }

  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${spec.uid}`);
  lines.push(`DTSTAMP:${formatUtcTimestamp(new Date())}`);

  if (spec.kind.type === 'timed-pacific') {
    const { dateYmd, startHour, startMinute, durationMinutes } = spec.kind;
    const totalEndMinutes = startHour * 60 + startMinute + durationMinutes;
    const dayOverflow = Math.floor(totalEndMinutes / 1440);
    const endDateYmd = dayOverflow > 0 ? addDaysYMD(dateYmd, dayOverflow) : dateYmd;
    const endHour = Math.floor((totalEndMinutes % 1440) / 60);
    const endMinute = totalEndMinutes % 60;

    lines.push(
      `DTSTART;TZID=America/Los_Angeles:${formatLocalWallStamp(dateYmd, startHour, startMinute)}`
    );
    lines.push(
      `DTEND;TZID=America/Los_Angeles:${formatLocalWallStamp(endDateYmd, endHour, endMinute)}`
    );
  } else {
    lines.push(`DTSTART;VALUE=DATE:${compactYmd(spec.kind.startDateYmd)}`);
    lines.push(`DTEND;VALUE=DATE:${compactYmd(spec.kind.exclusiveEndDateYmd)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(spec.title)}`);
  if (spec.location) {
    lines.push(`LOCATION:${escapeIcsText(spec.location)}`);
  }
  lines.push(`DESCRIPTION:${escapeIcsText(spec.description)}`);
  if (spec.url) {
    lines.push(`URL:${spec.url}`);
  }

  if (spec.alarms) {
    for (const alarm of spec.alarms) {
      lines.push('BEGIN:VALARM');
      lines.push(`TRIGGER:${alarm.trigger}`);
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(alarm.description)}`);
      lines.push('END:VALARM');
    }
  }

  lines.push('END:VEVENT');
  lines.push('END:VCALENDAR');

  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/**
 * Triggers a browser download of the event as an .ics file.
 */
export function downloadIcsEvent(spec: CalendarEventSpec): void {
  const ics = buildIcsContent(spec);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = spec.filename.endsWith('.ics') ? spec.filename : `${spec.filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Builds a Google Calendar pre-filled event template URL.
 */
export function buildGoogleCalendarUrl(spec: CalendarEventSpec): string {
  const params = new URLSearchParams();
  params.set('action', 'TEMPLATE');
  params.set('text', spec.title);

  if (spec.kind.type === 'timed-pacific') {
    const startUtc = pacificWallTimeToUtcDate(
      spec.kind.dateYmd,
      spec.kind.startHour,
      spec.kind.startMinute
    );
    const endUtc = new Date(startUtc.getTime() + spec.kind.durationMinutes * 60_000);
    params.set('dates', `${formatUtcTimestamp(startUtc)}/${formatUtcTimestamp(endUtc)}`);
    params.set('ctz', 'America/Los_Angeles');
  } else {
    params.set(
      'dates',
      `${compactYmd(spec.kind.startDateYmd)}/${compactYmd(spec.kind.exclusiveEndDateYmd)}`
    );
  }

  // Keep description within safe URL query size limits for browsers & Google Calendar
  const maxDescChars = 4800;
  const details =
    spec.description.length > maxDescChars
      ? `${spec.description.slice(0, maxDescChars - 40)}\n\n[See full schedule in trip link]`
      : spec.description;

  params.set('details', details);
  if (spec.location) {
    params.set('location', spec.location);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Builds the Permit Booking Reminder event specification (7:00 AM Pacific Time on the 90-day release date,
 * or tomorrow at 7:00 AM PT if the 90-day window is already open for an upcoming trip).
 */
export function buildPermitReminderEvent(input: PermitCalendarInput): {
  spec: CalendarEventSpec;
  reminderDateLabel: string;
  isWindowAlreadyOpen: boolean;
} {
  const { startDateStr, tripDays, direction, groupSize, shareUrl } = input;
  const permit = getPermitDetails(startDateStr);
  const numDays = Math.max(1, tripDays);
  const endDateStr = addDaysYMD(startDateStr, numDays - 1);
  const totalCost = permit.reservationFee + permit.perPersonFee * groupSize;
  const dirLabel =
    direction === 'N_TO_S'
      ? 'North → South (Mattole Trailhead → Black Sands Beach)'
      : 'South → North (Black Sands Beach → Mattole Trailhead)';

  const isWindowAlreadyOpen = permit.status === 'open_window' && permit.daysUntilOpens < 0;

  let targetReminderYmd = permit.bookingOpensDateStr;
  if (isWindowAlreadyOpen) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    targetReminderYmd = formatYMD(tomorrow);
  }

  const reminderDateLabel = `${formatDisplayDate(targetReminderYmd)} · 7:00 AM PT`;

  const title = isWindowAlreadyOpen
    ? `Book Lost Coast Trail Permit (${formatShortDate(startDateStr)} Trip — Window Open)`
    : `Book Lost Coast Trail Permit (7:00 AM PT · ${formatShortDate(startDateStr)} Trip)`;

  const descLines: string[] = [
    isWindowAlreadyOpen
      ? `The 90-day permit window for your ${formatDisplayDate(startDateStr)} trip opened on ${formatDisplayDate(permit.bookingOpensDateStr)}. Book available permits or check for cancellations on Recreation.gov.`
      : `90-day rolling permit release for the Lost Coast Trail (BLM King Range Wilderness Permit #445864). Inventory releases at exactly 7:00 AM Pacific Time — sign in a few minutes early!`,
    '',
    `Booking Page: ${RECREATION_GOV_URL}`,
    '',
    'PLANNED TRIP DETAILS',
    `• Entry Date: ${formatDisplayDate(startDateStr)}`,
    `• Exit Date: ${formatDisplayDate(endDateStr)} (${numDays} days)`,
    `• Direction: ${dirLabel}`,
    `• Group Size: ${groupSize} ${groupSize === 1 ? 'hiker' : 'hikers'}`,
    `• Estimated Fee: $${totalCost} total ($${permit.reservationFee} non-refundable reservation + $${permit.perPersonFee}/adult; under 16 free)`,
    `• Daily Quota: ${permit.quotaPerDay} people/day (${permit.seasonName})`,
    `• Refund Deadline: ${formatDisplayDate(permit.refundDeadlineStr)} (7 days before entry for $12/person fee refund)`,
  ];

  if (shareUrl) {
    descLines.push('', `Interactive Trip & Tide Plan: ${shareUrl}`);
  }

  const spec: CalendarEventSpec = {
    uid: `lct-permit-${startDateStr}-${targetReminderYmd}@lostcoasttrail.planner`,
    filename: `Lost-Coast-Permit-Reminder-${targetReminderYmd}.ics`,
    title,
    location: RECREATION_GOV_URL,
    description: descLines.join('\n'),
    url: RECREATION_GOV_URL,
    kind: {
      type: 'timed-pacific',
      dateYmd: targetReminderYmd,
      startHour: 7,
      startMinute: 0,
      durationMinutes: 30,
    },
    alarms: [
      {
        trigger: '-PT15M',
        description:
          'Lost Coast Trail permits release in 15 minutes (7:00 AM PT) on Recreation.gov #445864 — sign in now!',
      },
      {
        trigger: '-P1D',
        description:
          'Reminder: Lost Coast Trail permits open tomorrow at 7:00 AM PT on Recreation.gov #445864.',
      },
    ],
  };

  return { spec, reminderDateLabel, isWindowAlreadyOpen };
}

/**
 * Generates a clean, readable plain-text version of the entire trip schedule,
 * daily tide windows, and safety/permit details for calendar entry notes.
 */
export function buildTripScheduleText(input: TripCalendarInput): string {
  const { startDateStr, direction, itinerary, dayPlans, tidesByDate, groupSize, shareUrl } = input;
  const numDays = Math.max(1, itinerary.length);
  const endDateStr = addDaysYMD(startDateStr, numDays - 1);
  const permit = getPermitDetails(startDateStr);
  const totalCost = permit.reservationFee + permit.perPersonFee * groupSize;

  const totalMiles =
    Math.round(
      itinerary.reduce((sum, d) => sum + getWaypointDistanceMiles(d.fromId, d.toId), 0) * 10
    ) / 10;

  const hasImpassable = dayPlans.some((p) => p.overallStatus === 'IMPASSABLE');
  const hasTight = dayPlans.some((p) => p.overallStatus === 'TIGHT');
  const overallStatusLabel = hasImpassable
    ? 'WARNING — IMPASSABLE TIDE SECTION(S) IN CURRENT SCHEDULE'
    : hasTight
      ? 'PASSABLE WITH TIGHT TIDE MARGINS'
      : 'ALL TIDE CROSSINGS PASSABLE';

  const routeLabel =
    direction === 'N_TO_S'
      ? 'North -> South (Mattole Trailhead -> Black Sands Beach)'
      : 'South -> North (Black Sands Beach -> Mattole Trailhead)';

  const lines: string[] = [
    `LOST COAST TRAIL — ${numDays}-DAY TRIP SCHEDULE`,
    `Dates: ${formatDisplayDate(startDateStr)} – ${formatDisplayDate(endDateStr)} (${numDays} days)`,
    `Route: ${routeLabel} · ${totalMiles} mi`,
    `Tide Assessment: ${overallStatusLabel} (NOAA #9418024 Shelter Cove)`,
  ];

  if (shareUrl) {
    lines.push(`Interactive Trip Plan: ${shareUrl}`);
  }

  lines.push('', '========================================', 'DAILY SCHEDULE & TIDE WINDOWS', '========================================');

  itinerary.forEach((day, idx) => {
    const dateStr = addDaysYMD(startDateStr, idx);
    const dayData = tidesByDate[dateStr];
    const fromWp = WAYPOINT_BY_ID[day.fromId];
    const toWp = WAYPOINT_BY_ID[day.toId];
    const fromLabel = fromWp?.name.replace(' (Shelter Cove)', '') ?? day.fromId;
    const toLabel = toWp?.name.replace(' (Shelter Cove)', '') ?? day.toId;
    const miles = getWaypointDistanceMiles(day.fromId, day.toId);
    const daylight = getDaylightForDate(dateStr);
    const plan = dayPlans[idx];
    const isTerminus = idx === itinerary.length - 1 || toWp?.type === 'trailhead';

    lines.push('');
    lines.push(`DAY ${day.dayNumber} — ${formatDisplayDate(dateStr)} (${miles} mi)`);
    lines.push(`Leg: ${fromLabel} -> ${toLabel}`);

    if (plan) {
      const arrivalVerb = isTerminus ? 'Finish' : 'Camp';
      const timingWindow =
        plan.totalDurationMinutes > 0
          ? `Start ${plan.startLabel} -> ${arrivalVerb} ~${plan.endLabel}`
          : `Rest / Layover Day`;
      lines.push(
        `Timing: ${timingWindow} (Daylight ${daylight.sunriseLabel}–${daylight.sunsetLabel})`
      );
    } else {
      lines.push(`Daylight: ${daylight.sunriseLabel}–${daylight.sunsetLabel}`);
    }

    const zoneLines: string[] = [];
    for (const zId of day.zonesCrossed) {
      const zone = ZONE_BY_ID[zId];
      const seg = getZoneLegSegment(zone, day.fromId, day.toId, direction);
      if (!seg) continue;

      const evaluation = evaluateZoneCrossing(
        dayData,
        dateStr,
        zone.thresholdFt,
        seg.crossingHours,
        {
          safeBufferMinutes: zone.safeBufferMinutes,
          requiresRecedingEntry: zone.requiresRecedingEntry,
        }
      );
      const planned = plan?.zones.find((z) => z.zone.id === zId);
      const status = planned?.status ?? evaluation.status;
      const durStr =
        seg.crossingHours < 1
          ? `~${Math.round(seg.crossingHours * 60)}m`
          : `~${seg.crossingHours}h`;

      zoneLines.push(
        `  • [${status}] ${seg.displayLabel} (<${zone.thresholdFt.toFixed(1)} ft · ${seg.segmentMiles} mi · ${durStr})`
      );

      if (planned) {
        const tideSpan =
          planned.minHeightFt !== null && planned.maxHeightFt !== null
            ? ` · Tide ${planned.minHeightFt.toFixed(1)} to ${planned.maxHeightFt.toFixed(1)} ft`
            : '';
        zoneLines.push(
          `    Planned crossing: ${planned.plannedEntryLabel} -> ${planned.plannedExitLabel}${tideSpan}`
        );
      }

      if (evaluation.entryMinutes !== null) {
        if (zone.requiresRecedingEntry) {
          const minTideNote =
            evaluation.minTideFt !== null ? ` · low ${evaluation.minTideFt.toFixed(1)} ft` : '';
          zoneLines.push(
            `    Optimal low-tide window: ${evaluation.entryTimeLabel} – ${evaluation.exitTimeLabel} (enter by ${evaluation.enterByDeadlineLabel}${minTideNote})`
          );
        } else if (
          evaluation.windowStartMinutes !== null &&
          evaluation.windowEndMinutes !== null
        ) {
          zoneLines.push(
            `    Daylight passable span: ${formatMinutesAsTime(evaluation.windowStartMinutes)} – ${formatMinutesAsTime(evaluation.windowEndMinutes)}`
          );
        }
      } else {
        zoneLines.push(`    Note: ${evaluation.reason}`);
      }
    }

    if (zoneLines.length > 0) {
      lines.push('Tide Crossings:');
      lines.push(...zoneLines);
    } else {
      lines.push('Tide Crossings: None — passable at any daylight hour.');
    }

    lines.push(`Notes: ${day.campNote}`);
  });

  lines.push(
    '',
    '========================================',
    'PERMIT & SAFETY NOTES',
    '========================================',
    `• Permit: BLM King Range #445864 (${RECREATION_GOV_URL})`,
    `• Group: ${groupSize} ${groupSize === 1 ? 'hiker' : 'hikers'} · Est. Fee: $${totalCost} · Refund deadline: ${formatDisplayDate(permit.refundDeadlineStr)}`,
    `• Campfires: ${
      permit.campfireBanActive
        ? 'BANNED (~June 19–Sept 30); camp stove with CAL FIRE permit only'
        : 'Allowed with free CAL FIRE permit (verify current BLM restrictions)'
    }`,
    '• Required gear: Hard-sided bear canister (1 per person), CAL FIRE permit, printed waterproof tide chart, satellite communicator.',
    '• Safety: Always enter impassable tide zones on a receding tide and check NWS Eureka Marine Forecast & NDBC buoy swell the day before hiking.'
  );

  return lines.join('\n');
}

/**
 * Builds the single multi-day all-day CalendarEventSpec covering the entire trip duration
 * with the plain-text schedule embedded in the event notes.
 */
export function buildEntireTripCalendarEvent(input: TripCalendarInput): {
  spec: CalendarEventSpec;
  scheduleText: string;
  dateSpanLabel: string;
} {
  const { startDateStr, direction, itinerary, shareUrl } = input;
  const numDays = Math.max(1, itinerary.length);
  const inclusiveEndStr = addDaysYMD(startDateStr, numDays - 1);
  const exclusiveEndStr = addDaysYMD(startDateStr, numDays);
  const dirShort = direction === 'N_TO_S' ? 'N→S' : 'S→N';

  const scheduleText = buildTripScheduleText(input);
  const dateSpanLabel = `${formatShortDate(startDateStr)} – ${formatShortDate(inclusiveEndStr)} (${numDays} days)`;

  const location =
    direction === 'N_TO_S'
      ? 'Mattole Trailhead to Black Sands Beach (Shelter Cove), King Range Wilderness, CA'
      : 'Black Sands Beach (Shelter Cove) to Mattole Trailhead, King Range Wilderness, CA';

  const spec: CalendarEventSpec = {
    uid: `lct-trip-${startDateStr}-${numDays}d-${direction}@lostcoasttrail.planner`,
    filename: `Lost-Coast-Trail-Trip-${startDateStr}-${numDays}d.ics`,
    title: `Lost Coast Trail Backpacking Trip (${numDays} Days · ${dirShort})`,
    location,
    description: scheduleText,
    url: shareUrl || RECREATION_GOV_URL,
    kind: {
      type: 'all-day',
      startDateYmd: startDateStr,
      exclusiveEndDateYmd: exclusiveEndStr,
    },
    alarms: [
      {
        trigger: '-PT15H',
        description:
          'Lost Coast Trail trip starts tomorrow — check NWS Eureka Marine Forecast & NDBC buoy swell!',
      },
    ],
  };

  return { spec, scheduleText, dateSpanLabel };
}
