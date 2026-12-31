import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Direction,
  WAYPOINT_BY_ID,
  ZONE_BY_ID,
  getItinerary,
  getZoneLegSegment,
  ItineraryDayTemplate,
  slideItineraryDayEnd,
  splitItineraryAtCamp,
} from './data/trailData';
import { addDaysYMD, formatYMD } from './utils/permitUtils';
import { fetchShelterCoveTides, TideFetchResult } from './utils/tideService';
import { evaluateCandidateDates } from './utils/tripScorer';
import {
  buildDayHikePlan,
  travelMinutesBetweenMiles,
} from './utils/hikeTiming';
import { loadSavedSettings, saveSettingsCookie } from './utils/settingsCookie';
import { buildShareableTripUrl, parseTripStateFromUrl } from './utils/shareUrl';
import { useIsMobile } from './hooks/useIsMobile';
import { APP_GIT_HASH, APP_VERSION } from './version';
import { CoastalMap } from './components/CoastalMap';
import { TripTideOverview } from './components/TripTideOverview';
import { ItinerarySchedule } from './components/ItinerarySchedule';
import { PermitPlannerCard } from './components/PermitPlannerCard';
import { TrailChecklistCard } from './components/TrailChecklistCard';
import { BestDatesStrip } from './components/BestDatesStrip';
import { AlmanacCard } from './components/AlmanacCard';
import { DisclaimerModal } from './components/DisclaimerModal';
import { AnnualCalendarModal } from './components/AnnualCalendarModal';
import { PrintTripSheet } from './components/PrintTripSheet';
import { CalendarActionMenu } from './components/CalendarActionMenu';
import { buildEntireTripCalendarEvent } from './utils/calendarUtils';
import { downloadTripGpx } from './utils/gpxUtils';
import {
  Mountain,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Loader2,
  AlertCircle,
  Calendar,
  Link2,
  Check,
  Printer,
  Github,
  Scale,
  Map as MapIcon,
  ChevronDown,
  ChevronUp,
  Route,
} from 'lucide-react';

