import { io } from 'socket.io-client';
import { API_URL } from './api';

let socket = null;

export function getSocket() {
  const token = localStorage.getItem('supportflow_token');
  if (!token) return null;

  if (!socket) {
    socket = io(API_URL, { auth: { token }, autoConnect: false });
  }
  // keep auth token fresh (e.g. after login)
  socket.auth = { token };
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
