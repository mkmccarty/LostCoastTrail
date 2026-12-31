export type Direction = 'N_TO_S' | 'S_TO_N';

export interface TideZone {
  id: 'zone-1' | 'zone-2' | 'zone-3';
  number: 1 | 2 | 3;
  name: string;
  shortName: string;
  /** Mile range measured from Mattole Trailhead (North -> South) */
  mileStartNtoS: number;
  mileEndNtoS: number;
  lengthMiles: number;
  /** Threshold in feet MLLW from BLM / BigDirtyHikes */
  thresholdFt: number;
  /** Estimated crossing duration at conservative 1 mph pace */
  crossingHours: number;
  /** Extra window margin (minutes) beyond crossingHours needed to rate SAFE */
  safeBufferMinutes: number;
  /** Minimum clearance (ft below thresholdFt) during crossing to rate SAFE */
  safeClearanceFt: number;
  /** True for the long 4+ mi zones that must be timed ~2h before to ~2h after low tide */
  requiresRecedingEntry: boolean;
  severity: 'moderate' | 'critical' | 'high';
  description: string;
  blmNote: string;
}

export interface Waypoint {
  id: string;
  name: string;
  mileNtoS: number;
  lat: number;
  lon: number;
  type: 'trailhead' | 'camp' | 'landmark' | 'creek';
  hasWater: boolean;
  hasCamp: boolean;
  note?: string;
}

export interface ItineraryDayTemplate {
  dayNumber: number;
  fromId: string;
  toId: string;
  zonesCrossed: ('zone-1' | 'zone-2' | 'zone-3')[];
  campNote: string;
}

export const TOTAL_TRAIL_MILES = 24.6;

export const TIDE_ZONES: TideZone[] = [
  {
    id: 'zone-1',
    number: 1,
    name: 'Punta Gorda',
    shortName: 'Zone 1 · Punta Gorda',
    mileStartNtoS: 3.0,
    mileEndNtoS: 3.25,
    lengthMiles: 0.25,
    thresholdFt: 6.0,
    crossingHours: 0.25, // ¼ mi @ 1 mph = 15 min (1 mph already includes generous margin)
    safeBufferMinutes: 10,
    safeClearanceFt: 0.15,
    requiresRecedingEntry: false,
    severity: 'moderate',
    description: 'Quarter-mile rocky pinch point near the historic Punta Gorda Lighthouse.',
    blmNote: 'Passable under ~6.0 ft (~15 min at 1 mph for ¼ mi — needs much less margin than Zones 2 & 3). Elephant seal colony near Windy Point; keep dogs leashed to Sea Lion Gulch.',
  },
  {
    id: 'zone-2',
    number: 2,
    name: 'Sea Lion Gulch to Randall Creek',
    shortName: 'Zone 2 · Sea Lion Gulch–Randall',
    mileStartNtoS: 5.5,
    mileEndNtoS: 9.5,
    lengthMiles: 4.0,
    thresholdFt: 2.5,
    crossingHours: 4.0,
    safeBufferMinutes: 30,
    safeClearanceFt: 0.35,
    requiresRecedingEntry: true,
    severity: 'critical',
    description: 'The long, serious 4-mile impassable zone with vertical bedrock cliffs and boulder beaches.',
    blmNote: 'Plan ~2 hrs before to ~2 hrs after low tide (< 2.5 ft, ~4 hr at 1 mph) entering on a receding tide. Cooskie Creek (mile 7.5) can split this into 2.0 mi + 2.0 mi.',
  },
  {
    id: 'zone-3',
    number: 3,
    name: 'Miller Flat to Gitchell Creek',
    shortName: 'Zone 3 · Miller Flat–Gitchell',
    mileStartNtoS: 17.5,
    mileEndNtoS: 22.0,
    lengthMiles: 4.5,
    thresholdFt: 3.0,
    crossingHours: 4.5,
    safeBufferMinutes: 30,
    safeClearanceFt: 0.35,
    requiresRecedingEntry: true,
    severity: 'high',
    description: '4.5-mile southern pinch zone between Miller Flat, Shipman Creek, Buck Creek, and Gitchell Creek.',
    blmNote: 'Plan ~2 hrs before to ~2.5 hrs after low tide (< 3.0 ft, ~4.5 hr at 1 mph) entering on a receding tide. Camps at Shipman Creek (19.6) and Buck Creek (20.5) can split this section.',
  },
];

