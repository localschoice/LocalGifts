'use client';

/**
 * Invite V2: the fixed ivory invitation card (2/2 Uitnodiging): emoji divider (only a chosen emoji, V9 section 11), personal message, sender, date, time and location
 * (name, Maps address, note) with "Route bekijken". Only filled fields are shown. In the editor each row is a button that opens its
 * field (`onEdit(field)`), and empty rows show an "add" prompt instead.
 */
import { CalendarDays, ChevronRight, Clock, MapPin, Route } from 'lucide-react';
import { formatDate, formatTimeRange, mapsRouteUrl } from '@/lib/invite/model';
import '@/components/reveal/v10/reveal-v10.css';
import './invite.css';

function Row({ icon: Icon, children, onClick, testId }) {
  const inner = (
    <>
      <Icon className="mt-[0.15em] size-[1.15em] shrink-0 text-[#9B1C2C]" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-left">{children}</span>
      {onClick && <ChevronRight className="mt-[0.15em] size-[1.1em] shrink-0 text-[#1f2b4d]/50" aria-hidden="true" />}
    </>
  );
  if (onClick) return <button type="button" onClick={onClick} className="lgi-row w-full" data-testid={testId}>{inner}</button>;
  return <div className="lgi-row" data-testid={testId}>{inner}</div>;
}

export function InviteCardBack({ view, locale, t, onEdit, showRoute = true, className = '', testId = 'invite-back' }) {
  const edit = typeof onEdit === 'function';
  const date = formatDate(view.event_date, locale);
  const time = formatTimeRange(view.start_time, view.end_time, locale);
  const route = showRoute ? mapsRouteUrl(view) : null;
  const hasLocation = !!(view.address || view.place_name);
  return (
    <div className={`lgi-card lgi-back theme-light ${className}`} data-testid={testId}>
      <div className="lgi-back-scroll">
        {/* V9 section 11 (3 Dec 2026): only the chosen emoji, never a default heart; without one the divider is a plain rule */}
        {view.emoji ? (
          <div className="lgi-divider text-[5.5cqw]" data-testid="invite-back-divider">
            <span role="img" aria-label="emoji" data-testid="invite-back-emoji">{view.emoji}</span>
          </div>
        ) : <div className="lgi-divider lgi-divider--plain" aria-hidden="true" data-testid="invite-back-divider" />}
        {edit ? (
          <button type="button" onClick={() => onEdit('message')} className="mt-[3cqw] block w-full rounded-md text-center outline-1 outline-offset-2 outline-dashed outline-transparent hover:outline-[#9B1C2C]/50" data-testid="invite-back-message-edit">
            <p className={`lgi-message whitespace-pre-line ${view.message ? '' : 'text-[#1f2b4d]/45'}`} data-testid="invite-back-message">{view.message || t('inv.field.message_ph', 'Write your message…')}</p>
          </button>
        ) : (
          view.message && <p className="lgi-message mt-[3cqw] whitespace-pre-line text-center" data-testid="invite-back-message">{view.message}</p>
        )}
        {view.sender_name && <p className="lgr-hand mt-[2cqw] text-center text-[clamp(14px,5cqw,19px)] text-[#1f2b4d]/85" data-testid="invite-back-sender">{view.sender_name}</p>}

        <div className="mt-[3.5cqw]">
          {(date || edit) && (
            <Row icon={CalendarDays} onClick={edit ? () => onEdit('date') : undefined} testId="invite-row-date">
              <span className={`font-bold ${date ? '' : 'font-medium text-[#1f2b4d]/50'}`}>{date || t('inv.field.date_add', 'Add a date')}</span>
            </Row>
          )}
          {(time || edit) && (
            <Row icon={Clock} onClick={edit ? () => onEdit('time') : undefined} testId="invite-row-time">
              <span className={time ? '' : 'text-[#1f2b4d]/50'}>{time || t('inv.field.time_add', 'Add a time')}</span>
            </Row>
          )}
          {(hasLocation || edit) && (
            <Row icon={MapPin} onClick={edit ? () => onEdit('location') : undefined} testId="invite-row-location">
              {hasLocation ? (
                <>
                  {view.place_name && <span className="block font-bold" data-testid="invite-place-name">{view.place_name}</span>}
                  {view.address && <span className="block" data-testid="invite-address">{view.address}</span>}
                  {view.location_note && <span className="block text-[0.9em] text-[#1f2b4d]/70" data-testid="invite-location-note">{view.location_note}</span>}
                </>
              ) : <span className="text-[#1f2b4d]/50">{t('inv.field.location_add', 'Add a location')}</span>}
            </Row>
          )}
          {route && !edit && (
            <a href={route} target="_blank" rel="noopener noreferrer" className="ml-[calc(1.15em+3cqw)] mt-[1cqw] inline-flex items-center gap-1 text-[clamp(12px,4.2cqw,15px)] font-bold text-[#9B1C2C] underline underline-offset-2" data-testid="invite-route">
              <Route className="size-[1.1em]" aria-hidden="true" />{t('inv.route', 'View route')}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
