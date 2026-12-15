// Echo reminders as a calendar file the person adds to their own calendar.
// No push server exists, so nothing outside the phone learns when an echo is
// due. Calendars often sync to a cloud, so the events are deliberately blank:
// they never carry the name of the experience.

const SUMMARY = 'Orbit: an echo is waiting';

function stamp(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildCalendar(echoes, { now = Date.now() } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orbit//Echoes//EN', 'CALSCALE:GREGORIAN'];
  for (const e of echoes) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:orbit-${e.key}-${e.dueAt}@orbit.invalid`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(e.dueAt)}`,
      `DTEND:${stamp(e.dueAt + 15 * 60e3)}`,
      `SUMMARY:${SUMMARY}`,
      'DESCRIPTION:Open Orbit and check in.',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${SUMMARY}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