export const WAYPOINTS: Waypoint[] = [
  {
    id: 'mattole',
    name: 'Mattole Trailhead',
    mileNtoS: 0.0,
    lat: 40.289018,
    lon: -124.356041,
    type: 'trailhead',
    hasWater: false,
    hasCamp: true,
    note: 'Northern terminus. Pit toilet, no potable water at trailhead.',
  },
  {
    id: 'windy-point',
    name: 'Windy Point',
    mileNtoS: 2.2,
    lat: 40.271062,
    lon: -124.362732,
    type: 'landmark',
    hasWater: false,
    hasCamp: false,
    note: 'Elephant seal haul-out area; watch for bluff bypass.',
  },
  {
    id: 'punta-gorda',
    name: 'Punta Gorda Lighthouse',
    mileNtoS: 3.1,
    lat: 40.249072,
    lon: -124.350199,
    type: 'landmark',
    hasWater: false,
    hasCamp: false,
    note: 'Zone 1 (¼ mi, < 6.0 ft). Historic 1912 lighthouse.',
  },
  {
    id: 'sea-lion-gulch',
    name: 'Sea Lion Gulch',
    mileNtoS: 5.5,
    lat: 40.239788,
    lon: -124.331421,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'North gate of Zone 2. Good staging camp before the 4-mi Zone 2 push.',
  },
  {
    id: 'cooskie-creek',
    name: 'Cooskie Creek',
    mileNtoS: 7.5,
    lat: 40.219703,
    lon: -124.310624,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'Inside Zone 2 (mile 7.5); campsite above high tide & seasonal creek that splits Zone 2 into 2.0 mi + 2.0 mi.',
  },
  {
    id: 'randall-creek',
    name: 'Randall Creek',
    mileNtoS: 9.5,
    lat: 40.20042,
    lon: -124.282738,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'South gate of Zone 2. Sheltered creek-mouth camping.',
  },
  {
    id: 'spanish-flat',
    name: 'Spanish Flat',
    mileNtoS: 11.0,
    lat: 40.18583,
    lon: -124.257997,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'Expansive grassy bluff terraces; prime mid-trail camp.',
  },
  {
    id: 'kinsey-creek',
    name: 'Kinsey Creek',
    mileNtoS: 13.2,
    lat: 40.171878,
    lon: -124.229904,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'Quiet creek camp between Spanish Flat and Big Flat.',
  },
  {
    id: 'big-flat',
    name: 'Big Flat',
    mileNtoS: 16.5,
    lat: 40.128257,
    lon: -124.175312,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'Large coastal flat; ideal staging camp just north of Zone 3.',
  },
  {
    id: 'miller-flat',
    name: 'Miller Flat',
    mileNtoS: 17.5,
    lat: 40.12475,
    lon: -124.169862,
    type: 'creek',
    hasWater: true,
    hasCamp: true,
    note: 'North gate of Zone 3 (4.5 mi, < 3.0 ft).',
  },
  {
    id: 'shipman-creek',
    name: 'Shipman Creek',
    mileNtoS: 19.6,
    lat: 40.117647,
    lon: -124.142956,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'Inside Zone 3 (mile 19.6); creek & flat campsites above high tide that split Zone 3 into 2.1 mi + 2.4 mi.',
  },
  {
    id: 'buck-creek',
    name: 'Buck Creek',
    mileNtoS: 20.5,
    lat: 40.106678,
    lon: -124.118781,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'Inside Zone 3 (mile 20.5); bluff campsites above high tide that split Zone 3 into 3.0 mi + 1.5 mi.',
  },
  {
    id: 'gitchell-creek',
    name: 'Gitchell Creek',
    mileNtoS: 22.0,
    lat: 40.094759,
    lon: -124.103601,
    type: 'camp',
    hasWater: true,
    hasCamp: true,
    note: 'South gate of Zone 3. Final 2.6 mi to Black Sands Beach is passable at any tide.',
  },
  {
    id: 'black-sands',
    name: 'Black Sands Beach (Shelter Cove)',
    mileNtoS: 24.6,
    lat: 40.045214,
    lon: -124.078632,
    type: 'trailhead',
    hasWater: false,
    hasCamp: false,
    note: 'Southern terminus at Shelter Cove. Shuttle pickup / parking.',
  },
];

