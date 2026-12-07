import { io } from 'socket.io-client';

let socket = null;

export const initSocket = () => {
  if (socket) return socket;

  let rawUrl =
    import.meta.env.VITE_BACKEND_URL ||
    import.meta.env.VITE_API_URL ||
    '';

  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    // When the page is loaded over HTTPS, connect to page origin (wss)
    // to prevent mixed-content and cross-protocol WebSocket blocks
    rawUrl = window.location.origin;
  } else if (!rawUrl) {
    if (typeof window !== 'undefined') {
      // In Vite dev server mode (port 3000 or 5173), direct socket to backend on port 5000 to avoid proxy drops
      if (window.location.port === '3000' || window.location.port === '5173') {
        rawUrl = `${window.location.protocol}//${window.location.hostname}:5000`;
      } else {
        rawUrl = window.location.origin;
      }
    } else {
      rawUrl = 'http://localhost:5000';
    }
  }

  // Normalize URL to host origin (strip trailing /api or /)
  const socketUrl = rawUrl.replace(/\/api\/?$/, '').replace(/\/$/, '');

  socket = io(socketUrl, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: 20,
    auth: (cb) => {
      const token = localStorage.getItem('smarthome_token');
      cb({ token });
    }
  });

  socket.on('connect', () => {
    console.log('[Socket] Connected to real-time event broker with ID:', socket.id);
  });

  socket.on('disconnect', (reason) => {
    console.log('[Socket] Disconnected from broker:', reason);
  });

  socket.on('connect_error', (error) => {
    console.warn('[Socket] Connection warning:', error.message);
  });

  return socket;
};

export const getSocket = () => {
  if (!socket) return initSocket();
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
