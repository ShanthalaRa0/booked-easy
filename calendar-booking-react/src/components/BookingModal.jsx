import { useEffect, useState } from 'react';

const defaultForm = {
  title: '',
  startTime: '09:00',
  endTime: '10:00',
  guest: '',
  notes: ''
};

export default function BookingModal({ dateLabel, onClose, onSave }) {
  const [form, setForm] = useState(defaultForm);

  useEffect(() => {
    const onEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [onClose]);

  const update = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const submit = (event) => {
    event.preventDefault();
    if (!form.title.trim()) return;

    onSave({
      ...form,
      id: crypto.randomUUID()
    });

    setForm(defaultForm);
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="presentation">
      <section className="modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <h2>New booking</h2>
          <p>{dateLabel}</p>
        </header>

        <form onSubmit={submit}>
          <label>
            Title
            <input name="title" value={form.title} onChange={update} placeholder="Design review" required />
          </label>
          <div className="time-row">
            <label>
              Start
              <input type="time" name="startTime" value={form.startTime} onChange={update} required />
            </label>
            <label>
              End
              <input type="time" name="endTime" value={form.endTime} onChange={update} required />
            </label>
          </div>
          <label>
            Guest email
            <input name="guest" value={form.guest} onChange={update} placeholder="guest@company.com" />
          </label>
          <label>
            Notes
            <textarea name="notes" value={form.notes} onChange={update} rows="3" placeholder="Agenda and context" />
          </label>

          <div className="button-row">
            <button type="button" className="ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit">Save booking</button>
          </div>
        </form>
      </section>
    </div>
  );
}
