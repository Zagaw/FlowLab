import { Router } from 'express';
import { z } from 'zod';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { parse } from '@flowlab/domain';
import { User } from '../models/index.js';
import { fail } from '../middleware/errors.js';
export const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email });
const credentials = {
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((v) => v.trim().toLowerCase()),
  password: z.string().min(12).max(128),
};
export function authRoutes(cookie, authLimiter) {
  const router = Router();
  router.use(authLimiter);
  router.get('/csrf', (req, res) => {
    req.session.csrfToken ??= randomBytes(32).toString('hex');
    res.ok({ csrfToken: req.session.csrfToken });
  });
  const authenticate = async (req, res, user) => {
    await new Promise((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    req.session.userId = String(user._id);
    req.session.csrfToken = randomBytes(32).toString('hex');
    await new Promise((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
    res.ok({ user: publicUser(user), csrfToken: req.session.csrfToken });
  };
  router.post('/register', async (req, res) => {
    const data = parse(
      z.object({ ...credentials, name: z.string().trim().min(1).max(80) }).strict(),
      req.body,
    );
    const passwordHash = await argon2.hash(data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
    let user;
    try {
      user = await User.create({ name: data.name, email: data.email, passwordHash });
    } catch (err) {
      if (err.code === 11000 && err.keyPattern?.email)
        fail(409, 'ACCOUNT_UNAVAILABLE', 'An account cannot be created with this email.');
      throw err;
    }
    res.status(201);
    await authenticate(req, res, user);
  });
  router.post('/login', async (req, res) => {
    const data = parse(z.object(credentials).strict(), req.body);
    const user = await User.findOne({ email: data.email }).select('+passwordHash');
    if (!user || !(await argon2.verify(user.passwordHash, data.password)))
      fail(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    await authenticate(req, res, user);
  });
  router.get('/me', async (req, res) => {
    if (!req.session.userId) fail(401, 'AUTH_REQUIRED', 'Please sign in.');
    const user = await User.findById(req.session.userId);
    if (!user) fail(401, 'AUTH_REQUIRED', 'Please sign in.');
    res.ok(publicUser(user));
  });
  router.post('/logout', async (req, res) => {
    await new Promise((resolve, reject) => req.session.destroy((e) => (e ? reject(e) : resolve())));
    res.clearCookie('flowlab.sid', cookie);
    res.ok({ loggedOut: true });
  });
  return router;
}
