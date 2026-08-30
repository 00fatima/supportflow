require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

const authRoutes = require('./routes/auth');
const ticketRoutes = require('./routes/tickets');

if (!process.env.JWT_SECRET) {
  console.error('Missing JWT_SECRET in .env — copy .env.example to .env and set one.');
  process.exit(1);
}

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' },
});

// Socket auth: client connects with { auth: { token } }
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Missing token'));
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = payload;
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  if (socket.user.role === 'agent') {
    socket.join('agents');
  }

  socket.on('ticket:join', (ticketId) => {
    socket.join(`ticket:${ticketId}`);
  });

  socket.on('ticket:leave', (ticketId) => {
    socket.leave(`ticket:${ticketId}`);
  });

  socket.on('typing', ({ ticketId, isTyping }) => {
    socket.to(`ticket:${ticketId}`).emit('typing', {
      userId: socket.user.id,
      name: socket.user.name,
      isTyping,
    });
  });
});

app.set('io', io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`SupportFlow API + Socket.IO listening on http://localhost:${PORT}`);
});