export function App() {
  const isMobile = useIsMobile(768);
  const initialUrlState = useMemo(() => parseTripStateFromUrl(), []);
  const initialCookieSettings = useMemo(() => loadSavedSettings(), []);

  // Priority: 1) Shareable URL parameters, 2) Saved cookie (snapping past dates), 3) +90d default
  const [startDateStr, setStartDateStr] = useState<string>(() => {
    if (initialUrlState?.startDateStr) return initialUrlState.startDateStr;
    if (initialCookieSettings) return initialCookieSettings.startDateStr;
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return formatYMD(d);
  });
  const [stripCenterDateStr, setStripCenterDateStr] = useState<string>(startDateStr);
  const [tripDays, setTripDays] = useState<number>(
    () => initialUrlState?.tripDays ?? initialCookieSettings?.tripDays ?? 3
  );
  const [direction, setDirection] = useState<Direction>(
    () => initialUrlState?.direction ?? initialCookieSettings?.direction ?? 'N_TO_S'
  );
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(
    () => initialUrlState?.selectedDayIdx ?? 0
  );
  const [selectedMinutes, setSelectedMinutes] = useState<number>(9 * 60); // 9:00 AM
  const [dayStartOverrides, setDayStartOverrides] = useState<Record<number, number>>(
    () => initialUrlState?.dayStartOverrides ?? {}
  );
  const [customItinerary, setCustomItinerary] = useState<ItineraryDayTemplate[] | null>(
    () => initialUrlState?.customItinerary ?? null
  );

  const [tideResult, setTideResult] = useState<TideFetchResult | null>(null);
  const [loadingTides, setLoadingTides] = useState<boolean>(true);
  const [calendarOpen, setCalendarOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [groupSize, setGroupSize] = useState<number>(2);
  const [checklistChecked, setChecklistChecked] = useState<Record<string, boolean>>({});
  const [mapExpandedMobile, setMapExpandedMobile] = useState<boolean>(true);
  const copyTimeoutRef = useRef<number | null>(null);

  // Persist base settings to cookie whenever they change
  useEffect(() => {
    saveSettingsCookie({ startDateStr, tripDays, direction });
  }, [startDateStr, tripDays, direction]);

  // If the page already has ?date= query params in the address bar, keep them in sync as settings change
  useEffect(() => {
    if (!window.location.search.includes('date=')) return;
    const updatedUrl = buildShareableTripUrl({
      startDateStr,
      tripDays,
      direction,
      customItinerary,
      dayStartOverrides,
      selectedDayIdx,
    });
    window.history.replaceState(null, '', updatedUrl);
  }, [
    startDateStr,
    tripDays,
    direction,
    customItinerary,
    dayStartOverrides,
    selectedDayIdx,
  ]);

  const handleCopyShareLink = async () => {
    const shareUrl = buildShareableTripUrl({
      startDateStr,
      tripDays,
      direction,
      customItinerary,
      dayStartOverrides,
      selectedDayIdx,
    });

    window.history.replaceState(null, '', shareUrl);

    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }

    setCopiedLink(true);
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopiedLink(false);
    }, 2200);
  };

  const currentShareUrl = useMemo(
    () =>
      buildShareableTripUrl({
        startDateStr,
        tripDays,
        direction,
        customItinerary,
        dayStartOverrides,
        selectedDayIdx,
      }),
    [
      startDateStr,
      tripDays,
      direction,
      customItinerary,
      dayStartOverrides,
      selectedDayIdx,
    ]
  );

  const handlePrintPdf = () => {
    const prevTitle = document.title;
    document.title = `Lost-Coast-Trail-Plan-${startDateStr}-${itinerary.length}d`;
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleExportGpx = () => {
    downloadTripGpx({
      startDateStr,
      direction,
      itinerary,
      dayPlans,
      tidesByDate: tideResult?.byDate ?? {},
      groupSize,
      shareUrl: currentShareUrl,
    });
  };

  const handleToggleChecklistItem = (id: string) => {
    setChecklistChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateStartDate = (
    nextYmd: string,
    resetSelectedDay = false,
    forceCenterStrip = false
  ) => {
    setStartDateStr(nextYmd);
    setDayStartOverrides({});
    if (resetSelectedDay) {
      setSelectedDayIdx(0);
    }
    const minInner = addDaysYMD(stripCenterDateStr, -2);
    const maxInner = addDaysYMD(stripCenterDateStr, 2);
    if (forceCenterStrip || nextYmd < minInner || nextYmd > maxInner) {
      setStripCenterDateStr(nextYmd);
    }
  };

  const updateTripDays = (nextDays: number) => {
    setTripDays(nextDays);
    setCustomItinerary(null);
    setDayStartOverrides({});
  };

  const updateDirection = (nextDir: Direction) => {
    setDirection(nextDir);
    setCustomItinerary(null);
    setDayStartOverrides({});
  };

  const itinerary = useMemo(
    () => customItinerary ?? getItinerary(tripDays, direction),
    [customItinerary, tripDays, direction]
  );

  const effectiveDays = itinerary.length;

  const windowBeginStr = useMemo(
    () => addDaysYMD(stripCenterDateStr, -3),
    [stripCenterDateStr]
  );
  const windowEndStr = useMemo(
    () => addDaysYMD(stripCenterDateStr, 3 + effectiveDays),
    [stripCenterDateStr, effectiveDays]
  );

  // Clamp selectedDayIdx when itinerary shrinks
  useEffect(() => {
    if (selectedDayIdx >= effectiveDays) {
      setSelectedDayIdx(effectiveDays - 1);
    }
  }, [effectiveDays, selectedDayIdx]);

  // Fetch NOAA Shelter Cove tides for the 7-day candidate window + trip duration
  useEffect(() => {
    let cancelled = false;
    setLoadingTides(true);
    fetchShelterCoveTides(windowBeginStr, windowEndStr).then((res) => {
      if (!cancelled) {
        setTideResult(res);
        setLoadingTides(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [windowBeginStr, windowEndStr]);

  const candidateDates = useMemo(
    () =>
      evaluateCandidateDates(
        stripCenterDateStr,
        tripDays,
        direction,
        tideResult?.byDate ?? {}
      ),
    [stripCenterDateStr, tripDays, direction, tideResult]
  );

  const dayPlans = useMemo(() => {
    const byDate = tideResult?.byDate ?? {};
    return itinerary.map((day, idx) => {
      const dateStr = addDaysYMD(startDateStr, idx);
      const nextDateStr = addDaysYMD(startDateStr, idx + 1);
      return buildDayHikePlan(
        day,
        idx,
        direction,
        dateStr,
        dayStartOverrides[idx],
        byDate[dateStr],
        byDate[nextDateStr]
      );
    });
  }, [itinerary, startDateStr, direction, dayStartOverrides, tideResult]);

  const handleSplitDayAtCamp = (
    dayIdx: number,
    campWaypointId: string,
    zoneId: 'zone-1' | 'zone-2' | 'zone-3'
  ) => {
    const next = splitItineraryAtCamp(itinerary, dayIdx, campWaypointId, zoneId, direction);
    setCustomItinerary(next);
    setDayStartOverrides({});
    setSelectedDayIdx(Math.min(dayIdx + 1, next.length - 1));
  };

  const handleSlideDayEnd = (boundaryDayIdx: number, newEndWaypointId: string) => {
    const next = slideItineraryDayEnd(itinerary, boundaryDayIdx, newEndWaypointId, direction);
    setCustomItinerary(next);
    // Clear manual start-time overrides only on the two affected legs so they re-optimize
    setDayStartOverrides((prev) => {
      const copy = { ...prev };
      delete copy[boundaryDayIdx];
      delete copy[boundaryDayIdx + 1];
      return copy;
    });
  };

  const activeDayIdx = Math.min(selectedDayIdx, effectiveDays - 1);
  const activeDay = itinerary[activeDayIdx] ?? itinerary[0];
  const activeDateStr = addDaysYMD(startDateStr, activeDayIdx);
  const activeDayTide = tideResult?.byDate[activeDateStr];

  // Current height & slope at selectedMinutes
  const currentTideSample = useMemo(() => {
    if (!activeDayTide || activeDayTide.points.length === 0) {
      return { heightFt: null, slopeFtPerHr: 0 };
    }
    const closest = activeDayTide.points.reduce((best, p) =>
      Math.abs(p.minutes - selectedMinutes) < Math.abs(best.minutes - selectedMinutes) ? p : best
    );
    return { heightFt: closest.heightFt, slopeFtPerHr: closest.slopeFtPerHr };
  }, [activeDayTide, selectedMinutes]);

  const handleSelectDay = (idx: number, jumpMinutes?: number) => {
    setSelectedDayIdx(idx);
    if (jumpMinutes !== undefined) {
      setSelectedMinutes(jumpMinutes);
    } else {
      const plan = dayPlans[idx];
      if (plan) {
        const focusMin =
          plan.zones.length > 0 ? plan.zones[0].plannedEntryMinutes : plan.startMinutes;
        setSelectedMinutes(Math.max(0, Math.min(1434, focusMin)));
      }
    }
  };

  const handleChangeDayStart = (dayIdx: number, newStartMinutes: number) => {
    const clamped = Math.max(0, Math.min(1380, Math.round(newStartMinutes / 6) * 6));
    setDayStartOverrides((prev) => ({ ...prev, [dayIdx]: clamped }));

    // Move map inspection cursor to the day's primary zone segment entry (or start time)
    const day = itinerary[dayIdx];
    const fromWp = day ? WAYPOINT_BY_ID[day.fromId] : undefined;
    if (day && fromWp && day.zonesCrossed.length > 0) {
      const primaryZone = day.zonesCrossed
        .map((id) => ZONE_BY_ID[id])
        .reduce((a, b) => (b.thresholdFt < a.thresholdFt ? b : a));
      const seg = getZoneLegSegment(primaryZone, day.fromId, day.toId, direction);
      const entryMile = seg ? seg.entryMile : primaryZone.mileStartNtoS;
      const approach = Math.round(travelMinutesBetweenMiles(fromWp.mileNtoS, entryMile));
      const entryMin = Math.round((clamped + approach) / 6) * 6;
      setSelectedMinutes(Math.max(0, Math.min(1434, entryMin)));
    } else {
      setSelectedMinutes(Math.max(0, Math.min(1434, clamped)));
    }
  };

  const handleResetDayStart = (dayIdx: number) => {
    setDayStartOverrides((prev) => {
      const next = { ...prev };
      delete next[dayIdx];
      return next;
    });
  };

  const handleResetAllDayStarts = () => {
    setDayStartOverrides({});
  };

  const shiftStartDate = (delta: number) => {
    updateStartDate(addDaysYMD(startDateStr, delta));
  };

  const jumpToTodayPlus = (daysAhead: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    updateStartDate(formatYMD(d), true, true);
  };

  return (
    <div className="app-shell">
      <DisclaimerModal />
      <AnnualCalendarModal
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        selectedStartDateStr={startDateStr}
        tripDays={tripDays}
        onChangeTripDays={updateTripDays}
        direction={direction}
        onChangeDirection={updateDirection}
        onSelectStartDate={(ymd) => updateStartDate(ymd, true, true)}
      />
      {/* Header */}
      <header className="top-header">
        <div className="brand-title">
          <div className="brand-icon">
            <Mountain size={22} />
          </div>
          <div>
            <h1>Lost Coast Trail · Tide &amp; Permit Planner</h1>
            <div className="brand-subtitle">
              King Range Wilderness · NOAA Station 9418024 (Shelter Cove) · Recreation.gov #445864
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {loadingTides && (
            <span className="badge badge-ocean">
              <Loader2 size={12} className="spin" /> Fetching NOAA Tides…
            </span>
          )}
          {tideResult?.error && (
            <span className="badge badge-tight" title={tideResult.error}>
              <AlertCircle size={12} /> Offline Tide Estimate
            </span>
          )}
          <CalendarActionMenu
            buttonLabel="Add Trip to Calendar"
            buttonTitle="Create a single calendar entry covering the entire trip duration with a text version of the schedule in the notes"
            menuHeading={`${itinerary.length}-Day Lost Coast Trail Trip`}
            menuSubheading={`${
              buildEntireTripCalendarEvent({
                startDateStr,
                direction,
                itinerary,
                dayPlans,
                tidesByDate: tideResult?.byDate ?? {},
                groupSize,
                shareUrl: currentShareUrl,
              }).dateSpanLabel
            } · Schedule in notes`}
            icon="calendar"
            align="right"
            buttonStyle={{ fontSize: '0.79rem', padding: '6px 11px' }}
            getEventSpec={() =>
              buildEntireTripCalendarEvent({
                startDateStr,
                direction,
                itinerary,
                dayPlans,
                tidesByDate: tideResult?.byDate ?? {},
                groupSize,
                shareUrl: currentShareUrl,
              }).spec
            }
            copyText={() =>
              buildEntireTripCalendarEvent({
                startDateStr,
                direction,
                itinerary,
                dayPlans,
                tidesByDate: tideResult?.byDate ?? {},
                groupSize,
                shareUrl: currentShareUrl,
              }).scheduleText
            }
          />
          <button
            type="button"
            className="btn"
            style={{ fontSize: '0.79rem', padding: '6px 11px' }}
            onClick={handleExportGpx}
            title="Download GPX 1.1 file (route, camp waypoints & tide-window notes) for Backpacking Light TRIPS, CalTopo, Gaia GPS, and other services"
          >
            <Route size={15} /> Export GPX
          </button>
          <button
            type="button"
            className="btn"
            style={{ fontSize: '0.79rem', padding: '6px 11px' }}
            onClick={handlePrintPdf}
            title="Save as PDF or print your full trip plan (map, daily tide charts, permit details & checklist)"
          >
            <Printer size={15} /> Export PDF
          </button>
          <button
            type="button"
            className={`btn ${copiedLink ? 'btn-active' : ''}`}
            style={{
              fontSize: '0.79rem',
              padding: '6px 11px',
              borderColor: copiedLink ? 'var(--safe)' : undefined,
              color: copiedLink ? 'var(--safe)' : undefined,
              background: copiedLink ? 'var(--safe-bg)' : undefined,
            }}
            onClick={handleCopyShareLink}
            title="Copy shareable link with your current start date, camps, splits, and start times"
            aria-label="Copy link with current trip settings"
          >
            {copiedLink ? (
              <>
                <Check size={15} /> Link Copied!
              </>
            ) : (
              <>
                <Link2 size={15} /> Copy Trip Link
              </>
            )}
          </button>
        </div>
      </header>

      {/* Controls Bar */}
      <div className="controls-bar">
        {/* Start Date Navigation */}
        <div className="control-group">
          <span className="control-label">Start Date</span>
          <button
            type="button"
            className="btn btn-icon"
            title="Previous day"
            onClick={() => shiftStartDate(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <input
            type="date"
            className="date-input"
            value={startDateStr}
            onChange={(e) => {
              if (e.target.value) updateStartDate(e.target.value);
            }}
          />
          <button
            type="button"
            className="btn btn-icon"
            title="Next day"
            onClick={() => shiftStartDate(1)}
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="btn"
            style={{ fontSize: '0.76rem', padding: '5px 8px' }}
            onClick={() => jumpToTodayPlus(0)}
          >
            Today
          </button>
          <button
            type="button"
            className="btn"
            style={{ fontSize: '0.76rem', padding: '5px 8px' }}
            onClick={() => jumpToTodayPlus(90)}
            title="Jump to 90 days from today (when permits open at 7 AM PT)"
          >
            {isMobile ? '+90d' : '+90d (Permit Edge)'}
          </button>
          <button
            type="button"
            className="btn btn-active"
            style={{ fontSize: '0.76rem', padding: '5px 9px' }}
            onClick={() => setCalendarOpen(true)}
            title="View full-year daily star ratings & moon phases"
          >
            <Calendar size={13} /> Annual Calendar
          </button>
        </div>

        <div className="divider-v" />

        {/* Trip Duration (2 to 6 Days) */}
        <div className="control-group">
          <span className="control-label">Trip Length</span>
          <div className="segmented">
            {[2, 3, 4, 5, 6].map((d) => (
              <button
                key={d}
                type="button"
                className={tripDays === d ? 'active' : ''}
                onClick={() => updateTripDays(d)}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <div className="divider-v" />

        {/* Hiking Direction */}
        <div className="control-group">
          <span className="control-label">Direction</span>
          <div className="segmented">
            <button
              type="button"
              className={direction === 'N_TO_S' ? 'active' : ''}
              onClick={() => updateDirection('N_TO_S')}
            >
              {isMobile ? 'N → S (Mattole)' : 'N → S (Mattole → Black Sands)'}
            </button>
            <button
              type="button"
              className={direction === 'S_TO_N' ? 'active' : ''}
              onClick={() => updateDirection('S_TO_N')}
            >
              <ArrowUpDown size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
              {isMobile ? 'S → N (Black Sands)' : 'S → N (Black Sands → Mattole)'}
            </button>
          </div>
        </div>
      </div>

      {/* Best Start Dates Around Selection */}
      <BestDatesStrip
        selectedStartDateStr={startDateStr}
        stripCenterDateStr={stripCenterDateStr}
        candidates={candidateDates}
        loading={loadingTides}
        onSelectTile={(ymd, idx) => {
          const isOuterEdge = idx === 0 || idx === 6;
          setStartDateStr(ymd);
          setDayStartOverrides({});
          setSelectedDayIdx(0);
          if (isOuterEdge) {
            setStripCenterDateStr(ymd);
          }
        }}
        onDragCenterTo={(newCenterYmd) => setStripCenterDateStr(newCenterYmd)}
      />

      {/* Main Dashboard Grid */}
      <div className="main-grid">
        {/* Left: Interactive Coastal Map (collapsible & ordered below primary cards on mobile) */}
        <div className="map-section-mobile">
          <button
            type="button"
            className="btn mobile-map-toggle"
            onClick={() => setMapExpandedMobile((v) => !v)}
            aria-expanded={mapExpandedMobile}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              <MapIcon size={16} color="#2dd4bf" />
              Interactive Coastal Map
            </span>
            {mapExpandedMobile ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {(!isMobile || mapExpandedMobile) && (
            <CoastalMap
              direction={direction}
              itinerary={itinerary}
              dayPlans={dayPlans}
              activeFromId={activeDay.fromId}
              activeToId={activeDay.toId}
              currentHeightFt={currentTideSample.heightFt}
              currentSlopeFtPerHr={currentTideSample.slopeFtPerHr}
              selectedMinutes={selectedMinutes}
              selectedDateStr={activeDateStr}
            />
          )}
        </div>

        {/* Right: Unified Trip Tide Overview (with Day Detail Tabs) + Schedule + Permit & Checklist */}
        <div className="right-col">
          <TripTideOverview
            startDateStr={startDateStr}
            direction={direction}
            itinerary={itinerary}
            dayPlans={dayPlans}
            tidesByDate={tideResult?.byDate ?? {}}
            selectedDayIdx={activeDayIdx}
            onSelectDay={(idx) => handleSelectDay(idx)}
            onSlideDayEnd={handleSlideDayEnd}
            onChangeDayStart={handleChangeDayStart}
            onResetDayStart={handleResetDayStart}
            onResetAllDayStarts={handleResetAllDayStarts}
            selectedMinutes={selectedMinutes}
            onSelectMinutes={setSelectedMinutes}
            source={tideResult?.source ?? 'noaa'}
          />

          <ItinerarySchedule
            startDateStr={startDateStr}
            direction={direction}
            itinerary={itinerary}
            dayPlans={dayPlans}
            selectedDayIdx={activeDayIdx}
            onSelectDay={handleSelectDay}
            onSlideDayEnd={handleSlideDayEnd}
            onChangeDayStart={handleChangeDayStart}
            onSplitDayAtCamp={handleSplitDayAtCamp}
            isCustomized={customItinerary !== null}
            onResetItinerary={() => {
              setCustomItinerary(null);
              setDayStartOverrides({});
            }}
            tidesByDate={tideResult?.byDate ?? {}}
            groupSize={groupSize}
            shareUrl={currentShareUrl}
          />

          <div className="two-col-sub">
            <PermitPlannerCard
              startDateStr={startDateStr}
              tripDays={itinerary.length}
              direction={direction}
              groupSize={groupSize}
              onChangeGroupSize={setGroupSize}
              shareUrl={currentShareUrl}
            />
            <TrailChecklistCard
              checked={checklistChecked}
              onToggle={handleToggleChecklistItem}
            />
          </div>

          <AlmanacCard startDateStr={startDateStr} />
        </div>
      </div>

      {/* Footer Attribution, License & Source Repository */}
      <footer className="site-footer">
        <div className="site-footer-row">
          <span>
            <strong>Lost Coast Trail · Tide &amp; Permit Planner</strong> — Data &amp; trail
            references from{' '}
            <a
              href="https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=9418024"
              target="_blank"
              rel="noreferrer"
            >
              NOAA CO-OPS (#9418024)
            </a>
            ,{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            ,{' '}
            <a href="https://www.recreation.gov/permits/445864" target="_blank" rel="noreferrer">
              BLM King Range NCA
            </a>
            , and{' '}
            <a
              href="https://bigdirtyhikes.com/guides/lost-coast-trail-permit"
              target="_blank"
              rel="noreferrer"
            >
              BigDirtyHikes
            </a>
            . Not an official BLM or NOAA product; always verify conditions before hiking.
          </span>
        </div>
        <div className="site-footer-links">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Scale size={13} color="#6c8296" />
            Licensed under{' '}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY 4.0
            </a>{' '}
            (© 2026 Contributors)
          </span>
          <span style={{ color: 'var(--border-bright)' }}>·</span>
          <a
            href="https://github.com/mkmccarty/LostCoastTrail"
            target="_blank"
            rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 500 }}
          >
            <Github size={13} />
            github.com/mkmccarty/LostCoastTrail
          </a>
          <span style={{ color: 'var(--border-bright)' }}>·</span>
          <a
            href={
              APP_GIT_HASH && APP_GIT_HASH !== 'dev'
                ? `https://github.com/mkmccarty/LostCoastTrail/commit/${APP_GIT_HASH}`
                : 'https://github.com/mkmccarty/LostCoastTrail'
            }
            target="_blank"
            rel="noreferrer"
            className="mono"
            title="Build version (ISO Year.Week - commits - commit hash)"
            style={{
              fontSize: '0.73rem',
              color: 'var(--text-secondary)',
              background: 'var(--bg-panel)',
              border: '1px solid var(--border)',
              borderRadius: 5,
              padding: '1px 7px',
            }}
          >
            {APP_VERSION}
          </a>
        </div>
      </footer>

      {/* Hidden on screen; renders full multi-page vector PDF packet on Export PDF / Cmd+P */}
      <PrintTripSheet
        startDateStr={startDateStr}
        direction={direction}
        itinerary={itinerary}
        dayPlans={dayPlans}
        tidesByDate={tideResult?.byDate ?? {}}
        groupSize={groupSize}
        checklistChecked={checklistChecked}
        shareUrl={currentShareUrl}
        source={tideResult?.source ?? 'noaa'}
      />
    </div>
  );
}

export default App;
