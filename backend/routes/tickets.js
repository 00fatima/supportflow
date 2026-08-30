const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { triage } = require('../ai/triage');

const router = express.Router();
router.use(requireAuth);

function ticketNumber() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = uuidv4().slice(0, 4).toUpperCase();
  return `TKT-${stamp}-${rand}`;
}

function getIo(req) {
  return req.app.get('io');
}

function serializeTicket(t) {
  return t;
}

// Create a ticket (customer only). Runs AI triage synchronously so the
// suggestion is available immediately, but never blocks on AI failure.
router.post('/', requireRole('customer'), async (req, res) => {
  const { subject, description, category } = req.body || {};
  if (!subject || !description) {
    return res.status(400).json({ error: 'subject and description are required' });
  }

  const ai = await triage(subject, description);

  const number = ticketNumber();
  const info = db
    .prepare(
      `INSERT INTO tickets
        (ticket_number, customer_id, subject, description, category, priority,
         ai_summary, ai_category, ai_priority, ai_reviewed, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'New')`
    )
    .run(
      number,
      req.user.id,
      subject,
      description,
      category || ai.category,
      ai.priority,
      ai.summary,
      ai.category,
      ai.priority
    );

  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(info.lastInsertRowid);

  getIo(req).to('agents').emit('ticket:new', ticket);
  res.status(201).json({ ticket });
});

// List tickets: customers see their own, agents see all (optionally filter ?mine=1)
router.get('/', (req, res) => {
  let rows;
  if (req.user.role === 'customer') {
    rows = db
      .prepare('SELECT * FROM tickets WHERE customer_id = ? ORDER BY created_at DESC')
      .all(req.user.id);
  } else {
    if (req.query.mine === '1') {
      rows = db
        .prepare('SELECT * FROM tickets WHERE assigned_agent_id = ? ORDER BY created_at DESC')
        .all(req.user.id);
    } else {
      rows = db.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all();
    }
  }
  res.json({ tickets: rows });
});

// Basic dashboard stats from actual ticket data
router.get('/stats', (req, res) => {
  const scope =
    req.user.role === 'customer'
      ? { where: 'WHERE customer_id = ?', params: [req.user.id] }
      : { where: '', params: [] };

  const total = db.prepare(`SELECT COUNT(*) c FROM tickets ${scope.where}`).get(...scope.params).c;
  const byStatus = db
    .prepare(`SELECT status, COUNT(*) c FROM tickets ${scope.where} GROUP BY status`)
    .all(...scope.params);
  const byPriority = db
    .prepare(`SELECT priority, COUNT(*) c FROM tickets ${scope.where} GROUP BY priority`)
    .all(...scope.params);
  const byCategory = db
    .prepare(`SELECT category, COUNT(*) c FROM tickets ${scope.where} GROUP BY category`)
    .all(...scope.params);

  res.json({ total, byStatus, byPriority, byCategory });
});

function loadTicketOr404(req, res) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) {
    res.status(404).json({ error: 'Ticket not found' });
    return null;
  }
  const isOwner = req.user.role === 'customer' && ticket.customer_id === req.user.id;
  const isAgent = req.user.role === 'agent';
  if (!isOwner && !isAgent) {
    res.status(403).json({ error: 'Not authorized to view this ticket' });
    return null;
  }
  return ticket;
}

router.get('/:id', (req, res) => {
  const ticket = loadTicketOr404(req, res);
  if (!ticket) return;
  const messages = db
    .prepare('SELECT * FROM messages WHERE ticket_id = ? ORDER BY created_at ASC')
    .all(ticket.id);
  res.json({ ticket, messages });
});

// Agent claims/assigns a ticket to themselves
router.post('/:id/assign', requireRole('agent'), (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  if (ticket.status === 'Resolved') {
    return res.status(409).json({ error: 'Resolved tickets cannot be reassigned. Reopen it first.' });
  }

  db.prepare(
    `UPDATE tickets SET assigned_agent_id = ?, status = 'Assigned', updated_at = datetime('now') WHERE id = ?`
  ).run(req.user.id, ticket.id);

  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticket.id);
  getIo(req).to(`ticket:${ticket.id}`).emit('ticket:updated', updated);
  getIo(req).to('agents').emit('ticket:updated', updated);
  res.json({ ticket: updated });
});

