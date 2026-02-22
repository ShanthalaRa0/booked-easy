import { useMemo, useState } from 'react';
import BookingModal from './components/BookingModal';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getCalendarDays(baseDate) {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const startDate = new Date(year, month, 1 - startOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(startDate);
    day.setDate(startDate.getDate() + index);
    return day;
  });
}

function formatKey(date) {
  return date.toISOString().slice(0, 10);
}

export default function App() {
  const [monthCursor, setMonthCursor] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(null);
  const [bookings, setBookings] = useState({});

  const monthLabel = monthCursor.toLocaleString(undefined, {
    month: 'long',
    year: 'numeric'
  });

  const days = useMemo(() => getCalendarDays(monthCursor), [monthCursor]);

  const moveMonth = (offset) => {
    setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  };

  const saveBooking = (booking) => {
    const key = formatKey(selectedDate);
    setBookings((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), booking].sort((a, b) => a.startTime.localeCompare(b.startTime))
    }));
    setSelectedDate(null);
  };

  return (
    <main className="calendar-shell">
      <header className="top-bar">
        <div>
          <h1>Booked Easy</h1>
          <p>Google Calendar-inspired booking planner</p>
        </div>
        <div className="controls">
          <button onClick={() => moveMonth(-1)} aria-label="Previous month">
            ←
          </button>
          <strong>{monthLabel}</strong>
          <button onClick={() => moveMonth(1)} aria-label="Next month">
            →
          </button>
        </div>
      </header>

      <section className="calendar-grid">
        {weekdays.map((day) => (
          <div key={day} className="weekday">
            {day}
          </div>
        ))}

        {days.map((day) => {
          const isCurrentMonth = day.getMonth() === monthCursor.getMonth();
          const key = formatKey(day);
          const dailyBookings = bookings[key] ?? [];

          return (
            <button
              key={key}
              className={`day-cell ${isCurrentMonth ? '' : 'faded'}`}
              onClick={() => setSelectedDate(day)}
            >
              <div className="day-header">
                <span>{day.getDate()}</span>
                <span className="plus">＋</span>
              </div>

              <ul>
                {dailyBookings.slice(0, 3).map((booking) => (
                  <li key={booking.id}>
                    {booking.startTime} · {booking.title}
                  </li>
                ))}
                {dailyBookings.length > 3 && <li>+{dailyBookings.length - 3} more</li>}
              </ul>
            </button>
          );
        })}
      </section>

      {selectedDate && (
        <BookingModal
          dateLabel={selectedDate.toDateString()}
          onClose={() => setSelectedDate(null)}
          onSave={saveBooking}
        />
      )}
    </main>
  );
}
