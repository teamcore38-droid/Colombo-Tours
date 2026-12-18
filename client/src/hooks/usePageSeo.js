import { useEffect } from 'react';

export const SITE_CANONICAL_ORIGIN = 'https://www.colombotours.lk';

function upsertMeta(selector, attrName, attrValue, content) {
  if (typeof document === 'undefined' || !content) return;
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href) {
  if (typeof document === 'undefined' || !href) return;
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(id, payload) {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(id);
  if (!payload) {
    if (existing?.parentNode) existing.parentNode.removeChild(existing);
    return;
  }
  let script = existing;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

/**
 * Keeps page title, meta description, canonical URL, Open Graph tags, and
 * JSON-LD structured data synchronized across SPA route transitions.
 */
export function usePageSeo({
  title,
  description,
  canonicalPath = '/',
  ogImage = `${SITE_CANONICAL_ORIGIN}/brand/colombo-tours-og.jpg`,
  jsonLdId = 'ct-dynamic-jsonld',
  jsonLd = null,
}) {
  const jsonLdSerialized = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    const canonicalUrl = `${SITE_CANONICAL_ORIGIN}${
      canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`
    }`;

    if (title) {
      document.title = title;
      upsertMeta('meta[property="og:title"]', 'property', 'og:title', title);
      upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    }

    if (description) {
      upsertMeta('meta[name="description"]', 'name', 'description', description);
      upsertMeta(
        'meta[property="og:description"]',
        'property',
        'og:description',
        description
      );
      upsertMeta(
        'meta[name="twitter:description"]',
        'name',
        'twitter:description',
        description
      );
    }

    upsertCanonical(canonicalUrl);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);

    if (ogImage) {
      upsertMeta('meta[property="og:image"]', 'property', 'og:image', ogImage);
      upsertMeta(
        'meta[name="twitter:image"]',
        'name',
        'twitter:image',
        ogImage
      );
    }

    upsertJsonLd(
      jsonLdId,
      jsonLdSerialized ? JSON.parse(jsonLdSerialized) : null
    );

    return () => {
      upsertJsonLd(jsonLdId, null);
    };
  }, [title, description, canonicalPath, ogImage, jsonLdId, jsonLdSerialized]);
}
