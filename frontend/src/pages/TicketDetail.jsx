import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api';
import { getSocket } from '../socket';
import { useAuth } from '../context/AuthContext';

export default function TicketDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [ticket, setTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editPriority, setEditPriority] = useState('');
  const [typingUser, setTypingUser] = useState(null);
  const typingTimeout = useRef(null);
  const bottomRef = useRef(null);

  async function load() {
    const { data } = await api.get(`/tickets/${id}`);
    setTicket(data.ticket);
    setMessages(data.messages);
    setEditCategory(data.ticket.category || '');
    setEditPriority(data.ticket.priority || '');
    setLoading(false);
  }

  useEffect(() => {
    load();
    const socket = getSocket();
    if (!socket) return;

    socket.emit('ticket:join', id);

    const onMessage = (msg) => {
      if (String(msg.ticket_id) === String(id)) setMessages((prev) => [...prev, msg]);
    };
    const onUpdate = (updated) => {
      if (String(updated.id) === String(id)) {
        setTicket(updated);
        setEditCategory(updated.category || '');
        setEditPriority(updated.priority || '');
      }
    };
    const onTyping = ({ name, isTyping, userId }) => {
      if (userId === user.id) return;
      setTypingUser(isTyping ? name : null);
    };

    socket.on('message:new', onMessage);
    socket.on('ticket:updated', onUpdate);
    socket.on('typing', onTyping);

    return () => {
      socket.emit('ticket:leave', id);
      socket.off('message:new', onMessage);
      socket.off('ticket:updated', onUpdate);
      socket.off('typing', onTyping);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function notifyTyping(isTyping) {
    const socket = getSocket();
    if (!socket) return;
    socket.emit('typing', { ticketId: id, isTyping });
  }

  function onReplyChange(e) {
    setReply(e.target.value);
    notifyTyping(true);
    clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => notifyTyping(false), 1200);
  }

  async function sendMessage(e) {
    e.preventDefault();
    if (!reply.trim()) return;
    setError('');
    try {
      await api.post(`/tickets/${id}/messages`, { body: reply.trim() });
      setReply('');
      notifyTyping(false);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not send message');
    }
  }

  async function assignToMe() {
    setError('');
    try {
      const { data } = await api.post(`/tickets/${id}/assign`);
      setTicket(data.ticket);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not assign ticket');
    }
  }

  async function saveReview() {
    setError('');
    setNotice('');
    try {
      const { data } = await api.patch(`/tickets/${id}`, {
        category: editCategory,
        priority: editPriority,
      });
      setTicket(data.ticket);
      setNotice('AI suggestion reviewed and saved.');
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not save changes');
    }
  }

  async function setStatus(status) {
    setError('');
    try {
      const { data } = await api.patch(`/tickets/${id}`, { status });
      setTicket(data.ticket);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not update status');
    }
  }

  async function resolveTicket(e) {
    e.preventDefault();
    if (!resolutionNote.trim()) return;
    setError('');
    try {
      const { data } = await api.post(`/tickets/${id}/resolve`, { resolution_note: resolutionNote.trim() });
      setTicket(data.ticket);
      setResolutionNote('');
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not resolve ticket');
    }
  }

  async function reopenTicket() {
    setError('');
    try {
      const { data } = await api.post(`/tickets/${id}/reopen`);
      setTicket(data.ticket);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not reopen ticket');
    }
  }

  if (loading) return <div className="loading">Loading ticket...</div>;
  if (!ticket) return <div className="container">Ticket not found.</div>;

  const isAgent = user.role === 'agent';
  const canReply = ticket.status !== 'Resolved';

  return (
    <div className="container">
      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="success-banner">{notice}</div>}

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ marginBottom: 4 }}>{ticket.subject}</h2>
            <div style={{ color: '#64748b', fontSize: '0.85rem' }}>{ticket.ticket_number}</div>
          </div>
          <div>
            <span className={`badge priority-${ticket.priority}`}>{ticket.priority}</span>{' '}
            <span className={`badge status-${ticket.status.replace(' ', '')}`}>{ticket.status}</span>
          </div>
        </div>
        <p style={{ marginTop: 12 }}>{ticket.description}</p>

        <div className="ai-box">
          <strong>AI Triage Suggestion</strong>
          <p style={{ margin: '6px 0' }}>{ticket.ai_summary}</p>
          <div style={{ fontSize: '0.85rem', color: '#92400e' }}>
            Suggested category: <strong>{ticket.ai_category}</strong> · Suggested priority:{' '}
            <strong>{ticket.ai_priority}</strong>
            {!ticket.ai_reviewed && ' · pending agent review'}
          </div>
        </div>

        {isAgent && (
          <div className="card" style={{ background: '#f8fafc' }}>
            <strong>Agent Review</strong>
            <div className="grid-2" style={{ marginTop: 8 }}>
              <label>
                Category
                <input value={editCategory} onChange={(e) => setEditCategory(e.target.value)} />
              </label>
              <label>
                Priority
                <select value={editPriority} onChange={(e) => setEditPriority(e.target.value)}>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </label>
            </div>
            <button className="btn" onClick={saveReview} disabled={ticket.status === 'Resolved'}>
              Save Review
            </button>

            <div style={{ marginTop: 14 }}>
              {!ticket.assigned_agent_id && (
                <button className="btn secondary" onClick={assignToMe}>
                  Assign to me
                </button>
              )}
              {ticket.assigned_agent_id === user.id && ticket.status !== 'Resolved' && (
                <>
                  {' '}
                  <button className="btn secondary" onClick={() => setStatus('In Progress')}>
                    Mark In Progress
                  </button>
                </>
              )}
              {ticket.status === 'Resolved' && (
                <button className="btn secondary" onClick={reopenTicket}>
                  Reopen Ticket
                </button>
              )}
            </div>
          </div>
        )}

        {ticket.status === 'Resolved' && ticket.resolution_note && (
          <div className="success-banner" style={{ marginTop: 12 }}>
            <strong>Resolution:</strong> {ticket.resolution_note}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Conversation</h3>
        <div>
          {messages.length === 0 && <p style={{ color: '#64748b' }}>No messages yet.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`msg ${m.sender_role}`}>
              <div className="meta">
                {m.sender_role === 'agent' ? 'Agent' : 'Customer'} · {new Date(m.created_at).toLocaleString()}
              </div>
              {m.body}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <div className="typing-indicator">{typingUser ? `${typingUser} is typing...` : ''}</div>

        {canReply ? (
          <form onSubmit={sendMessage} style={{ marginTop: 10 }}>
            <textarea rows={3} value={reply} onChange={onReplyChange} placeholder="Type a reply..." />
            <button className="btn" type="submit" style={{ marginTop: 8 }}>
              Send
            </button>
          </form>
        ) : (
          <p style={{ color: '#64748b', marginTop: 10 }}>
            This ticket is resolved. {isAgent ? 'Reopen it to continue the conversation.' : ''}
          </p>
        )}

        {isAgent && ticket.assigned_agent_id === user.id && ticket.status !== 'Resolved' && (
          <form onSubmit={resolveTicket} style={{ marginTop: 20, borderTop: '1px solid #eef0f3', paddingTop: 16 }}>
            <label>
              Resolution note (required to resolve)
              <textarea
                rows={2}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Summarize how this was resolved..."
              />
            </label>
            <button className="btn" type="submit" disabled={!resolutionNote.trim()}>
              Resolve Ticket
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