export const WAYPOINT_BY_ID: Record<string, Waypoint> = Object.fromEntries(
  WAYPOINTS.map((w) => [w.id, w])
);

export const ZONE_BY_ID: Record<'zone-1' | 'zone-2' | 'zone-3', TideZone> = {
  'zone-1': TIDE_ZONES[0],
  'zone-2': TIDE_ZONES[1],
  'zone-3': TIDE_ZONES[2],
};

/**
 * Realistic 2 to 6 day itineraries in North -> South direction.
 * South -> North automatically mirrors the day order and zone entry sequence.
 */
const ITINERARIES_N_TO_S: Record<number, ItineraryDayTemplate[]> = {
  2: [
    {
      dayNumber: 1,
      fromId: 'mattole',
      toId: 'spanish-flat',
      zonesCrossed: ['zone-1', 'zone-2'],
      campNote: 'Big opening push (11.0 mi): clear Punta Gorda & Zone 2 on Day 1 low tide, camp at Spanish Flat.',
    },
    {
      dayNumber: 2,
      fromId: 'spanish-flat',
      toId: 'black-sands',
      zonesCrossed: ['zone-3'],
      campNote: 'Long finish (13.6 mi): hike past Big Flat, enter Zone 3 on outgoing tide, exit at Black Sands Beach.',
    },
  ],
  3: [
    {
      dayNumber: 1,
      fromId: 'mattole',
      toId: 'randall-creek',
      zonesCrossed: ['zone-1', 'zone-2'],
      campNote: '9.5 mi: cross Zone 1 & Zone 2 during Day 1 low-tide window; camp at Randall Creek.',
    },
    {
      dayNumber: 2,
      fromId: 'randall-creek',
      toId: 'big-flat',
      zonesCrossed: [],
      campNote: '7.0 mi: relaxed tide-free coastal bluff day past Spanish Flat & Kinsey Creek to Big Flat.',
    },
    {
      dayNumber: 3,
      fromId: 'big-flat',
      toId: 'black-sands',
      zonesCrossed: ['zone-3'],
      campNote: '8.1 mi: hit Miller Flat for Zone 3 outgoing tide (< 3.0 ft), finish at Black Sands Beach.',
    },
  ],
  4: [
    {
      dayNumber: 1,
      fromId: 'mattole',
      toId: 'sea-lion-gulch',
      zonesCrossed: ['zone-1'],
      campNote: '5.5 mi: easy start past Punta Gorda (Zone 1, < 6.0 ft); stage at Sea Lion Gulch for Zone 2.',
    },
    {
      dayNumber: 2,
      fromId: 'sea-lion-gulch',
      toId: 'spanish-flat',
      zonesCrossed: ['zone-2'],
      campNote: '5.5 mi: wake for the Day 2 Zone 2 (< 2.5 ft) window, then camp on the bluffs at Spanish Flat.',
    },
    {
      dayNumber: 3,
      fromId: 'spanish-flat',
      toId: 'big-flat',
      zonesCrossed: [],
      campNote: '5.5 mi: tide-independent day along wide beaches to Big Flat.',
    },
    {
      dayNumber: 4,
      fromId: 'big-flat',
      toId: 'black-sands',
      zonesCrossed: ['zone-3'],
      campNote: '8.1 mi: cross Zone 3 (< 3.0 ft) from Miller Flat to Gitchell Creek, exit at Shelter Cove.',
    },
  ],
  5: [
    {
      dayNumber: 1,
      fromId: 'mattole',
      toId: 'sea-lion-gulch',
      zonesCrossed: ['zone-1'],
      campNote: '5.5 mi: cross Zone 1 (< 6.0 ft), visit Punta Gorda Lighthouse, camp at Sea Lion Gulch.',
    },
    {
      dayNumber: 2,
      fromId: 'sea-lion-gulch',
      toId: 'randall-creek',
      zonesCrossed: ['zone-2'],
      campNote: '4.0 mi: dedicated Zone 2 (< 2.5 ft) crossing day; camp right at Randall Creek.',
    },
    {
      dayNumber: 3,
      fromId: 'randall-creek',
      toId: 'kinsey-creek',
      zonesCrossed: [],
      campNote: '3.7 mi: short recovery day through Spanish Flat to Kinsey Creek.',
    },
    {
      dayNumber: 4,
      fromId: 'kinsey-creek',
      toId: 'big-flat',
      zonesCrossed: [],
      campNote: '3.3 mi: easy coastal stroll to Big Flat; stage for Zone 3.',
    },
    {
      dayNumber: 5,
      fromId: 'big-flat',
      toId: 'black-sands',
      zonesCrossed: ['zone-3'],
      campNote: '8.1 mi: cross Zone 3 (< 3.0 ft) in the daylight window, finish at Black Sands Beach.',
    },
  ],
  6: [
    {
      dayNumber: 1,
      fromId: 'mattole',
      toId: 'sea-lion-gulch',
      zonesCrossed: ['zone-1'],
      campNote: '5.5 mi: unhurried start past Punta Gorda (Zone 1); camp at Sea Lion Gulch.',
    },
    {
      dayNumber: 2,
      fromId: 'sea-lion-gulch',
      toId: 'randall-creek',
      zonesCrossed: ['zone-2'],
      campNote: '4.0 mi: cross Zone 2 (< 2.5 ft) at peak low-tide window; camp at Randall Creek.',
    },
    {
      dayNumber: 3,
      fromId: 'randall-creek',
      toId: 'spanish-flat',
      zonesCrossed: [],
      campNote: '1.5 mi: short hop to Spanish Flat for a rest/exploration day.',
    },
    {
      dayNumber: 4,
      fromId: 'spanish-flat',
      toId: 'big-flat',
      zonesCrossed: [],
      campNote: '5.5 mi: scenic bluff and black-sand walk to Big Flat.',
    },
    {
      dayNumber: 5,
      fromId: 'big-flat',
      toId: 'gitchell-creek',
      zonesCrossed: ['zone-3'],
      campNote: '5.5 mi: cross Zone 3 (< 3.0 ft) from Miller Flat to Gitchell Creek.',
    },
    {
      dayNumber: 6,
      fromId: 'gitchell-creek',
      toId: 'black-sands',
      zonesCrossed: [],
      campNote: '2.6 mi: easy final morning walk along Black Sands Beach to Shelter Cove.',
    },
  ],
};

