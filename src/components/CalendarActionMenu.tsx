import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarEventSpec,
  buildGoogleCalendarUrl,
  downloadIcsEvent,
} from '../utils/calendarUtils';
import {
  Bell,
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
} from 'lucide-react';

interface CalendarActionMenuProps {
  buttonLabel: string;
  buttonTitle?: string;
  menuHeading: string;
  menuSubheading: string;
  icon?: 'bell' | 'calendar';
  variant?: 'default' | 'accent';
  align?: 'left' | 'right';
  buttonStyle?: React.CSSProperties;
  getEventSpec: () => CalendarEventSpec;
  copyText?: () => string;
  copyLabel?: string;
  copySublabel?: string;
}

export const CalendarActionMenu: React.FC<CalendarActionMenuProps> = ({
  buttonLabel,
  buttonTitle,
  menuHeading,
  menuSubheading,
  icon = 'calendar',
  variant = 'default',
  align = 'right',
  buttonStyle,
  getEventSpec,
  copyText,
  copyLabel = 'Copy Schedule Text',
  copySublabel = 'Copy plain-text schedule for notes or messages',
}) => {
  const [open, setOpen] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleDownloadIcs = () => {
    const spec = getEventSpec();
    downloadIcsEvent(spec);
    setDownloaded(true);
    window.setTimeout(() => {
      setDownloaded(false);
      setOpen(false);
    }, 900);
  };

  const handleOpenGoogleCalendar = () => {
    const spec = getEventSpec();
    const url = buildGoogleCalendarUrl(spec);
    window.open(url, '_blank', 'noopener,noreferrer');
    setOpen(false);
  };

  const handleCopySchedule = async () => {
    if (!copyText) return;
    const text = copyText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 1800);
  };

  const TriggerIcon = icon === 'bell' ? Bell : CalendarPlus;

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', display: 'inline-flex' }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={`btn ${variant === 'accent' || open ? 'btn-active' : ''}`}
        style={buttonStyle}
        title={buttonTitle}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <TriggerIcon size={14} />
        <span>{buttonLabel}</span>
        <ChevronDown
          size={13}
          style={{
            opacity: 0.75,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s ease',
          }}
        />
      </button>

      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(align === 'right' ? { right: 0 } : { left: 0 }),
            zIndex: 80,
            width: 300,
            maxWidth: 'calc(100vw - 32px)',
            background: 'var(--bg-panel)',
            border: '1px solid var(--border-bright)',
            borderRadius: 11,
            boxShadow: '0 16px 38px rgba(0, 0, 0, 0.55)',
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div
            style={{
              padding: '6px 8px 8px',
              borderBottom: '1px solid var(--border)',
              marginBottom: 2,
            }}
          >
            <div
              style={{
                fontSize: '0.77rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
              }}
            >
              {menuHeading}
            </div>
            <div
              className="mono"
              style={{
                fontSize: '0.71rem',
                color: 'var(--accent-ocean)',
                marginTop: 2,
                lineHeight: 1.35,
              }}
            >
              {menuSubheading}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            className="calendar-menu-item"
            onClick={handleDownloadIcs}
          >
            <span className="calendar-menu-icon">
              {downloaded ? <Check size={15} color="#10b981" /> : <Download size={15} />}
            </span>
            <span className="calendar-menu-text">
              <span className="calendar-menu-title">
                {downloaded ? 'Calendar File Downloaded!' : 'Download .ics File'}
              </span>
              <span className="calendar-menu-sub">
                Apple Calendar, Outlook, iOS (with reminder alert)
              </span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="calendar-menu-item"
            onClick={handleOpenGoogleCalendar}
          >
            <span className="calendar-menu-icon">
              <ExternalLink size={15} />
            </span>
            <span className="calendar-menu-text">
              <span className="calendar-menu-title">Add to Google Calendar</span>
              <span className="calendar-menu-sub">Opens pre-filled calendar event in new tab</span>
            </span>
          </button>

          {copyText && (
            <button
              type="button"
              role="menuitem"
              className="calendar-menu-item"
              onClick={handleCopySchedule}
            >
              <span className="calendar-menu-icon">
                {copied ? <Check size={15} color="#10b981" /> : <Copy size={15} />}
              </span>
              <span className="calendar-menu-text">
                <span className="calendar-menu-title">
                  {copied ? 'Schedule Copied to Clipboard!' : copyLabel}
                </span>
                <span className="calendar-menu-sub">{copySublabel}</span>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
