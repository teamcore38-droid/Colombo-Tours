import { describe, expect, it } from 'vitest';
import {
  buildCloudinarySrcSet,
  formatFileSize,
  optimizeCloudinaryDeliveryUrl,
} from '../lib/imageOptimize';

describe('Image optimization helpers', () => {
  it('injects Cloudinary responsive f_auto/q_auto transforms on raw Cloudinary URLs', () => {
    const raw =
      'https://res.cloudinary.com/demo/image/upload/v1700000000/colombo-tours/vehicles/s-class.webp';
    expect(optimizeCloudinaryDeliveryUrl(raw, 960)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto:good,w_960,c_limit/v1700000000/colombo-tours/vehicles/s-class.webp'
    );
  });

  it('builds responsive 640w/960w/1280w Cloudinary srcSet matching server eager transforms', () => {
    const raw =
      'https://res.cloudinary.com/demo/image/upload/v1700000000/colombo-tours/vehicles/s-class.webp';
    const srcSet = buildCloudinarySrcSet(raw);
    expect(srcSet).toContain('f_auto,q_auto:good,w_640,c_limit/v1700000000/colombo-tours/vehicles/s-class.webp 640w');
    expect(srcSet).toContain('f_auto,q_auto:good,w_960,c_limit/v1700000000/colombo-tours/vehicles/s-class.webp 960w');
    expect(srcSet).toContain('f_auto,q_auto:good,w_1280,c_limit/v1700000000/colombo-tours/vehicles/s-class.webp 1280w');

    expect(buildCloudinarySrcSet('/vehicles/bmw-i7-card.webp')).toBe('');
    expect(buildCloudinarySrcSet('/api/media/65f000000000000000000001')).toBe('');
    expect(
      buildCloudinarySrcSet(
        'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/car.webp'
      )
    ).toBe('');
  });

  it('does not modify non-Cloudinary URLs or already-transformed Cloudinary URLs', () => {
    expect(optimizeCloudinaryDeliveryUrl('/vehicles/bmw-i7-card.webp', 960)).toBe(
      '/vehicles/bmw-i7-card.webp'
    );
    const transformed =
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/car.webp';
    expect(optimizeCloudinaryDeliveryUrl(transformed, 960)).toBe(transformed);
  });

  it('formats byte counts cleanly in KB and MB', () => {
    expect(formatFileSize(153600)).toBe('150 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.50 MB');
  });
});
