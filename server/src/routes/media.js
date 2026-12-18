import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Media } from '../models/Media.js';

const router = Router();

const mediaLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 10000 : 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many image requests. Please wait a moment.' },
});

router.get('/:id', mediaLimiter, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const media = await Media.findById(id).lean();
    if (!media || !media.data) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const buffer = Buffer.isBuffer(media.data)
      ? media.data
      : Buffer.from(media.data.buffer || media.data);

    res.set({
      'Content-Type': media.mimeType,
      'Content-Length': String(buffer.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
    });

    return res.send(buffer);
  } catch (error) {
    return next(error);
  }
});

export default router;
