import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { UserRepo } from '../models/repo.js';
import { generateToken } from '../middleware/authMiddleware.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const register = async (req, res) => {
  try {
    const allowRegistration = process.env.ALLOW_REGISTRATION === 'true';
    const isAdmin = req.user && req.user.role === 'admin';

    if (!allowRegistration && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Registration is disabled by policy. Only administrators can add accounts.'
      });
    }

    const { name, email, password, homeName, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(name).trim();

    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Invalid email address format.' });
    }

    if (String(password).length < 10) {
      return res.status(400).json({ success: false, message: 'Password must be at least 10 characters.' });
    }

    const existing = await UserRepo.findByEmail(cleanEmail);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Email already registered.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const newUser = await UserRepo.create({
      id: crypto.randomUUID(),
      name: cleanName,
      email: cleanEmail,
      passwordHash,
      homeName: (homeName && String(homeName).trim()) || 'My Smart Home',
      role: (isAdmin && role === 'admin') ? 'admin' : 'user'
    });

    const token = generateToken(newUser);
    return res.status(201).json({
      success: true,
      token,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        homeName: newUser.homeName,
        role: newUser.role
      }
    });
  } catch (err) {
    console.error('[Auth] Registration error:', err.message);
    return res.status(500).json({ success: false, message: 'Registration failed due to an internal error.' });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await UserRepo.findByEmail(cleanEmail);

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    let isMatch = false;
    const isBcrypt = user.passwordHash && (user.passwordHash.startsWith('$2a$') || user.passwordHash.startsWith('$2b$'));

    const rawPass = String(password);
    const trimmedPass = rawPass.trim();

    if (isBcrypt) {
      isMatch = await bcrypt.compare(rawPass, user.passwordHash);
      if (!isMatch && trimmedPass !== rawPass) {
        isMatch = await bcrypt.compare(trimmedPass, user.passwordHash);
      }
    } else {
      // Legacy plain-text password match: compare safely, then upgrade and hash immediately
      const passBuf = Buffer.from(rawPass);
      const trimmedBuf = Buffer.from(trimmedPass);
      const hashBuf = Buffer.from(String(user.passwordHash));
      const matchRaw = passBuf.length === hashBuf.length && crypto.timingSafeEqual(passBuf, hashBuf);
      const matchTrimmed = trimmedBuf.length === hashBuf.length && crypto.timingSafeEqual(trimmedBuf, hashBuf);
      if (matchRaw || matchTrimmed) {
        isMatch = true;
        const salt = await bcrypt.genSalt(10);
        const newHash = await bcrypt.hash(trimmedPass, salt);
        await UserRepo.update(user.id, { passwordHash: newHash });
        user.passwordHash = newHash;
      }
    }

    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const token = generateToken(user);
    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        homeName: user.homeName,
        role: user.role
      }
    });
  } catch (err) {
    console.error('[Auth] Login error:', err.message);
    return res.status(500).json({ success: false, message: 'Login failed due to an internal error.' });
  }
};

export const me = async (req, res) => {
  try {
    return res.json({
      success: true,
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        homeName: req.user.homeName,
        role: req.user.role
      }
    });
  } catch (err) {
    console.error('[Auth] Profile error:', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
};
