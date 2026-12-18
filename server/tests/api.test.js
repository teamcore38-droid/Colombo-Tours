import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { validateCriticalEnv } from '../src/config/env.js';
import { AdminUser } from '../src/models/AdminUser.js';
import { Media } from '../src/models/Media.js';
import { resetAdminPassword } from '../src/utils/resetAdminPasswordCli.js';
import { ensureBaseSetup } from '../src/utils/seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

// Minimal valid 1x1 PNG binary (passes magic-byte inspection)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDB(mongoServer.getUri());
  await ensureBaseSetup({ forceSeedFleet: true });
  app = createApp({ skipDbMiddleware: true });
}, 60000);

afterAll(async () => {
  await disconnectDB();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('Colombo Tours API', () => {
  it('returns DB-aware health status with no-store header and 503 when DB ping fails', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['strict-transport-security']).toBe('max-age=63072000');
    expect(res.headers['strict-transport-security']).not.toContain(
      'includeSubDomains'
    );
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(typeof res.body.dbLatencyMs).toBe('number');

    const adminSpy = vi
      .spyOn(mongoose.connection.db, 'admin')
      .mockReturnValue({
        command: vi.fn().mockRejectedValue(new Error('Simulated DB outage')),
      });
    try {
      const degraded = await request(app).get('/api/health');
      expect(degraded.status).toBe(503);
      expect(degraded.headers['cache-control']).toBe('no-store');
      expect(degraded.body.status).toBe('degraded');
      expect(degraded.body.database).toBe('disconnected');
      expect(JSON.stringify(degraded.body)).not.toContain('Simulated DB outage');
    } finally {
      adminSpy.mockRestore();
    }
  });

  it('bootstraps with seeded Sri Lankan fleet and guards ?fresh=1 edge bypass for admin only', async () => {
    const res = await request(app).get('/api/bootstrap');
    expect(res.status).toBe(200);
    expect(res.headers['cdn-cache-control']).toContain('s-maxage=60');
    expect(res.headers['cdn-cache-control']).toContain(
      'stale-while-revalidate=86400'
    );
    expect(res.headers['cache-control']).toContain('max-age=15');
    expect(res.body.settings.whatsappConfigured).toBe(false);
    expect(res.body.settings.whatsappNumber).toBe('');
    expect(res.body.settings.telegramConfigured).toBe(false);
    expect(res.body.settings.telegramHandle).toBe('');
    expect(res.body.settings.wechatConfigured).toBe(false);
    expect(res.body.settings.wechatId).toBe('');
    expect(res.body.categories.length).toBeGreaterThanOrEqual(4);
    expect(res.body.services.length).toBeGreaterThanOrEqual(4);
    expect(res.body.vehicles.length).toBeGreaterThanOrEqual(5);

    const catSlugs = res.body.categories.map((c) => c.slug);
    expect(catSlugs).toEqual(
      expect.arrayContaining(['luxury', 'suv', 'wedding', 'chauffeur'])
    );

    // Public unauthenticated caller CANNOT bypass Vercel Edge CDN via ?fresh=1
    const publicFreshRes = await request(app).get('/api/bootstrap?fresh=1');
    expect(publicFreshRes.status).toBe(200);
    expect(publicFreshRes.headers['cdn-cache-control']).toContain('s-maxage=60');
    expect(publicFreshRes.headers['cache-control']).not.toBe('no-store');
  });

  it('filters and searches public vehicles and handles empty results cleanly', async () => {
    const searchRes = await request(app).get('/api/vehicles?search=Defender');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.vehicles.length).toBe(1);
    expect(searchRes.body.vehicles[0].name).toContain('Defender');

    const catRes = await request(app).get('/api/vehicles?category=wedding');
    expect(catRes.status).toBe(200);
    expect(catRes.body.vehicles.length).toBeGreaterThanOrEqual(1);

    const emptyRes = await request(app).get(
      '/api/vehicles?search=NonExistentSpaceship999'
    );
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.vehicles).toEqual([]);
  });

  it('blocks unauthenticated access to protected admin routes', async () => {
    const r1 = await request(app).get('/api/admin/vehicles');
    const r2 = await request(app)
      .put('/api/admin/settings')
      .send({ whatsappNumber: '+94771234567' });
    const r3 = await request(app).post('/api/admin/vehicles').send({ name: 'Test' });
    const r4 = await request(app)
      .post('/api/admin/settings/verify-telegram')
      .send({ handle: '@ColomboTours' });
    const r5 = await request(app).get('/api/admin/bootstrap');
    const r6 = await request(app).get('/api/admin/backup');
    const r7 = await request(app).post('/api/admin/restore').send({});

    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(401);
    expect(r4.status).toBe(401);
    expect(r5.status).toBe(401);
    expect(r6.status).toBe(401);
    expect(r7.status).toBe(401);
    expect(r5.headers['x-robots-tag']).toContain('noindex');
    expect(r5.headers['cache-control']).toContain('no-store');
  });

  it('returns single-request /api/admin/bootstrap with no-store & noindex headers and rejects untrusted *.vercel.app CORS origins', async () => {
    const evilCors = await request(app)
      .get('/api/bootstrap')
      .set('Origin', 'https://malicious-site.vercel.app');
    expect(evilCors.status).toBe(200);
    expect(evilCors.headers['access-control-allow-origin']).toBeUndefined();

    const allowedCors = await request(app)
      .get('/api/bootstrap')
      .set('Origin', 'http://localhost:5173');
    expect(allowedCors.status).toBe(200);
    expect(allowedCors.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173'
    );

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'ChangeMe123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['x-robots-tag']).toContain('noindex');
    expect(loginRes.headers['cache-control']).toContain('no-store');

    const bootRes = await agent.get('/api/admin/bootstrap');
    expect(bootRes.status).toBe(200);
    expect(bootRes.headers['x-robots-tag']).toContain('noindex');
    expect(bootRes.headers['cache-control']).toContain('no-store');
    expect(bootRes.body.admin.email).toBe('admin@colombotours.lk');
    expect(Array.isArray(bootRes.body.vehicles)).toBe(true);
    expect(Array.isArray(bootRes.body.categories)).toBe(true);
    expect(Array.isArray(bootRes.body.services)).toBe(true);
    expect(bootRes.body.settings).toBeTruthy();
    expect(
      bootRes.body.categories.some((c) => Number(c.vehicleCount) > 0)
    ).toBe(true);
  });

  it('serves fast 302 redirects on /v/:slug for browsers and escaped JPEG OG cards for WhatsApp/Telegram crawlers', async () => {
    const listRes = await request(app).get('/api/vehicles');
    expect(listRes.status).toBe(200);
    const sampleSlug = listRes.body.vehicles[0].slug;

    // Normal browser visitor gets an instant 302 redirect to /vehicle/<slug>
    const humanRes = await request(app)
      .get(`/v/${sampleSlug}`)
      .set(
        'User-Agent',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'
      );
    expect(humanRes.status).toBe(302);
    expect(humanRes.headers.location).toBe(`/vehicle/${sampleSlug}`);
    expect(humanRes.headers['cache-control']).toBe('no-store');

    // Malformed / XSS slug safely redirects to /
    const badSlugRes = await request(app)
      .get('/v/%3Cscript%3Ealert(1)%3C%2Fscript%3E')
      .set('User-Agent', 'WhatsApp/2.24.1');
    expect(badSlugRes.status).toBe(302);
    expect(badSlugRes.headers.location).toBe('/');

    // WhatsApp & Telegram crawlers receive escaped OG HTML with no inline script tags
    const waCrawlerRes = await request(app)
      .get(`/v/${sampleSlug}`)
      .set('User-Agent', 'WhatsApp/2.24.1.78 A');
    expect(waCrawlerRes.status).toBe(200);
    expect(waCrawlerRes.headers['content-type']).toContain('text/html');
    expect(waCrawlerRes.text).toContain('property="og:title"');
    expect(waCrawlerRes.text).toContain('property="og:description"');
    expect(waCrawlerRes.text).toContain(`/v/${sampleSlug}`);
    expect(waCrawlerRes.text).not.toContain('<script');

    // Non-existent slug redirects crawler safely to /
    const missingRes = await request(app)
      .get('/v/non-existent-vehicle-999')
      .set('User-Agent', 'TelegramBot (like TwitterBot)');
    expect(missingRes.status).toBe(302);
    expect(missingRes.headers.location).toBe('/');
  });

  it('verifies Telegram handles safely in Admin and converts Cloudinary WebP to JPEG for OG previews', async () => {
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'ChangeMe123!',
    });
    expect(loginRes.status).toBe(200);

    // Invalid handle & SSRF-attempt link are rejected with 400
    const badHandle = await agent
      .post('/api/admin/settings/verify-telegram')
      .send({ mode: 'handle', handle: 'ab!' });
    expect(badHandle.status).toBe(400);

    const ssrfAttempt = await agent
      .post('/api/admin/settings/verify-telegram')
      .send({ mode: 'link', link: 'https://169.254.169.254/latest/meta-data/' });
    expect(ssrfAttempt.status).toBe(400);

    // Phone number returns privacy-dependent notice without outbound fetch
    const phoneCheck = await agent
      .post('/api/admin/settings/verify-telegram')
      .send({ mode: 'handle', handle: '+94 72 573 7391' });
    expect(phoneCheck.status).toBe(200);
    expect(phoneCheck.body.status).toBe('phone_privacy_dependent');
    expect(phoneCheck.body.reachable).toBeNull();

    // Private invite link returns invite_link notice
    const inviteCheck = await agent
      .post('/api/admin/settings/verify-telegram')
      .send({ mode: 'link', link: 'https://t.me/+AbCdEfGh12345' });
    expect(inviteCheck.status).toBe(200);
    expect(inviteCheck.body.status).toBe('invite_link');

    // Mocked Telegram HTML check: active username vs non-existent username
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        text: async () =>
          '<div class="tgme_page_title"><span>Colombo Tours Official</span></div>',
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => '<div class="tgme_page_icon"><i class="tgme_icon_user"></i></div>',
      });

    try {
      const activeRes = await agent
        .post('/api/admin/settings/verify-telegram')
        .send({ mode: 'handle', handle: '@ColomboToursOfficial' });
      expect(activeRes.status).toBe(200);
      expect(activeRes.body.reachable).toBe(true);
      expect(activeRes.body.status).toBe('active');
      expect(activeRes.body.displayName).toBe('Colombo Tours Official');
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://t.me/ColomboToursOfficial',
        expect.objectContaining({ redirect: 'manual' })
      );

      const missingUserRes = await agent
        .post('/api/admin/settings/verify-telegram')
        .send({ mode: 'handle', handle: '@COLOMBOTOURS' });
      expect(missingUserRes.status).toBe(200);
      expect(missingUserRes.body.reachable).toBe(false);
      expect(missingUserRes.body.status).toBe('not_found');
    } finally {
      fetchSpy.mockRestore();
    }

    // Create vehicle with HTML-sensitive chars + Cloudinary WebP photo to test XSS escaping & JPG OG transform
    const vRes = await agent.post('/api/admin/vehicles').send({
      name: '2026 Luxury <"Test"> Sedan',
      model: 'Test & Co',
      photos: [
        {
          url: 'https://res.cloudinary.com/demo/image/upload/v123/colombo-tours/test-car.webp',
          alt: 'Test car',
          storageProvider: 'cloudinary',
          isPrimary: true,
        },
      ],
      isPublished: true,
    });
    expect(vRes.status).toBe(201);
    const vSlug = vRes.body.vehicle.slug;

    try {
      const ogRes = await request(app)
        .get(`/v/${vSlug}`)
        .set('User-Agent', 'WhatsApp/2.24.1');
      expect(ogRes.status).toBe(200);
      expect(ogRes.text).toContain('&lt;&quot;Test&quot;&gt;');
      expect(ogRes.text).not.toContain('<"Test">');
      expect(ogRes.text).toContain(
        'https://res.cloudinary.com/demo/image/upload/f_jpg,q_auto:good,w_1200,h_630,c_fill,g_auto/v123/colombo-tours/test-car.jpg'
      );
    } finally {
      await agent.delete(`/api/admin/vehicles/${vRes.body.vehicle._id}`);
    }
  });

  it('handles staff authentication, WhatsApp number updates, uploads, and vehicle lifecycle', async () => {
    const agent = request.agent(app);

    // Reject wrong password
    const badLogin = await agent.post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    // Valid login
    const goodLogin = await agent.post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'ChangeMe123!',
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.admin.email).toBe('admin@colombotours.lk');

    // Verify /me session
    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.admin.role).toBe('admin');

    // Reject invalid WhatsApp number (missing country code / leading 0)
    const badWa = await agent
      .put('/api/admin/settings')
      .send({ whatsappNumber: '0771234567' });
    expect(badWa.status).toBe(400);

    // Reject invalid Telegram handle, invalid WeChat ID, and XSS WeChat QR URL
    const badTg = await agent
      .put('/api/admin/settings')
      .send({ telegramHandle: 'ab!' });
    expect(badTg.status).toBe(400);

    const badWc = await agent
      .put('/api/admin/settings')
      .send({ wechatId: '123' });
    expect(badWc.status).toBe(400);

    const badQr = await agent
      .put('/api/admin/settings')
      .send({ wechatQrUrl: 'javascript:alert(1)' });
    expect(badQr.status).toBe(400);

    // Reject phishing / non-allowlisted / non-HTTPS direct social links & invalid mode
    const badWaLink = await agent
      .put('/api/admin/settings')
      .send({ whatsappLink: 'https://evil.example/message/123' });
    expect(badWaLink.status).toBe(400);

    const badTgLink = await agent
      .put('/api/admin/settings')
      .send({ telegramLink: 'http://t.me/COLOMBOTOURS' });
    expect(badTgLink.status).toBe(400);

    const badWcLink = await agent
      .put('/api/admin/settings')
      .send({ wechatLink: 'javascript:alert(1)' });
    expect(badWcLink.status).toBe(400);

    const badMode = await agent
      .put('/api/admin/settings')
      .send({ whatsappMode: 'sms' });
    expect(badMode.status).toBe(400);

    // Save valid WhatsApp, Telegram, and WeChat settings (both number/ID and official links)
    const goodWa = await agent
      .put('/api/admin/settings')
      .send({
        whatsappNumber: '+94 77 123 4567',
        whatsappLink: 'https://wa.me/message/KSBZDVJTSEJYC1?src=qr',
        whatsappMode: 'number',
        whatsappEnabled: true,
        telegramHandle: 'https://t.me/ColomboTours',
        telegramLink: 'https://t.me/COLOMBOTOURS',
        telegramMode: 'handle',
        telegramEnabled: true,
        wechatId: 'ColomboToursLK',
        wechatLink: 'https://u.wechat.com/kHm8VCFbetF_uPu8roHEfig?s=2',
        wechatMode: 'link',
        wechatEnabled: true,
      });
    expect(goodWa.status).toBe(200);
    expect(goodWa.body.settings.whatsappNumber).toBe('94771234567');
    expect(goodWa.body.settings.whatsappLink).toBe(
      'https://wa.me/message/KSBZDVJTSEJYC1?src=qr'
    );
    expect(goodWa.body.settings.whatsappConfigured).toBe(true);
    expect(goodWa.body.settings.telegramHandle).toBe('ColomboTours');
    expect(goodWa.body.settings.telegramDisplay).toBe('@ColomboTours');
    expect(goodWa.body.settings.telegramConfigured).toBe(true);
    expect(goodWa.body.settings.wechatId).toBe('ColomboToursLK');
    expect(goodWa.body.settings.wechatLink).toBe(
      'https://u.wechat.com/kHm8VCFbetF_uPu8roHEfig?s=2'
    );
    expect(goodWa.body.settings.wechatMode).toBe('link');
    expect(goodWa.body.settings.wechatConfigured).toBe(true);

    // Unticking a channel disables it while keeping its saved value intact
    const disableWc = await agent
      .put('/api/admin/settings')
      .send({ wechatEnabled: false });
    expect(disableWc.status).toBe(200);
    expect(disableWc.body.settings.wechatConfigured).toBe(false);
    expect(disableWc.body.settings.wechatLink).toBe(
      'https://u.wechat.com/kHm8VCFbetF_uPu8roHEfig?s=2'
    );

    const reEnableWc = await agent
      .put('/api/admin/settings')
      .send({ wechatEnabled: true });
    expect(reEnableWc.status).toBe(200);
    expect(reEnableWc.body.settings.wechatConfigured).toBe(true);

    // Verify public settings immediately reflect all 3 updated booking channels
    const pubSettings = await request(app).get('/api/settings');
    expect(pubSettings.body.settings.whatsappNumber).toBe('94771234567');
    expect(pubSettings.body.settings.whatsappConfigured).toBe(true);
    expect(pubSettings.body.settings.telegramHandle).toBe('ColomboTours');
    expect(pubSettings.body.settings.telegramConfigured).toBe(true);
    expect(pubSettings.body.settings.wechatId).toBe('ColomboToursLK');
    expect(pubSettings.body.settings.wechatConfigured).toBe(true);

    // Reject spoofed non-image upload
    const badUpload = await agent
      .post('/api/admin/uploads')
      .attach('photos', Buffer.from('not a real png image file'), {
        filename: 'fake.png',
        contentType: 'image/png',
      });
    expect(badUpload.status).toBe(400);

    // Upload valid PNG photo
    const uploadRes = await agent
      .post('/api/admin/uploads')
      .attach('photos', VALID_PNG_BUFFER, {
        filename: 'test-car.png',
        contentType: 'image/png',
      });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.photos.length).toBe(1);
    const uploadedPhoto = uploadRes.body.photos[0];
    expect(uploadedPhoto.url).toMatch(/^\/api\/media\//);

    // Verify uploaded media serves cleanly with immutable cache header
    const mediaRes = await request(app).get(uploadedPhoto.url);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers['content-type']).toBe('image/png');
    expect(mediaRes.headers['cache-control']).toContain('immutable');

    // Create a new category
    const catRes = await agent.post('/api/admin/categories').send({
      name: 'Self-Drive',
      description: 'Approved self-drive rentals',
    });
    expect(catRes.status).toBe(201);
    const createdCat = catRes.body.category;

    // Create a new vehicle with uploaded photo & category (also verify Cloudinary provider accepted)
    const createRes = await agent.post('/api/admin/vehicles').send({
      name: '2025 Audi A8 L',
      model: 'Audi A8 Long Wheelbase',
      year: 2025,
      categories: [createdCat._id],
      specs: {
        seats: 5,
        transmission: 'Automatic',
        luggage: '3 Suitcases',
        chauffeur: 'Chauffeur Included',
      },
      photos: [
        { ...uploadedPhoto, isPrimary: true },
        {
          url: 'https://res.cloudinary.com/demo/image/upload/v1/colombo-tours/sample.webp',
          alt: 'Cloudinary sample',
          storageProvider: 'cloudinary',
          mediaId: 'colombo-tours/vehicles/sample',
          isPrimary: false,
        },
      ],
      isPublished: true,
    });
    expect(createRes.status).toBe(201);
    const createdVehicle = createRes.body.vehicle;
    expect(createdVehicle.slug).toBe('2025-audi-a8-l');
    expect(createdVehicle.photos[1].storageProvider).toBe('cloudinary');

    // Public detail endpoint finds it
    const pubDetail = await request(app).get(
      `/api/vehicles/${createdVehicle.slug}`
    );
    expect(pubDetail.status).toBe(200);
    expect(pubDetail.body.vehicle.name).toBe('2025 Audi A8 L');

    // Unpublish hides vehicle from public endpoints
    const unpubRes = await agent
      .patch(`/api/admin/vehicles/${createdVehicle._id}/publish`)
      .send({ isPublished: false });
    expect(unpubRes.status).toBe(200);
    expect(unpubRes.body.vehicle.isPublished).toBe(false);

    const hiddenDetail = await request(app).get(
      `/api/vehicles/${createdVehicle.slug}`
    );
    expect(hiddenDetail.status).toBe(404);

    // Still visible in admin list
    const adminList = await agent.get('/api/admin/vehicles?status=unpublished');
    expect(adminList.status).toBe(200);
    expect(
      adminList.body.vehicles.some((v) => v._id === createdVehicle._id)
    ).toBe(true);

    // Delete vehicle and confirm uploaded Media cleanup
    const delRes = await agent.delete(`/api/admin/vehicles/${createdVehicle._id}`);
    expect(delRes.status).toBe(200);
    const mediaAfterDelete = await Media.findById(uploadedPhoto.mediaId);
    expect(mediaAfterDelete).toBeNull();

    // Delete test category
    const delCatRes = await agent.delete(`/api/admin/categories/${createdCat._id}`);
    expect(delCatRes.status).toBe(200);

    // Upload a WeChat QR image, attach to settings, then clear and confirm cleanup
    const qrUploadRes = await agent
      .post('/api/admin/uploads')
      .attach('photos', VALID_PNG_BUFFER, {
        filename: 'wechat-qr.png',
        contentType: 'image/png',
      });
    expect(qrUploadRes.status).toBe(201);
    const qrPhoto = qrUploadRes.body.photos[0];

    const saveQrRes = await agent.put('/api/admin/settings').send({
      wechatQrUrl: qrPhoto.url,
      wechatQrStorageProvider: qrPhoto.storageProvider,
      wechatQrMediaId: qrPhoto.mediaId,
    });
    expect(saveQrRes.status).toBe(200);
    expect(saveQrRes.body.settings.wechatQrUrl).toBe(qrPhoto.url);

    // Clear all booking channels -> disables all 3 across site and cleans up QR media
    const clearChannels = await agent.put('/api/admin/settings').send({
      whatsappNumber: '',
      whatsappLink: '',
      telegramHandle: '',
      telegramLink: '',
      wechatId: '',
      wechatLink: '',
      wechatQrUrl: '',
    });
    expect(clearChannels.status).toBe(200);
    expect(clearChannels.body.settings.whatsappConfigured).toBe(false);
    expect(clearChannels.body.settings.telegramConfigured).toBe(false);
    expect(clearChannels.body.settings.wechatConfigured).toBe(false);
    const qrAfterClear = await Media.findById(qrPhoto.mediaId);
    expect(qrAfterClear).toBeNull();
  });

  it('exports sanitized backup snapshots (excluding admin credentials), validates bad inputs, and restores cleanly in merge & replace modes', async () => {
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'ChangeMe123!',
    });
    expect(loginRes.status).toBe(200);

    // Authenticated admin CAN bypass edge cache via ?fresh=1
    const adminFresh = await agent.get('/api/bootstrap?fresh=1');
    expect(adminFresh.status).toBe(200);
    expect(adminFresh.headers['cache-control']).toContain('no-store');
    expect(adminFresh.headers['cdn-cache-control']).toBe('no-store');

    // 1. Export snapshot
    const backupRes = await agent.get('/api/admin/backup');
    expect(backupRes.status).toBe(200);
    expect(backupRes.headers['content-disposition']).toMatch(
      /attachment; filename="colombo-tours-backup-\d{4}-\d{2}-\d{2}\.json"/
    );
    expect(backupRes.headers['cache-control']).toContain('no-store');
    expect(backupRes.headers['x-robots-tag']).toContain('noindex');

    const snapshot = backupRes.body;
    expect(snapshot.app).toBe('colombo-tours');
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.counts.vehicles).toBeGreaterThanOrEqual(5);
    expect(snapshot.counts.categories).toBeGreaterThanOrEqual(4);
    expect(snapshot.counts.services).toBeGreaterThanOrEqual(4);
    // Security: NEVER export AdminUser records or password hashes
    expect(JSON.stringify(snapshot)).not.toContain('passwordHash');
    expect(snapshot.data.admins).toBeUndefined();

    // 2. Reject invalid / tampered backup payloads before touching DB
    const badApp = await agent.post('/api/admin/restore').send({
      mode: 'replace',
      backup: { app: 'other-app', schemaVersion: 1, data: {} },
    });
    expect(badApp.status).toBe(400);

    const badVersion = await agent.post('/api/admin/restore').send({
      mode: 'replace',
      backup: { app: 'colombo-tours', schemaVersion: 99, data: {} },
    });
    expect(badVersion.status).toBe(400);

    const badMode = await agent.post('/api/admin/restore').send({
      mode: 'drop-all',
      backup: snapshot,
    });
    expect(badMode.status).toBe(400);

    const nullBackup = await agent.post('/api/admin/restore').send({
      mode: 'merge',
      backup: null,
    });
    expect(nullBackup.status).toBe(400);

    // 3. Mutate DB: delete one seeded vehicle, create an extra vehicle, change settings
    const beforeVehicles = (await agent.get('/api/admin/vehicles')).body.vehicles;
    const victim = beforeVehicles[0];
    await agent.delete(`/api/admin/vehicles/${victim._id}`);

    const tempCreate = await agent.post('/api/admin/vehicles').send({
      name: '2026 Temporary Restore Test Car',
      isPublished: true,
    });
    expect(tempCreate.status).toBe(201);
    await agent.put('/api/admin/settings').send({
      companyName: 'Temporary Altered Name',
    });

    // 4. Merge restore: brings back deleted seeded vehicle while keeping temporary car
    const mergeRes = await agent.post('/api/admin/restore').send({
      mode: 'merge',
      backup: snapshot,
    });
    expect(mergeRes.status).toBe(200);
    expect(mergeRes.body.ok).toBe(true);
    expect(mergeRes.body.mode).toBe('merge');

    const afterMerge = (await agent.get('/api/admin/vehicles')).body.vehicles;
    expect(afterMerge.some((v) => v.slug === victim.slug)).toBe(true);
    expect(
      afterMerge.some((v) => v.slug === '2026-temporary-restore-test-car')
    ).toBe(true);

    // 5. Replace restore: restores exact snapshot (removes temporary car, preserves category links & admin account)
    // Also verify unsafe javascript: photo URLs in tampered backups are stripped
    const snapshotWithXssPhoto = structuredClone(snapshot);
    snapshotWithXssPhoto.data.vehicles[0].photos.push({
      url: 'javascript:alert(1)',
      alt: 'bad',
    });

    const replaceRes = await agent.post('/api/admin/restore').send({
      mode: 'replace',
      backup: snapshotWithXssPhoto,
    });
    expect(replaceRes.status).toBe(200);
    expect(replaceRes.body.ok).toBe(true);
    expect(replaceRes.body.mode).toBe('replace');

    const afterReplace = (await agent.get('/api/admin/vehicles')).body.vehicles;
    expect(afterReplace.length).toBe(snapshot.counts.vehicles);
    expect(
      afterReplace.some((v) => v.slug === '2026-temporary-restore-test-car')
    ).toBe(false);
    const restoredVictim = afterReplace.find((v) => v.slug === victim.slug);
    expect(restoredVictim).toBeTruthy();
    expect(restoredVictim.categories.length).toBeGreaterThan(0);
    expect(
      afterReplace.every((v) =>
        (v.photos || []).every((p) => !p.url.startsWith('javascript:'))
      )
    ).toBe(true);

    // Settings restored & admin session still valid
    const settingsAfter = (await agent.get('/api/admin/settings')).body.settings;
    expect(settingsAfter.companyName).toBe(snapshot.data.settings.companyName);
    const meAfter = await agent.get('/api/auth/me');
    expect(meAfter.status).toBe(200);
    expect(meAfter.body.admin.email).toBe('admin@colombotours.lk');
  });

  it('enforces production env validation, CSRF guards, HttpOnly SameSite=Strict cookies, and server-side token revocation', async () => {
    // 1. Production env validation rejects placeholder/short JWT_SECRET & missing DB URI
    expect(() =>
      validateCriticalEnv({
        isProduction: true,
        jwtSecret: 'replace-with-a-long-random-secret-key-at-least-32-chars',
        mongodbUri: 'mongodb+srv://user:pass@cluster.mongodb.net/db',
      })
    ).toThrow(/placeholder|weak/i);

    expect(() =>
      validateCriticalEnv({
        isProduction: true,
        jwtSecret: 'short-secret',
        mongodbUri: 'mongodb+srv://user:pass@cluster.mongodb.net/db',
      })
    ).toThrow(/weak|32/i);

    expect(() =>
      validateCriticalEnv({
        isProduction: true,
        jwtSecret: '9f8e7d6c5b4a3210fedcba9876543210a1b2c3d4e5f60718293a4b5c6d7e8f90',
        mongodbUri: '',
      })
    ).toThrow(/MONGODB_URI/i);

    expect(() =>
      validateCriticalEnv({
        isProduction: true,
        jwtSecret: '9f8e7d6c5b4a3210fedcba9876543210a1b2c3d4e5f60718293a4b5c6d7e8f90',
        mongodbUri: 'mongodb+srv://user:pass@cluster.mongodb.net/db',
      })
    ).not.toThrow();

    // 2. Rejects NoSQL object payloads & CSRF cross-origin / form-encoded mutations
    const nosqlAttempt = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: '' }, password: { $ne: '' } });
    expect(nosqlAttempt.status).toBe(400);

    const crossOriginLogin = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'admin@colombotours.lk', password: 'ChangeMe123!' });
    expect(crossOriginLogin.status).toBe(403);

    const crossSiteFetchMeta = await request(app)
      .post('/api/auth/logout')
      .set('Sec-Fetch-Site', 'cross-site');
    expect(crossSiteFetchMeta.status).toBe(403);

    const formCsrf = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('email=admin@colombotours.lk&password=ChangeMe123!');
    expect(formCsrf.status).toBe(415);

    // 3. Login sets HttpOnly + SameSite=Strict cookie; Bearer tokens are rejected
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'ChangeMe123!',
    });
    expect(loginRes.status).toBe(200);
    const setCookies = loginRes.headers['set-cookie'] || [];
    const authCookieHeader = setCookies.find((c) => c.startsWith('ct_admin_token='));
    expect(authCookieHeader).toBeTruthy();
    expect(authCookieHeader).toMatch(/HttpOnly/i);
    expect(authCookieHeader).toMatch(/SameSite=Strict/i);

    const rawToken = authCookieHeader.split(';')[0].split('=')[1];
    const bearerRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${rawToken}`);
    expect(bearerRes.status).toBe(401);

    // Cookie works before logout
    const cookiePair = `ct_admin_token=${rawToken}`;
    const validMe = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookiePair);
    expect(validMe.status).toBe(200);

    // 4. Logout revokes that JWT server-side so replaying the stolen cookie fails
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookiePair);
    expect(logoutRes.status).toBe(200);

    const replayAfterLogout = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookiePair);
    expect(replayAfterLogout.status).toBe(401);

    // 5. Logout-all invalidates all concurrent sessions via tokenVersion bump
    const deviceA = request.agent(app);
    const deviceB = request.agent(app);
    expect(
      (
        await deviceA.post('/api/auth/login').send({
          email: 'admin@colombotours.lk',
          password: 'ChangeMe123!',
        })
      ).status
    ).toBe(200);
    expect(
      (
        await deviceB.post('/api/auth/login').send({
          email: 'admin@colombotours.lk',
          password: 'ChangeMe123!',
        })
      ).status
    ).toBe(200);

    expect((await deviceA.post('/api/auth/logout-all')).status).toBe(200);
    expect((await deviceA.get('/api/auth/me')).status).toBe(401);
    expect((await deviceB.get('/api/auth/me')).status).toBe(401);
  });

  it('supports secure password change with session rotation, per-account lockout, and CLI password reset recovery', async () => {
    const primaryAgent = request.agent(app);
    const secondaryAgent = request.agent(app);

    // Unauthenticated change-password is rejected
    const unauthChange = await request(app)
      .post('/api/auth/change-password')
      .send({
        currentPassword: 'ChangeMe123!',
        newPassword: 'Strong#FleetPassword2026!',
        confirmPassword: 'Strong#FleetPassword2026!',
      });
    expect(unauthChange.status).toBe(401);

    // Sign in on two devices
    expect(
      (
        await primaryAgent.post('/api/auth/login').send({
          email: 'admin@colombotours.lk',
          password: 'ChangeMe123!',
        })
      ).status
    ).toBe(200);
    expect(
      (
        await secondaryAgent.post('/api/auth/login').send({
          email: 'admin@colombotours.lk',
          password: 'ChangeMe123!',
        })
      ).status
    ).toBe(200);

    // Reject weak password, mismatched confirmation, and wrong current password
    const weakRes = await primaryAgent.post('/api/auth/change-password').send({
      currentPassword: 'ChangeMe123!',
      newPassword: 'short',
      confirmPassword: 'short',
    });
    expect(weakRes.status).toBe(400);

    const mismatchRes = await primaryAgent
      .post('/api/auth/change-password')
      .send({
        currentPassword: 'ChangeMe123!',
        newPassword: 'Strong#FleetPassword2026!',
        confirmPassword: 'Different#Password2026!',
      });
    expect(mismatchRes.status).toBe(400);

    const wrongCurrentRes = await primaryAgent
      .post('/api/auth/change-password')
      .send({
        currentPassword: 'NotTheRealPassword!',
        newPassword: 'Strong#FleetPassword2026!',
        confirmPassword: 'Strong#FleetPassword2026!',
      });
    expect(wrongCurrentRes.status).toBe(401);
    expect(wrongCurrentRes.body.code).toBe('INVALID_CURRENT_PASSWORD');

    // Valid password change updates hash, keeps primary session alive with rotated cookie, and revokes secondary session
    const newStrongPass = 'Colombo#FleetSecure2026!';
    const changeRes = await primaryAgent.post('/api/auth/change-password').send({
      currentPassword: 'ChangeMe123!',
      newPassword: newStrongPass,
      confirmPassword: newStrongPass,
    });
    expect(changeRes.status).toBe(200);
    expect(changeRes.body.ok).toBe(true);
    expect(changeRes.body.admin.passwordChangedAt).toBeTruthy();

    // Primary device remains authenticated with rotated cookie; secondary device is kicked out
    expect((await primaryAgent.get('/api/auth/me')).status).toBe(200);
    expect((await secondaryAgent.get('/api/auth/me')).status).toBe(401);

    // Old password no longer works; new password works
    const oldLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'ChangeMe123!',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: newStrongPass,
    });
    expect(newLogin.status).toBe(200);

    // Per-account lockout triggers 429 after 5 failed attempts (same behavior for non-existent emails too)
    for (let i = 0; i < 4; i += 1) {
      const failRes = await request(app).post('/api/auth/login').send({
        email: 'admin@colombotours.lk',
        password: `BadGuess#${i}2026!`,
      });
      expect(failRes.status).toBe(401);
    }
    const fifthFail = await request(app).post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'BadGuess#52026!',
    });
    expect(fifthFail.status).toBe(429);

    // Even valid password is blocked while locked out
    const blockedValid = await request(app).post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: newStrongPass,
    });
    expect(blockedValid.status).toBe(429);

    // Non-existent email also locks out symmetrically (no user-enumeration oracle)
    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/auth/login').send({
        email: 'ghost-user@colombotours.lk',
        password: 'WrongPassword123!',
      });
    }
    const ghostLocked = await request(app).post('/api/auth/login').send({
      email: 'ghost-user@colombotours.lk',
      password: 'WrongPassword123!',
    });
    expect(ghostLocked.status).toBe(429);

    // CLI resetAdminPassword helper rotates password, invalidates primaryAgent, and clears lockout
    const cliResetPass = 'CliRecovered#Luxury2026!';
    const resetResult = await resetAdminPassword({
      email: 'admin@colombotours.lk',
      newPassword: cliResetPass,
    });
    expect(resetResult.email).toBe('admin@colombotours.lk');

    // Existing primaryAgent session was revoked by CLI reset
    expect((await primaryAgent.get('/api/auth/me')).status).toBe(401);

    // Account lockout cleared -> immediate login with CLI-reset password succeeds
    const afterCliLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: cliResetPass,
    });
    expect(afterCliLogin.status).toBe(200);
  });

  it('uses fast single-wave index checks on ensureBaseSetup and keeps client/index.html inline script hash synced with vercel.json CSP', async () => {
    const countSpy = vi.spyOn(AdminUser, 'countDocuments');
    try {
      await ensureBaseSetup();
      // Already-initialized DB skips collection scans (countDocuments) completely
      expect(countSpy).not.toHaveBeenCalled();
    } finally {
      countSpy.mockRestore();
    }

    // Verify client/index.html inline script SHA-256 matches vercel.json /admin CSP headers
    const indexHtml = fs.readFileSync(
      path.join(repoRoot, 'client/index.html'),
      'utf8'
    );
    const vercelJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8')
    );

    const scriptMatch = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
    expect(scriptMatch).toBeTruthy();
    const expectedHash = `sha256-${crypto
      .createHash('sha256')
      .update(scriptMatch[1], 'utf8')
      .digest('base64')}`;

    const adminHeaderBlocks = (vercelJson.headers || []).filter((h) =>
      String(h.source || '').startsWith('/admin')
    );
    expect(adminHeaderBlocks.length).toBeGreaterThanOrEqual(2);
    for (const block of adminHeaderBlocks) {
      const csp = (block.headers || []).find(
        (item) => item.key === 'Content-Security-Policy'
      );
      expect(csp).toBeTruthy();
      expect(csp.value).toContain(`'${expectedHash}'`);
    }
  });

  it('serves a dynamic /sitemap.xml with published vehicles only and validates business Google Maps URLs', async () => {
    const sitemapRes = await request(app).get('/sitemap.xml');
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers['content-type']).toContain('application/xml');
    expect(sitemapRes.headers['cdn-cache-control']).toContain('s-maxage=3600');
    expect(sitemapRes.text).toContain(
      '<loc>https://www.colombotours.lk/</loc>'
    );
    expect(sitemapRes.text).toContain(
      'https://www.colombotours.lk/vehicle/2024-bmw-i7-xdrive60'
    );

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/login').send({
      email: 'admin@colombotours.lk',
      password: 'CliRecovered#Luxury2026!',
    });
    expect(loginRes.status).toBe(200);

    // Reject non-Google or plain HTTP Maps links
    const badMap = await agent
      .put('/api/admin/settings')
      .send({ googleMapsUrl: 'https://evil.example/maps/colombo' });
    expect(badMap.status).toBe(400);

    const httpMap = await agent
      .put('/api/admin/settings')
      .send({ googleMapsUrl: 'http://maps.google.com/?q=Colombo' });
    expect(httpMap.status).toBe(400);

    // Accept valid HTTPS Google Maps link & business hours/address
    const goodProfile = await agent.put('/api/admin/settings').send({
      businessAddress: 'Colombo 08, Sri Lanka',
      googleMapsUrl: 'https://maps.app.goo.gl/ColomboToursTest123',
      openingHours: 'Open 24/7',
    });
    expect(goodProfile.status).toBe(200);
    expect(goodProfile.body.settings.businessAddress).toBe(
      'Colombo 08, Sri Lanka'
    );
    expect(goodProfile.body.settings.googleMapsUrl).toBe(
      'https://maps.app.goo.gl/ColomboToursTest123'
    );
    expect(goodProfile.body.settings.openingHours).toBe('Open 24/7');

    // Unpublished vehicles must NOT appear in /sitemap.xml
    const draftRes = await agent.post('/api/admin/vehicles').send({
      name: 'Hidden Draft Limo',
      isPublished: false,
    });
    expect(draftRes.status).toBe(201);
    const sitemapAfterDraft = await request(app).get('/sitemap.xml');
    expect(sitemapAfterDraft.text).not.toContain('hidden-draft-limo');
  });
});
