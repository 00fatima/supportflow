import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { getSocket } from '../socket';
import { useAuth } from '../context/AuthContext';

export default function AgentDashboard() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState('all');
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
    const onNew = (ticket) => setTickets((prev) => [ticket, ...prev]);
    const onUpdate = (updated) =>
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    socket.on('ticket:new', onNew);
    socket.on('ticket:updated', onUpdate);
    return () => {
      socket.off('ticket:new', onNew);
      socket.off('ticket:updated', onUpdate);
    };
  }, []);

  const visible = tickets.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'mine') return t.assigned_agent_id === user.id;
    if (filter === 'unassigned') return !t.assigned_agent_id;
    return t.status === filter;
  });

  if (loading) return <div className="loading">Loading tickets...</div>;

  return (
    <div className="container">
      <h2>Agent Dashboard</h2>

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
        <div style={{ marginBottom: 12 }}>
          {['all', 'unassigned', 'mine', 'New', 'Assigned', 'In Progress', 'Resolved'].map((f) => (
            <button
              key={f}
              className="btn secondary"
              style={{ marginRight: 6, marginBottom: 6, opacity: filter === f ? 1 : 0.6 }}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        {visible.length === 0 && <p>No tickets in this view.</p>}
        {visible.map((t) => (
          <Link className="ticket-row" key={t.id} to={`/tickets/${t.id}`}>
            <div>
              <strong>{t.subject}</strong>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                {t.ticket_number} · {t.category}
                {t.assigned_agent_id ? '' : ' · unassigned'}
              </div>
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