export function getItinerary(days: number, direction: Direction): ItineraryDayTemplate[] {
  const clamped = Math.max(2, Math.min(6, days));
  const base = ITINERARIES_N_TO_S[clamped];
  if (direction === 'N_TO_S') {
    return base;
  }
  // Reverse for South -> North
  return [...base]
    .reverse()
    .map((step, idx) => ({
      dayNumber: idx + 1,
      fromId: step.toId,
      toId: step.fromId,
      zonesCrossed: [...step.zonesCrossed].reverse(),
      campNote: step.campNote
        .replace('Big opening push', 'Big finish')
        .replace('finish at Black Sands Beach', 'finish at Mattole Trailhead')
        .replace('exit at Black Sands Beach', 'exit at Mattole Trailhead')
        .replace('exit at Shelter Cove', 'exit at Mattole Trailhead'),
    }));
}

export function getWaypointDistanceMiles(fromId: string, toId: string): number {
  const a = WAYPOINT_BY_ID[fromId];
  const b = WAYPOINT_BY_ID[toId];
  if (!a || !b) return 0;
  return Math.round(Math.abs(b.mileNtoS - a.mileNtoS) * 10) / 10;
}

export function getDirectionalMile(mileNtoS: number, direction: Direction): number {
  return direction === 'N_TO_S'
    ? Math.round(mileNtoS * 10) / 10
    : Math.round((TOTAL_TRAIL_MILES - mileNtoS) * 10) / 10;
}

