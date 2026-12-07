const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const User = require('../models/User');
const { signToken, requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const registerSchema = z.object({
  name: z
    .string({ required_error: 'Name is required.' })
    .trim()
    .min(2, 'Name must be at least 2 characters.')
    .max(80, 'Name must be 80 characters or fewer.'),
  email: z
    .string({ required_error: 'Email address is required.' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.'),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(6, 'Password must be at least 6 characters.')
    .max(128, 'Password is too long.')
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required.' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.'),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.')
});

const preferencesSchema = z.object({
  currency: z.enum(['AED', 'USD'], {
    errorMap: () => ({ message: 'Currency must be AED or USD.' })
  })
});

router.post('/register', authLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash });
    const token = signToken(user);

    return res.status(201).json({
      token,
      user: user.toSafeObject()
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: user.toSafeObject()
    });
  } catch (err) {
    next(err);
  }
});

router.post('/demo', authLimiter, async (_req, res, next) => {
  try {
    const user = await User.findOne({ email: 'demo@pricetrail.app' });
    if (!user) {
      return res.status(404).json({ error: 'Demo account is not initialized.' });
    }
    const token = signToken(user);
    return res.json({
      token,
      user: user.toSafeObject()
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res) => {
  return res.json({ user: req.user.toSafeObject() });
});

router.patch('/preferences', requireAuth, validate(preferencesSchema), async (req, res, next) => {
  try {
    req.user.currency = req.body.currency;
    await req.user.save();
    return res.json({ user: req.user.toSafeObject() });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
