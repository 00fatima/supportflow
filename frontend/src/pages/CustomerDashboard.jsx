import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { getSocket } from '../socket';
import { useAuth } from '../context/AuthContext';

export default function CustomerDashboard() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const [t, s] = await Promise.all([api.get('/tickets'), api.get('/tickets/stats')]);
    setTickets(t.data.tickets);
    setStats(s.data);
    setLoading(false);
  }

  useEffect(() => {
    load();
    const socket = getSocket();
    if (!socket) return;
    const onUpdate = (updated) => {
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    };
    socket.on('ticket:updated', onUpdate);
    return () => socket.off('ticket:updated', onUpdate);
  }, []);

  if (loading) return <div className="loading">Loading your tickets...</div>;

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Hi {user.name}, here are your tickets</h2>
        <Link className="btn" to="/tickets/new">
          + New Ticket
        </Link>
      </div>

      {stats && (
        <div className="stats-grid">
          <div className="stat-box"><div className="num">{stats.total}</div><div className="label">Total tickets</div></div>
          {stats.byStatus.map((s) => (
            <div className="stat-box" key={s.status}>
              <div className="num">{s.c}</div>
              <div className="label">{s.status}</div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        {tickets.length === 0 && <p>You haven't submitted any tickets yet.</p>}
        {tickets.map((t) => (
          <Link className="ticket-row" key={t.id} to={`/tickets/${t.id}`}>
            <div>
              <strong>{t.subject}</strong>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{t.ticket_number}</div>
            </div>
            <div>
              <span className={`badge priority-${t.priority}`}>{t.priority}</span>{' '}
              <span className={`badge status-${t.status.replace(' ', '')}`}>{t.status}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