export interface ZoneLegSegment {
  zone: TideZone;
  isPartial: boolean;
  entryMile: number;
  exitMile: number;
  entryName: string;
  exitName: string;
  segmentMiles: number;
  crossingHours: number;
  displayLabel: string;
  compactLabel: string;
}

export interface ZoneSplitOption {
  campId: string;
  campName: string;
  kind: 'mid-zone' | 'stage-before' | 'layover';
  buttonLabel: string;
  tooltip: string;
}

function findLandmarkNameNearMile(mile: number): string {
  let best = WAYPOINTS[0];
  let bestDist = Infinity;
  for (const wp of WAYPOINTS) {
    const d = Math.abs(wp.mileNtoS - mile);
    if (d < bestDist) {
      bestDist = d;
      best = wp;
    }
  }
  return best.name.replace(' (Shelter Cove)', '').replace(' Lighthouse', '');
}

/**
 * Computes the exact portion of `zone` traversed on a leg from `fromId` to `toId`.
 * Returns null if the leg does not enter `zone`.
 */
export function getZoneLegSegment(
  zone: TideZone,
  fromId: string,
  toId: string,
  direction: Direction
): ZoneLegSegment | null {
  const fromWp = WAYPOINT_BY_ID[fromId];
  const toWp = WAYPOINT_BY_ID[toId];
  if (!fromWp || !toWp) return null;

  const legLo = Math.min(fromWp.mileNtoS, toWp.mileNtoS);
  const legHi = Math.max(fromWp.mileNtoS, toWp.mileNtoS);

  const segLo = Math.max(legLo, zone.mileStartNtoS);
  const segHi = Math.min(legHi, zone.mileEndNtoS);
  const rawMiles = segHi - segLo;
  if (rawMiles <= 0.01) return null;

  const segmentMiles = Math.round(rawMiles * 100) / 100;
  const crossingHours = Math.round(((segmentMiles / zone.lengthMiles) * zone.crossingHours) * 100) / 100;
  const isPartial = segmentMiles < zone.lengthMiles - 0.05;

  const entryMile = direction === 'N_TO_S' ? segLo : segHi;
  const exitMile = direction === 'N_TO_S' ? segHi : segLo;
  const entryName = findLandmarkNameNearMile(entryMile);
  const exitName = findLandmarkNameNearMile(exitMile);

  const displayLabel = isPartial
    ? `Zone ${zone.number} (Part) · ${entryName} → ${exitName}`
    : zone.shortName;
  const compactLabel = isPartial
    ? `Z${zone.number} (${segmentMiles.toFixed(1)}mi)`
    : `Z${zone.number}`;

  return {
    zone,
    isPartial,
    entryMile,
    exitMile,
    entryName,
    exitName,
    segmentMiles,
    crossingHours,
    displayLabel,
    compactLabel,
  };
}

export function getZonesCrossedOnLeg(
  fromId: string,
  toId: string,
  direction: Direction
): ('zone-1' | 'zone-2' | 'zone-3')[] {
  const ordered = direction === 'N_TO_S' ? TIDE_ZONES : [...TIDE_ZONES].reverse();
  const res: ('zone-1' | 'zone-2' | 'zone-3')[] = [];
  for (const z of ordered) {
    if (getZoneLegSegment(z, fromId, toId, direction) !== null) {
      res.push(z.id);
    }
  }
  return res;
}

const STAGING_CAMP_BEFORE_ZONE: Record<
  Direction,
  Record<'zone-1' | 'zone-2' | 'zone-3', string>
> = {
  N_TO_S: {
    'zone-1': 'mattole',
    'zone-2': 'sea-lion-gulch',
    'zone-3': 'miller-flat',
  },
  S_TO_N: {
    'zone-3': 'gitchell-creek',
    'zone-2': 'randall-creek',
    'zone-1': 'sea-lion-gulch',
  },
};

/**
 * Returns available camp split points for breaking up or staging before `seg` on `day`:
 * 1) Mid-zone camps strictly inside `seg` (Cooskie Creek in Zone 2; Shipman Creek & Buck Creek in Zone 3)
 * 2) Pre-zone staging camp (or layover day if already at the entry camp)
 */
