import { verifyToken } from '../middleware/authMiddleware.js';
import { UserRepo } from '../models/repo.js';
import { ID_REGEX } from '../utils/validation.js';

let ioInstance = null;

export const initSocket = (io) => {
  ioInstance = io;

  // JWT handshake authentication middleware
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Authentication error: token missing in handshake auth'));
      }

      const decoded = verifyToken(token);
      const user = await UserRepo.findById(decoded.id);
      if (!user) {
        return next(new Error('Authentication error: invalid or revoked user session'));
      }

      socket.user = user;
      next();
    } catch (err) {
      return next(new Error(`Authentication error: ${err.message}`));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket.IO] Authenticated client connected: ${socket.id} (user: ${socket.user?.email || 'authenticated'})`);

    if (socket.user?.id) {
      socket.join(`user:${socket.user.id}`);
    }
    if (socket.user?.role === 'admin') {
      socket.join('admins');
    }

    // Join room scoped strictly to user:<own id> (admins may join any user room)
    socket.on('join:room', (room) => {
      if (typeof room !== 'string') return;
      const match = room.match(/^user:([a-zA-Z0-9_-]{1,64})$/);
      if (!match) {
        console.warn(`[Socket.IO] Rejected invalid room name attempt from ${socket.id}:`, room);
        return;
      }
      const targetUserId = match[1];
      if (socket.user?.id !== targetUserId && socket.user?.role !== 'admin') {
        console.warn(`[Socket.IO] Unauthorized room access attempt by ${socket.user?.id} for room: ${room}`);
        return;
      }
      socket.join(room);
      console.log(`[Socket.IO] ${socket.id} joined room: ${room}`);
    });

    socket.on('disconnect', () => {
      console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const getIO = () => ioInstance;

// Broadcast helper functions
export const broadcastApplianceUpdate = (appliance) => {
  if (!ioInstance) return;
  if (appliance?.userId) {
    ioInstance.to(`user:${appliance.userId}`).to('admins').emit('appliance:update', appliance);
  } else {
    ioInstance.emit('appliance:update', appliance);
  }
};

export const broadcastDeviceStatus = (device) => {
  if (ioInstance) {
    ioInstance.emit('device:status', device);
  }
};

export const broadcastIRLearningEvent = (eventName, data) => {
  if (ioInstance) {
    ioInstance.emit(`ir:${eventName}`, data);
  }
};

export const broadcastNotification = (notification) => {
  if (ioInstance) {
    ioInstance.emit('notification:new', {
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      ...notification
    });
  }
};

export const broadcastSensorReading = (reading) => {
  if (ioInstance) {
    ioInstance.emit('sensor:reading', reading);
  }
};
