import React from 'react';
import {
  Direction,
  ItineraryDayTemplate,
  WAYPOINT_BY_ID,
  ZONE_BY_ID,
  getDayEndStepOptions,
  getSplitOptionsForZoneSegment,
  getWaypointDistanceMiles,
  getZoneLegSegment,
} from '../data/trailData';
import { addDaysYMD, formatDisplayDate } from '../utils/permitUtils';
import { formatMinutesAsTime, getDaylightForDate } from '../utils/solarUtils';
import { DayTideData, evaluateZoneCrossing } from '../utils/tideService';
import { DayHikePlan } from '../utils/hikeTiming';
import { buildEntireTripCalendarEvent } from '../utils/calendarUtils';
import { CalendarActionMenu } from './CalendarActionMenu';
import { ZoneSectionTideGraph } from './ZoneSectionTideGraph';
import {
  CalendarCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Footprints,
  ArrowRight,
  Flame,
  Split,
  Tent,
  RotateCcw,
  Crosshair,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface ItineraryScheduleProps {
  startDateStr: string;
  direction: Direction;
  itinerary: ItineraryDayTemplate[];
  dayPlans: DayHikePlan[];
  selectedDayIdx: number;
  onSelectDay: (idx: number, jumpMinutes?: number) => void;
  onSlideDayEnd: (boundaryDayIdx: number, newEndWaypointId: string) => void;
  onChangeDayStart: (dayIdx: number, startMinutes: number) => void;
  onSplitDayAtCamp: (
    dayIdx: number,
    campWaypointId: string,
    zoneId: 'zone-1' | 'zone-2' | 'zone-3'
  ) => void;
  isCustomized: boolean;
  onResetItinerary: () => void;
  tidesByDate: Record<string, DayTideData>;
  groupSize: number;
  shareUrl?: string;
}

export const ItinerarySchedule: React.FC<ItineraryScheduleProps> = ({
  startDateStr,
  direction,
  itinerary,
  dayPlans,
  selectedDayIdx,
  onSelectDay,
  onSlideDayEnd,
  onChangeDayStart,
  onSplitDayAtCamp,
  isCustomized,
  onResetItinerary,
  tidesByDate,
  groupSize,
  shareUrl,
}) => {
  let hasImpassable = false;
  let hasTight = false;

  const dayRows = itinerary.map((day, idx) => {
    const dateStr = addDaysYMD(startDateStr, idx);
    const dayData = tidesByDate[dateStr];
    const fromWp = WAYPOINT_BY_ID[day.fromId];
    const toWp = WAYPOINT_BY_ID[day.toId];
    const miles = getWaypointDistanceMiles(day.fromId, day.toId);
    const daylight = getDaylightForDate(dateStr);
    const plan = dayPlans[idx];

    const zoneEvals = day.zonesCrossed
      .map((zId) => {
        const zone = ZONE_BY_ID[zId];
        const seg = getZoneLegSegment(zone, day.fromId, day.toId, direction);
        if (!seg) return null;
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
        const effectiveStatus = planned?.status ?? evaluation.status;
        if (effectiveStatus === 'IMPASSABLE') hasImpassable = true;
        if (effectiveStatus === 'TIGHT') hasTight = true;
        const splitOptions = getSplitOptionsForZoneSegment(day, seg, direction);
        return { zone, seg, evaluation, planned, splitOptions };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return { day, idx, dateStr, dayData, fromWp, toWp, miles, daylight, plan, zoneEvals };
  });

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            <Footprints size={17} color="#2dd4bf" />
            {itinerary.length}-Day Schedule &amp; Impassable Section Tide Graphs
          </h2>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            {direction === 'N_TO_S'
              ? 'North → South (Mattole to Black Sands Beach · prevailing NW tailwind)'
              : 'South → North (Black Sands Beach to Mattole · headwind possible)'}{' '}
            · Pace: 2.0 mph approach, 1.0 mph in tide zones
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <CalendarActionMenu
            buttonLabel="Add Trip to Calendar"
            buttonTitle="Create a single multi-day calendar entry for the entire trip with a text version of this schedule in the notes"
            menuHeading={`${itinerary.length}-Day Lost Coast Trail Trip`}
            menuSubheading={`${
              buildEntireTripCalendarEvent({
                startDateStr,
                direction,
                itinerary,
                dayPlans,
                tidesByDate,
                groupSize,
                shareUrl,
              }).dateSpanLabel
            } · Schedule in notes`}
            icon="calendar"
            align="right"
            buttonStyle={{ fontSize: '0.75rem', padding: '5px 9px' }}
            getEventSpec={() =>
              buildEntireTripCalendarEvent({
                startDateStr,
                direction,
                itinerary,
                dayPlans,
                tidesByDate,
                groupSize,
                shareUrl,
              }).spec
            }
            copyText={() =>
              buildEntireTripCalendarEvent({
                startDateStr,
                direction,
                itinerary,
                dayPlans,
                tidesByDate,
                groupSize,
                shareUrl,
              }).scheduleText
            }
          />
          {isCustomized && (
            <button
              type="button"
              className="btn"
              style={{ fontSize: '0.75rem', padding: '4px 9px' }}
              onClick={onResetItinerary}
              title="Restore default itinerary for this trip length"
            >
              <RotateCcw size={12} /> Reset Itinerary
            </button>
          )}
          <span
            className={`badge ${
              hasImpassable ? 'badge-danger' : hasTight ? 'badge-tight' : 'badge-safe'
            }`}
          >
            {hasImpassable ? (
              <>
                <AlertTriangle size={12} /> Impassable Section(s) — Adjust Start, Split at Camp, or Move Dates
              </>
            ) : hasTight ? (
              <>
                <Clock size={12} /> Tight Tide Margins
              </>
            ) : (
              <>
                <CheckCircle2 size={12} /> All Crossings Passable
              </>
            )}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {dayRows.map(
          ({ day, idx, dateStr, dayData, fromWp, toWp, miles, daylight, plan, zoneEvals }) => {
            const isSelected = idx === selectedDayIdx;
            return (
              <div
                key={day.dayNumber}
                onClick={() => onSelectDay(idx)}
                style={{
                  background: isSelected ? 'var(--bg-panel-alt)' : 'var(--bg-app)',
                  border: `1px solid ${isSelected ? 'var(--accent-ocean)' : 'var(--border)'}`,
                  borderRadius: 10,
                  padding: '12px 14px',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease, background 0.15s ease',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span
                      className="mono"
                      style={{
                        background: isSelected ? 'var(--accent-ocean)' : 'var(--bg-hover)',
                        color: isSelected ? '#06131c' : 'var(--text-primary)',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        borderRadius: 6,
                      }}
                    >
                      DAY {day.dayNumber}
                    </span>
                    {(() => {
                      const stepOpts = getDayEndStepOptions(itinerary, idx, direction);
                      const fromLabel = fromWp?.name.replace(' (Shelter Cove)', '') ?? day.fromId;
                      const toLabel = toWp?.name.replace(' (Shelter Cove)', '') ?? day.toId;
                      if (stepOpts && !stepOpts.isAdjustingStartOfFinalDay) {
                        return (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <strong style={{ fontSize: '0.9rem' }}>{fromLabel}</strong>
                            <ArrowRight size={13} style={{ opacity: 0.7 }} />
                            <span
                              className="endpoint-stepper"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="endpoint-stepper-btn"
                                disabled={!stepOpts.prevLocation}
                                title={
                                  stepOpts.prevLocation
                                    ? `Slide Day ${day.dayNumber} end back to ${stepOpts.prevLocation.name}`
                                    : 'Already at first camp after today’s start'
                                }
                                onClick={() => {
                                  if (stepOpts.prevLocation) {
                                    onSlideDayEnd(
                                      stepOpts.boundaryDayIdx,
                                      stepOpts.prevLocation.id
                                    );
                                  }
                                }}
                              >
                                <ChevronLeft size={13} />
                              </button>
                              <span className="endpoint-stepper-label">{toLabel}</span>
                              <button
                                type="button"
                                className="endpoint-stepper-btn"
                                disabled={!stepOpts.nextLocation}
                                title={
                                  stepOpts.nextLocation
                                    ? `Slide Day ${day.dayNumber} end forward to ${stepOpts.nextLocation.name}`
                                    : 'Blocked by next day’s camp — advance next day first'
                                }
                                onClick={() => {
                                  if (stepOpts.nextLocation) {
                                    onSlideDayEnd(
                                      stepOpts.boundaryDayIdx,
                                      stepOpts.nextLocation.id
                                    );
                                  }
                                }}
                              >
                                <ChevronRight size={13} />
                              </button>
                            </span>
                          </span>
                        );
                      }
                      if (stepOpts && stepOpts.isAdjustingStartOfFinalDay) {
                        return (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              className="endpoint-stepper"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="endpoint-stepper-btn"
                                disabled={!stepOpts.prevLocation}
                                title={
                                  stepOpts.prevLocation
                                    ? `Slide final day start back to ${stepOpts.prevLocation.name}`
                                    : 'No earlier camp available after previous day start'
                                }
                                onClick={() => {
                                  if (stepOpts.prevLocation) {
                                    onSlideDayEnd(
                                      stepOpts.boundaryDayIdx,
                                      stepOpts.prevLocation.id
                                    );
                                  }
                                }}
                              >
                                <ChevronLeft size={13} />
                              </button>
                              <span className="endpoint-stepper-label">{fromLabel}</span>
                              <button
                                type="button"
                                className="endpoint-stepper-btn"
                                disabled={!stepOpts.nextLocation}
                                title={
                                  stepOpts.nextLocation
                                    ? `Slide final day start forward to ${stepOpts.nextLocation.name}`
                                    : 'No further camp before trailhead terminus'
                                }
                                onClick={() => {
                                  if (stepOpts.nextLocation) {
                                    onSlideDayEnd(
                                      stepOpts.boundaryDayIdx,
                                      stepOpts.nextLocation.id
                                    );
                                  }
                                }}
                              >
                                <ChevronRight size={13} />
                              </button>
                            </span>
                            <ArrowRight size={13} style={{ opacity: 0.7 }} />
                            <strong style={{ fontSize: '0.9rem' }}>{toLabel}</strong>
                          </span>
                        );
                      }
                      return (
                        <strong style={{ fontSize: '0.9rem' }}>
                          {fromLabel}{' '}
                          <ArrowRight size={13} style={{ verticalAlign: 'middle', opacity: 0.7 }} />{' '}
                          {toLabel}
                        </strong>
                      );
                    })()}
                    {plan && (
                      <span
                        className="mono"
                        style={{
                          fontSize: '0.73rem',
                          color: 'var(--accent-ocean)',
                          background: 'rgba(56, 189, 248, 0.1)',
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          borderRadius: 6,
                          padding: '1px 7px',
                        }}
                      >
                        Start {plan.startLabel}
                        {plan.totalDurationMinutes > 0 ? ` → Camp ~${plan.endLabel}` : ''}
                      </span>
                    )}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: '0.77rem', color: 'var(--text-secondary)' }}
                  >
                    {formatDisplayDate(dateStr)} ·{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>{miles} mi</strong>
                  </div>
                </div>

                <div
                  style={{
                    fontSize: '0.79rem',
                    color: 'var(--text-secondary)',
                    marginBottom: zoneEvals.length > 0 ? 10 : 0,
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  <span>{day.campNote}</span>
                  <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Daylight {daylight.sunriseLabel}–{daylight.sunsetLabel}
                  </span>
                </div>

                {zoneEvals.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {zoneEvals.map(({ zone, seg, evaluation, planned, splitOptions }) => {
                      const activeStatus = planned?.status ?? evaluation.status;
                      const badgeClass =
                        activeStatus === 'SAFE'
                          ? 'badge-safe'
                          : activeStatus === 'TIGHT'
                            ? 'badge-tight'
                            : 'badge-danger';

                      const canSnapToWindow =
                        planned &&
                        evaluation.entryMinutes !== null &&
                        Math.abs(planned.plannedEntryMinutes - evaluation.entryMinutes) >= 12;

                      return (
                        <div
                          key={`${zone.id}-${seg.entryMile}-${seg.exitMile}`}
                          style={{
                            background: 'rgba(11, 18, 24, 0.78)',
                            border: `1px solid ${
                              activeStatus === 'IMPASSABLE'
                                ? 'rgba(239, 68, 68, 0.4)'
                                : 'var(--border)'
                            }`,
                            borderRadius: 8,
                            padding: '10px 12px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                            }}
                          >
                            <div style={{ flex: '1 1 260px' }}>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  marginBottom: 3,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span className={`badge ${badgeClass}`}>{activeStatus}</span>
                                <strong style={{ fontSize: '0.84rem' }}>
                                  {seg.displayLabel} (&lt;{zone.thresholdFt.toFixed(1)} ft ·{' '}
                                  {seg.segmentMiles} mi ·{' '}
                                  {seg.crossingHours < 1
                                    ? `~${Math.round(seg.crossingHours * 60)}m`
                                    : `~${seg.crossingHours}h`}
                                  )
                                </strong>
                              </div>
                              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                                {planned ? planned.summary : evaluation.reason}
                              </div>
                              {evaluation.entryMinutes !== null ? (
                                <div
                                  className="mono"
                                  style={{
                                    fontSize: '0.71rem',
                                    color: 'var(--text-muted)',
                                    marginTop: 2,
                                  }}
                                >
                                  {zone.requiresRecedingEntry ? (
                                    <>
                                      Target low-tide crossing: {evaluation.entryTimeLabel} –{' '}
                                      {evaluation.exitTimeLabel} (hit-it-by{' '}
                                      {evaluation.enterByDeadlineLabel}
                                      {evaluation.minTideFt !== null
                                        ? ` · low ${evaluation.minTideFt.toFixed(1)} ft`
                                        : ''}
                                      )
                                    </>
                                  ) : (
                                    <>
                                      Daylight passable span (&lt;{zone.thresholdFt.toFixed(1)} ft):{' '}
                                      {evaluation.windowStartMinutes !== null &&
                                      evaluation.windowEndMinutes !== null
                                        ? `${formatMinutesAsTime(evaluation.windowStartMinutes)} – ${formatMinutesAsTime(evaluation.windowEndMinutes)}`
                                        : `${evaluation.entryTimeLabel} – ${evaluation.exitTimeLabel}`}{' '}
                                      (only ~15m needed at 1 mph)
                                    </>
                                  )}
                                </div>
                              ) : (
                                <div
                                  className="mono"
                                  style={{
                                    fontSize: '0.71rem',
                                    color: 'var(--danger)',
                                    marginTop: 2,
                                  }}
                                >
                                  {evaluation.reason}
                                </div>
                              )}
                            </div>

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                              }}
                            >
                              {planned && (
                                <div
                                  className="mono"
                                  style={{
                                    fontSize: '0.75rem',
                                    lineHeight: 1.45,
                                    marginRight: 4,
                                  }}
                                >
                                  <div>
                                    <span style={{ color: 'var(--text-muted)' }}>Planned: </span>
                                    <strong style={{ color: '#2dd4bf' }}>
                                      {planned.plannedEntryLabel}
                                    </strong>
                                    <span style={{ color: 'var(--text-muted)' }}> → </span>
                                    <strong>{planned.plannedExitLabel}</strong>
                                  </div>
                                  {planned.maxHeightFt !== null && (
                                    <div>
                                      <span style={{ color: 'var(--text-muted)' }}>
                                        Crossing tide:{' '}
                                      </span>
                                      <strong
                                        style={{
                                          color:
                                            planned.maxHeightFt > zone.thresholdFt
                                              ? '#ef4444'
                                              : '#eef4f8',
                                        }}
                                      >
                                        {planned.minHeightFt?.toFixed(1)}–
                                        {planned.maxHeightFt.toFixed(1)} ft
                                      </strong>
                                    </div>
                                  )}
                                </div>
                              )}

                              {canSnapToWindow && planned && evaluation.entryMinutes !== null && (
                                <button
                                  type="button"
                                  className="btn"
                                  style={{ fontSize: '0.73rem', padding: '4px 8px' }}
                                  title="Set Day Start Time so you arrive right at the opening of today's low-tide window"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const alignedStart =
                                      Math.round(
                                        (evaluation.entryMinutes! - planned.approachMinutes) / 6
                                      ) * 6;
                                    onSelectDay(idx, evaluation.entryMinutes!);
                                    onChangeDayStart(idx, Math.max(0, Math.min(1380, alignedStart)));
                                  }}
                                >
                                  <Crosshair size={12} /> Snap to Window
                                </button>
                              )}

                              <button
                                type="button"
                                className="btn"
                                style={{ fontSize: '0.73rem', padding: '4px 8px' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const targetMin =
                                    planned?.plannedEntryMinutes ??
                                    evaluation.entryMinutes ??
                                    plan?.startMinutes ??
                                    540;
                                  onSelectDay(idx, Math.min(1434, Math.max(0, targetMin)));
                                }}
                              >
                                <Clock size={12} /> View on Map
                              </button>
                            </div>
                          </div>

                          {/* Split Options Row: Mid-Zone Camps (Cooskie / Shipman / Buck) + Pre-Zone Staging */}
                          {itinerary.length < 10 && splitOptions.length > 0 && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                                marginTop: 2,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: '0.71rem',
                                  color: 'var(--text-muted)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  marginRight: 2,
                                }}
                              >
                                <Split size={11} />
                                Split day:
                              </span>
                              {splitOptions.map((opt) => (
                                <button
                                  key={opt.campId}
                                  type="button"
                                  className={`btn ${
                                    opt.kind === 'mid-zone' && activeStatus !== 'SAFE'
                                      ? 'btn-active'
                                      : ''
                                  }`}
                                  style={{
                                    fontSize: '0.72rem',
                                    padding: '3px 8px',
                                    borderColor:
                                      opt.kind === 'mid-zone'
                                        ? 'rgba(45, 212, 191, 0.4)'
                                        : undefined,
                                  }}
                                  title={opt.tooltip}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSplitDayAtCamp(idx, opt.campId, zone.id);
                                  }}
                                >
                                  {opt.kind === 'mid-zone' ? (
                                    <Tent size={11} color="#2dd4bf" />
                                  ) : (
                                    <Split size={11} />
                                  )}
                                  {opt.buttonLabel}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Embedded Daily Tide Graph for this Impassable Section */}
                          {planned && plan && (
                            <ZoneSectionTideGraph
                              dateStr={dateStr}
                              dayNumber={day.dayNumber}
                              dayStartMinutes={plan.startMinutes}
                              dayData={dayData}
                              planned={planned}
                              optimalEval={evaluation}
                              onChangeDayStart={(newStart) => {
                                onSelectDay(idx);
                                onChangeDayStart(idx, newStart);
                              }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      marginTop: 4,
                    }}
                  >
                    <CalendarCheck size={13} color="#10b981" />
                    <span>No impassable tide zones on this leg — hike at any daylight hour.</span>
                  </div>
                )}
              </div>
            );
          }
        )}
      </div>

      <div
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop: '1px solid var(--border)',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <Flame size={13} color="#f59e0b" />
        <span>
          BigDirtyHikes rule: always enter impassable zones on a receding tide, check NWS Shelter Cove swell/buoy data the day before, and verify the official yearly impassable-dates list on Recreation.gov #445864.
        </span>
      </div>
    </div>
  );
};