// Agent reviews/edits AI suggestion + updates status/priority/category.
router.patch('/:id', requireRole('agent'), (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  if (ticket.assigned_agent_id && ticket.assigned_agent_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the assigned agent can update this ticket' });
  }
  if (ticket.status === 'Resolved') {
    return res.status(409).json({ error: 'Resolved ticket. Reopen before changing it.' });
  }

  const { category, priority, status } = req.body || {};
  if (priority && !['Low', 'Medium', 'High'].includes(priority)) {
    return res.status(400).json({ error: 'priority must be Low, Medium, or High' });
  }
  if (status && !['New', 'Assigned', 'In Progress', 'Resolved'].includes(status)) {
    return res.status(400).json({ error: 'invalid status' });
  }
  if (status === 'Resolved') {
    return res.status(400).json({ error: 'Use /resolve endpoint with a resolution note to resolve a ticket' });
  }

  db.prepare(
    `UPDATE tickets SET
       category = COALESCE(?, category),
       priority = COALESCE(?, priority),
       status = COALESCE(?, status),
       ai_reviewed = 1,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(category || null, priority || null, status || null, ticket.id);

  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticket.id);
  getIo(req).to(`ticket:${ticket.id}`).emit('ticket:updated', updated);
  getIo(req).to('agents').emit('ticket:updated', updated);
  res.json({ ticket: updated });
});

// Resolve a ticket - requires a resolution note (business rule)
router.post('/:id/resolve', requireRole('agent'), (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  if (ticket.assigned_agent_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the assigned agent can resolve this ticket' });
  }
  const { resolution_note } = req.body || {};
  if (!resolution_note || !resolution_note.trim()) {
    return res.status(400).json({ error: 'resolution_note is required to resolve a ticket' });
  }

  db.prepare(
    `UPDATE tickets SET status = 'Resolved', resolution_note = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(resolution_note.trim(), ticket.id);

  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticket.id);
  getIo(req).to(`ticket:${ticket.id}`).emit('ticket:updated', updated);
  getIo(req).to('agents').emit('ticket:updated', updated);
  res.json({ ticket: updated });
});

// Reopen a resolved ticket
router.post('/:id/reopen', requireRole('agent'), (req, res) => {
  const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  if (ticket.status !== 'Resolved') {
    return res.status(409).json({ error: 'Only resolved tickets can be reopened' });
  }

  db.prepare(
    `UPDATE tickets SET status = 'In Progress', updated_at = datetime('now') WHERE id = ?`
  ).run(ticket.id);

  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticket.id);
  getIo(req).to(`ticket:${ticket.id}`).emit('ticket:updated', updated);
  getIo(req).to('agents').emit('ticket:updated', updated);
  res.json({ ticket: updated });
});

// Post a message in a ticket conversation (customer owner or assigned agent)
router.post('/:id/messages', (req, res) => {
  const ticket = loadTicketOr404(req, res);
  if (!ticket) return;

  const { body } = req.body || {};
  if (!body || !body.trim()) return res.status(400).json({ error: 'Message body is required' });

  if (req.user.role === 'agent' && ticket.assigned_agent_id && ticket.assigned_agent_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the assigned agent can reply to this ticket' });
  }
  if (ticket.status === 'Resolved') {
    return res.status(409).json({ error: 'Ticket is resolved. Reopen it to continue the conversation.' });
  }

  const info = db
    .prepare('INSERT INTO messages (ticket_id, sender_id, sender_role, body) VALUES (?, ?, ?, ?)')
    .run(ticket.id, req.user.id, req.user.role, body.trim());

  // First agent reply on a New/Assigned ticket nudges it into In Progress
  if (req.user.role === 'agent' && ['New', 'Assigned'].includes(ticket.status)) {
    db.prepare(`UPDATE tickets SET status = 'In Progress', updated_at = datetime('now') WHERE id = ?`).run(ticket.id);
  }

  const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
  const updatedTicket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticket.id);

  getIo(req).to(`ticket:${ticket.id}`).emit('message:new', message);
  getIo(req).to(`ticket:${ticket.id}`).emit('ticket:updated', updatedTicket);
  getIo(req).to('agents').emit('ticket:updated', updatedTicket);

  res.status(201).json({ message, ticket: updatedTicket });
});

module.exports = router;
