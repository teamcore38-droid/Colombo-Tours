import { CarFront } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resolveApiUrl } from '../lib/api';
import {
  buildCloudinarySrcSet,
  optimizeCloudinaryDeliveryUrl,
} from '../lib/imageOptimize';

/**
 * Lightweight image component with native lazy loading below the fold,
 * responsive Cloudinary f_auto/q_auto srcset delivery, instant studio shimmer
 * while downloading, and a polished fallback when a photo is missing or fails.
 */
export function VehiclePhoto({
  src,
  alt = 'Colombo Tours vehicle',
  eager = false,
  priority = false,
  deliveryWidth = 960,
  srcSetWidths,
  sizes = '(max-width: 767px) 94vw, (max-width: 1023px) 46vw, 31vw',
  width = 960,
  height = 600,
  onLoad,
  className = 'h-full w-full object-cover',
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef(null);

  const normalizedUrl = src ? resolveApiUrl(src) : '';
  const resolvedSrc = normalizedUrl
    ? optimizeCloudinaryDeliveryUrl(normalizedUrl, deliveryWidth)
    : '';
  const resolvedSrcSet =
    normalizedUrl && deliveryWidth >= 640
      ? buildCloudinarySrcSet(normalizedUrl, srcSetWidths)
      : '';

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        role="img"
        aria-label={`${alt} — photo unavailable`}
        data-testid="missing-photo-fallback"
        className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#1E1E26] to-[#111116] px-4 text-center text-[#9E9789]"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#DFC173]">
          <CarFront className="h-6 w-6" />
        </div>
        <span className="text-xs font-medium tracking-wide text-[#C9C3B7]">
          Photo Coming Soon
        </span>
      </div>
    );
  }

  return (
    <span className="relative block h-full w-full overflow-hidden">
      {!loaded ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-pulse bg-gradient-to-br from-[#1C1C24] via-[#14141A] to-[#0E0E13]"
        />
      ) : null}
      <img
        ref={imgRef}
        src={resolvedSrc}
        srcSet={resolvedSrcSet || undefined}
        sizes={resolvedSrcSet ? sizes : undefined}
        alt={alt}
        width={width}
        height={height}
        loading={eager || priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : eager ? 'auto' : 'low'}
        decoding={priority ? 'sync' : 'async'}
        onLoad={(e) => {
          setLoaded(true);
          onLoad?.(e);
        }}
        onError={() => setFailed(true)}
        className={`relative z-[1] ${className}`}
      />
    </span>
  );
}