export function getSplitOptionsForZoneSegment(
  day: ItineraryDayTemplate,
  seg: ZoneLegSegment,
  direction: Direction
): ZoneSplitOption[] {
  const options: ZoneSplitOption[] = [];
  const segLo = Math.min(seg.entryMile, seg.exitMile);
  const segHi = Math.max(seg.entryMile, seg.exitMile);

  // 1. Mid-zone camps strictly inside this crossed segment
  const midCamps = WAYPOINTS.filter(
    (wp) => wp.hasCamp && wp.mileNtoS > segLo + 0.05 && wp.mileNtoS < segHi - 0.05
  ).sort((a, b) => (direction === 'N_TO_S' ? a.mileNtoS - b.mileNtoS : b.mileNtoS - a.mileNtoS));

  for (const wp of midCamps) {
    const todayMi = Math.round(Math.abs(wp.mileNtoS - seg.entryMile) * 10) / 10;
    const tomorrowMi = Math.round(Math.abs(seg.exitMile - wp.mileNtoS) * 10) / 10;
    const shortCamp = wp.name.replace(' Creek', ' Cr.');
    options.push({
      campId: wp.id,
      campName: wp.name,
      kind: 'mid-zone',
      buttonLabel: `Split @ ${shortCamp} (${todayMi}+${tomorrowMi} mi)`,
      tooltip: `Break up Zone ${seg.zone.number} by camping at ${wp.name}: hike ${todayMi} mi in-zone today and ${tomorrowMi} mi tomorrow`,
    });
  }

  // 2. Staging camp right at the entry of this segment (or pre-zone gate)
  let entryGateId = STAGING_CAMP_BEFORE_ZONE[direction][seg.zone.id];
  if (seg.isPartial) {
    const match = WAYPOINTS.find(
      (wp) => wp.hasCamp && Math.abs(wp.mileNtoS - seg.entryMile) < 0.15
    );
    if (match) entryGateId = match.id;
  }
  const gateWp = WAYPOINT_BY_ID[entryGateId];
  const gateName = gateWp?.name.replace(' (Shelter Cove)', '') ?? entryGateId;

  if (day.fromId !== entryGateId) {
    options.push({
      campId: entryGateId,
      campName: gateName,
      kind: 'stage-before',
      buttonLabel: `Stage @ ${gateName.replace(' Creek', ' Cr.')}`,
      tooltip: `Camp at ${gateName} before entering ${seg.displayLabel} and cross tomorrow`,
    });
  } else {
    options.push({
      campId: entryGateId,
      campName: gateName,
      kind: 'layover',
      buttonLabel: `Hold Day @ ${gateName.replace(' Creek', ' Cr.')}`,
      tooltip: `Take a layover day at ${gateName} and wait for tomorrow's low-tide window`,
    });
  }

  return options;
}

/**
 * Splits `dayIdx` at `campWaypointId` (either a mid-zone camp like Cooskie, Shipman,
 * or Buck Creek that breaks up the impassable zone across two days, or a pre-zone staging camp).
 */
