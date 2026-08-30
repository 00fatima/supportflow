import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';

export default function NewTicket() {
  const navigate = useNavigate();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/tickets', { subject, description });
      navigate(`/tickets/${data.ticket.id}`);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not create ticket');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container" style={{ maxWidth: 640 }}>
      <div className="card">
        <h2>New Support Ticket</h2>
        {error && <div className="error-banner">{error}</div>}
        <form onSubmit={onSubmit}>
          <label>
            Subject
            <input value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={140} />
          </label>
          <label>
            Description
            <textarea
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              placeholder="Describe your issue in detail..."
            />
          </label>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Submitting (AI is analyzing)...' : 'Submit Ticket'}
          </button>
        </form>
      </div>
    </div>
  );
}
