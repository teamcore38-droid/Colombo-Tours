import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { Vehicle } from '../models/Vehicle.js';
import { ensureBootstrapped } from '../utils/seed.js';

const CANONICAL_ORIGIN = 'https://www.colombotours.lk';

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toAbsoluteUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || /\s/.test(trimmed)) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${CANONICAL_ORIGIN}${trimmed}`;
  }
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function formatLastMod(dateValue) {
  const date = dateValue ? new Date(dateValue) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
}

export function createSeoRouter({ skipDbMiddleware = false } = {}) {
  const router = Router();

  const sitemapLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: env.isTest ? 10000 : 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: 'Too many sitemap requests.',
  });

  router.get('/sitemap.xml', sitemapLimiter, async (_req, res, next) => {
    try {
      if (!skipDbMiddleware) {
        await connectDB();
        await ensureBootstrapped();
      }

      const vehicles = await Vehicle.find({ isPublished: true })
        .select('slug name photos updatedAt createdAt')
        .sort({ sortOrder: 1, updatedAt: -1 })
        .limit(500)
        .lean();

      const latestTimestamp = vehicles.reduce((latest, v) => {
        const ts = new Date(v.updatedAt || v.createdAt || 0).getTime();
        return Number.isFinite(ts) && ts > latest ? ts : latest;
      }, 0);

      const homeLastMod = formatLastMod(
        latestTimestamp > 0 ? latestTimestamp : Date.now()
      );

      const urlEntries = [
        `  <url>
    <loc>${CANONICAL_ORIGIN}/</loc>
    <lastmod>${homeLastMod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>`,
      ];

      for (const vehicle of vehicles) {
        const slug = String(vehicle.slug || '').trim();
        if (!slug) continue;

        const loc = `${CANONICAL_ORIGIN}/vehicle/${encodeURIComponent(slug)}`;
        const lastMod = formatLastMod(vehicle.updatedAt || vehicle.createdAt);
        const primaryPhoto =
          (vehicle.photos || []).find((p) => p?.isPrimary) ||
          (vehicle.photos || [])[0];
        const photoUrl = primaryPhoto?.url
          ? toAbsoluteUrl(primaryPhoto.url)
          : '';
        const imageTitle = escapeXml(
          primaryPhoto?.alt || `${vehicle.name} — Colombo Tours Sri Lanka`
        );

        const imageBlock = photoUrl
          ? `
    <image:image>
      <image:loc>${escapeXml(photoUrl)}</image:loc>
      <image:title>${imageTitle}</image:title>
    </image:image>`
          : '';

        urlEntries.push(`  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>${imageBlock}
  </url>`);
      }

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlEntries.join('\n')}
</urlset>`;

      res.set('Content-Type', 'application/xml; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
      res.set(
        'CDN-Cache-Control',
        'public, s-maxage=3600, stale-while-revalidate=86400'
      );
      return res.status(200).send(xml);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