export function splitItineraryAtCamp(
  itinerary: ItineraryDayTemplate[],
  dayIdx: number,
  campWaypointId: string,
  zoneId: 'zone-1' | 'zone-2' | 'zone-3',
  direction: Direction
): ItineraryDayTemplate[] {
  const targetDay = itinerary[dayIdx];
  if (!targetDay) return itinerary;

  const campWp = WAYPOINT_BY_ID[campWaypointId];
  if (!campWp) return itinerary;

  const campName = campWp.name.replace(' (Shelter Cove)', '');
  const destName =
    WAYPOINT_BY_ID[targetDay.toId]?.name.replace(' (Shelter Cove)', '') ?? targetDay.toId;
  const zone = ZONE_BY_ID[zoneId];

  const isLayover = targetDay.fromId === campWaypointId;
  const zonesToday = isLayover
    ? []
    : getZonesCrossedOnLeg(targetDay.fromId, campWaypointId, direction);
  const zonesTomorrow = getZonesCrossedOnLeg(campWaypointId, targetDay.toId, direction);

  const todaySeg = getZoneLegSegment(zone, targetDay.fromId, campWaypointId, direction);
  const tomorrowSeg = getZoneLegSegment(zone, campWaypointId, targetDay.toId, direction);
  const isMidZoneSplit = !isLayover && todaySeg !== null && tomorrowSeg !== null;

  const firstHalf: ItineraryDayTemplate = {
    dayNumber: targetDay.dayNumber,
    fromId: targetDay.fromId,
    toId: campWaypointId,
    zonesCrossed: zonesToday,
    campNote: isLayover
      ? `Hold / rest day at ${campName} waiting for tomorrow's ${zone.shortName} low-tide window.`
      : isMidZoneSplit
        ? `Mid-zone split: cross first ${todaySeg.segmentMiles} mi of Zone ${zone.number} (${todaySeg.entryName} → ${campName}) and camp above high tide at ${campName}.`
        : `Split day: hike to ${campName} and stage before ${zone.shortName} for tomorrow's tide.`,
  };

  const secondHalf: ItineraryDayTemplate = {
    dayNumber: targetDay.dayNumber + 1,
    fromId: campWaypointId,
    toId: targetDay.toId,
    zonesCrossed: zonesTomorrow,
    campNote: isMidZoneSplit
      ? `Finish remaining ${tomorrowSeg.segmentMiles} mi of Zone ${zone.number} (${campName} → ${tomorrowSeg.exitName}) on today's low tide, continue to ${destName}.`
      : `Cross ${zone.shortName} from ${campName} on today's low-tide window, continue to ${destName}.`,
  };

  const updated = [
    ...itinerary.slice(0, dayIdx),
    firstHalf,
    secondHalf,
    ...itinerary.slice(dayIdx + 1),
  ];

  return updated.map((d, i) => ({ ...d, dayNumber: i + 1 }));
}

export function splitItineraryForZone(
  itinerary: ItineraryDayTemplate[],
  dayIdx: number,
  zoneId: 'zone-1' | 'zone-2' | 'zone-3',
  direction: Direction
): ItineraryDayTemplate[] {
  const gateCampId = STAGING_CAMP_BEFORE_ZONE[direction][zoneId];
  return splitItineraryAtCamp(itinerary, dayIdx, gateCampId, zoneId, direction);
}

export interface DayEndStepOptions {
  boundaryDayIdx: number;
  isAdjustingStartOfFinalDay: boolean;
  prevLocation: Waypoint | null;
  nextLocation: Waypoint | null;
}

export function describeLegNote(fromId: string, toId: string, direction: Direction): string {
  const fromWp = WAYPOINT_BY_ID[fromId];
  const toWp = WAYPOINT_BY_ID[toId];
  const fromName = fromWp?.name.replace(' (Shelter Cove)', '') ?? fromId;
  const toName = toWp?.name.replace(' (Shelter Cove)', '') ?? toId;

  if (fromId === toId) {
    return `Hold / rest day at ${toName}.`;
  }

  const miles = getWaypointDistanceMiles(fromId, toId);
  const zones = getZonesCrossedOnLeg(fromId, toId, direction);
  const isTerminus = toWp?.type === 'trailhead';

  if (zones.length === 0) {
    return `${miles} mi: tide-free coastal hike from ${fromName}, ${isTerminus ? 'finish at' : 'camp at'} ${toName}.`;
  }

  const segDescriptions = zones
    .map((zId) => {
      const seg = getZoneLegSegment(ZONE_BY_ID[zId], fromId, toId, direction);
      if (!seg) return ZONE_BY_ID[zId].shortName;
      return seg.isPartial
        ? `${seg.displayLabel} (${seg.segmentMiles} mi, < ${seg.zone.thresholdFt.toFixed(1)} ft)`
        : `Zone ${seg.zone.number} (${seg.zone.name}, < ${seg.zone.thresholdFt.toFixed(1)} ft)`;
    })
    .join(' & ');

  return `${miles} mi: cross ${segDescriptions}; ${isTerminus ? 'exit at' : 'camp at'} ${toName}.`;
}

