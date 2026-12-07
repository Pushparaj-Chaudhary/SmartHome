import jwt from 'jsonwebtoken';
import { UserRepo } from '../models/repo.js';

export const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim() === '') {
    throw new Error('FATAL: JWT_SECRET environment variable is missing. Set a strong JWT_SECRET in your .env file to enable authentication.');
  }
  return secret;
};

export const generateToken = (user) => {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || '1d';
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role || 'user' },
    secret,
    { algorithm: 'HS256', expiresIn }
  );
};

export const verifyToken = (token) => {
  const secret = getJwtSecret();
  return jwt.verify(token, secret, { algorithms: ['HS256'] });
};

export const requireAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Authorization token required' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);

    // Verify JWT (HS256) without a database lookup on every request
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role || 'user',
      name: decoded.name || ''
    };

    // Use database or local store only to check revocation, treating a database error as "not revoked" and logging it
    try {
      const isRevoked = await UserRepo.isRevoked(decoded.id);
      if (isRevoked) {
        return res.status(401).json({ success: false, message: 'User account has been revoked' });
      }
    } catch (err) {
      console.warn(`[Auth] Database error checking revocation for user ${decoded.id}, treating as not revoked: ${err.message}`);
    }

    next();
  } catch (err) {
    const isDev = process.env.NODE_ENV !== 'production';
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
      ...(isDev && { error: err.message })
    });
  }
};

export const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden: Admin access required.' });
  }
  next();
};

export const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = verifyToken(token);
      req.user = {
        id: decoded.id,
        email: decoded.email,
        role: decoded.role || 'user',
        name: decoded.name || ''
      };
      try {
        const isRevoked = await UserRepo.isRevoked(decoded.id);
        if (isRevoked) {
          req.user = null;
        }
      } catch (err) {
        console.warn(`[Auth] Optional auth revocation check error (${err.message}), treating as not revoked.`);
      }
    }
  } catch {
    // Ignore error for optional auth
  }
  next();
};