/**
 * Returns the previous and next valid camp locations along the trail in hiking order
 * for sliding `dayIdx`'s segment endpoint (or on the final day, sliding where the final leg begins).
 */
export function getDayEndStepOptions(
  itinerary: ItineraryDayTemplate[],
  dayIdx: number,
  direction: Direction
): DayEndStepOptions | null {
  if (itinerary.length < 2) return null;

  const isFinalDay = dayIdx === itinerary.length - 1;
  const boundaryDayIdx = isFinalDay ? dayIdx - 1 : dayIdx;
  const legA = itinerary[boundaryDayIdx];
  const legB = itinerary[boundaryDayIdx + 1];
  if (!legA || !legB) return null;

  const ordered = direction === 'N_TO_S' ? WAYPOINTS : [...WAYPOINTS].reverse();
  const startPos = ordered.findIndex((w) => w.id === legA.fromId);
  const currEndPos = ordered.findIndex((w) => w.id === legA.toId);
  const nextEndPos = ordered.findIndex((w) => w.id === legB.toId);

  if (startPos === -1 || currEndPos === -1 || nextEndPos === -1) return null;

  const validBetween = ordered
    .map((w, pos) => ({ w, pos }))
    .filter(({ w, pos }) => w.hasCamp && pos > startPos && pos < nextEndPos);

  const prevCandidates = validBetween.filter(({ pos }) => pos < currEndPos);
  const nextCandidates = validBetween.filter(({ pos }) => pos > currEndPos);

  return {
    boundaryDayIdx,
    isAdjustingStartOfFinalDay: isFinalDay,
    prevLocation:
      prevCandidates.length > 0 ? prevCandidates[prevCandidates.length - 1].w : null,
    nextLocation: nextCandidates.length > 0 ? nextCandidates[0].w : null,
  };
}

/**
 * Slides `boundaryDayIdx`'s `toId` (and `boundaryDayIdx + 1`'s `fromId`) to `newEndWaypointId`,
 * recalculating crossed tide zones and leg notes for both adjacent days.
 */
export function slideItineraryDayEnd(
  itinerary: ItineraryDayTemplate[],
  boundaryDayIdx: number,
  newEndWaypointId: string,
  direction: Direction
): ItineraryDayTemplate[] {
  const legA = itinerary[boundaryDayIdx];
  const legB = itinerary[boundaryDayIdx + 1];
  if (!legA || !legB || !WAYPOINT_BY_ID[newEndWaypointId]) return itinerary;

  const updatedA: ItineraryDayTemplate = {
    ...legA,
    toId: newEndWaypointId,
    zonesCrossed: getZonesCrossedOnLeg(legA.fromId, newEndWaypointId, direction),
    campNote: describeLegNote(legA.fromId, newEndWaypointId, direction),
  };

  const updatedB: ItineraryDayTemplate = {
    ...legB,
    fromId: newEndWaypointId,
    zonesCrossed: getZonesCrossedOnLeg(newEndWaypointId, legB.toId, direction),
    campNote: describeLegNote(newEndWaypointId, legB.toId, direction),
  };

  return itinerary.map((d, idx) => {
    if (idx === boundaryDayIdx) return updatedA;
    if (idx === boundaryDayIdx + 1) return updatedB;
    return d;
  });
}

/**
 * Reconstructs a custom contiguous itinerary from an ordered array of waypoint IDs
 * `[day1From, day1To, day2To, ..., lastDayTo]`.
 */
export function buildItineraryFromStops(
  stopIds: string[],
  direction: Direction
): ItineraryDayTemplate[] | null {
  if (stopIds.length < 3 || stopIds.length > 12) return null;
  for (const id of stopIds) {
    if (!WAYPOINT_BY_ID[id]) return null;
  }

  const days: ItineraryDayTemplate[] = [];
  for (let i = 0; i < stopIds.length - 1; i++) {
    const fromId = stopIds[i];
    const toId = stopIds[i + 1];
    days.push({
      dayNumber: i + 1,
      fromId,
      toId,
      zonesCrossed: getZonesCrossedOnLeg(fromId, toId, direction),
      campNote: describeLegNote(fromId, toId, direction),
    });
  }
  return days;
}
