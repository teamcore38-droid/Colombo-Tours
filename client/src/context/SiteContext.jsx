import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../lib/api';

const DEFAULT_SETTINGS = {
  companyName: 'Colombo Tours',
  tagline: 'Built Trust in Excellence',
  whatsappNumber: '',
  whatsappDisplay: '',
  whatsappLink: '',
  whatsappMode: 'number',
  whatsappEnabled: true,
  whatsappConfigured: false,
  telegramHandle: '',
  telegramDisplay: '',
  telegramLink: '',
  telegramMode: 'handle',
  telegramEnabled: true,
  telegramConfigured: false,
  wechatId: '',
  wechatDisplay: '',
  wechatLink: '',
  wechatMode: 'id',
  wechatEnabled: true,
  wechatQrUrl: '',
  wechatConfigured: false,
  anyBookingChannelConfigured: false,
  heroHeadline: 'EXPERIENCE SRI LANKA IN UNRIVALED LUXURY',
  heroSubheadline:
    'Chauffeur-driven flagship sedans, luxury SUVs, and bespoke transfers across Sri Lanka.',
  supportGreeting:
    'Hello Colombo Tours, I’d like to enquire about renting a vehicle. Could you assist me?',
  businessAddress: '',
  googleMapsUrl: '',
  openingHours: 'Open 24/7',
  companyPhotos: [],
};

const SiteContext = createContext(null);

const FRESH_UNTIL_KEY = 'colombo-tours-fresh-until';
export const BOOTSTRAP_CACHE_KEY = 'colombo-tours-bootstrap-cache-v1';
const BOOTSTRAP_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h stale-while-revalidate window
const BOOTSTRAP_CACHE_MAX_CHARS = 240_000;
const HAS_CUSTOM_API_BASE = Boolean(
  (import.meta.env.VITE_API_BASE_URL || '').trim()
);

function hasRecentAdminEdit() {
  try {
    const until = Number(window.localStorage.getItem(FRESH_UNTIL_KEY) || 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

function isOnAdminPathname() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.location?.pathname?.startsWith('/admin'));
}

function readCachedBootstrap() {
  if (typeof window === 'undefined' || isOnAdminPathname() || hasRecentAdminEdit()) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(BOOTSTRAP_CACHE_KEY);
    if (!raw || raw.length > BOOTSTRAP_CACHE_MAX_CHARS) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > BOOTSTRAP_CACHE_MAX_AGE_MS ||
      !parsed.data ||
      typeof parsed.data !== 'object' ||
      !Array.isArray(parsed.data.vehicles)
    ) {
      return null;
    }
    return {
      settings: parsed.data.settings || DEFAULT_SETTINGS,
      categories: Array.isArray(parsed.data.categories)
        ? parsed.data.categories
        : [],
      services: Array.isArray(parsed.data.services) ? parsed.data.services : [],
      vehicles: parsed.data.vehicles,
    };
  } catch {
    return null;
  }
}

function writeCachedBootstrap(data) {
  if (typeof window === 'undefined' || !data) return;
  try {
    const serialized = JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      data: {
        settings: data.settings || DEFAULT_SETTINGS,
        categories: Array.isArray(data.categories) ? data.categories : [],
        services: Array.isArray(data.services) ? data.services : [],
        vehicles: Array.isArray(data.vehicles) ? data.vehicles : [],
      },
    });
    if (serialized.length <= BOOTSTRAP_CACHE_MAX_CHARS) {
      window.localStorage.setItem(BOOTSTRAP_CACHE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function clearCachedBootstrap() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function consumePreloadedBootstrapPromise() {
  if (typeof window === 'undefined' || HAS_CUSTOM_API_BASE) return null;
  const pending = window.__CT_BOOTSTRAP_PROMISE__;
  if (!pending) return null;
  delete window.__CT_BOOTSTRAP_PROMISE__;
  return pending;
}

export function SiteProvider({ children }) {
  const [initialCache] = useState(readCachedBootstrap);
  const [settings, setSettings] = useState(
    () => initialCache?.settings || DEFAULT_SETTINGS
  );
  const [categories, setCategories] = useState(
    () => initialCache?.categories || []
  );
  const [services, setServices] = useState(() => initialCache?.services || []);
  const [vehicles, setVehicles] = useState(() => initialCache?.vehicles || []);
  const [loading, setLoading] = useState(
    () => !isOnAdminPathname() && !initialCache
  );
  const [error, setError] = useState('');
  const [wechatEnquiry, setWechatEnquiry] = useState(null);
  const loadedRef = useRef(false);
  const hasHydratedCacheRef = useRef(Boolean(initialCache));
  const inflightPromiseRef = useRef(null);

  const openWeChatEnquiry = useCallback((payload) => {
    setWechatEnquiry(payload || null);
  }, []);

  const closeWeChatEnquiry = useCallback(() => {
    setWechatEnquiry(null);
  }, []);

  const refreshSiteData = useCallback(async ({ silent = false, fresh = false } = {}) => {
    const shouldBypassEdgeCache = fresh || hasRecentAdminEdit();

    // Deduplicate concurrent non-fresh bootstrap requests (e.g. HomePage + SiteProvider mount)
    if (!shouldBypassEdgeCache && inflightPromiseRef.current) {
      return inflightPromiseRef.current;
    }

    if (!silent) setLoading(true);
    setError('');

    const requestPromise = (async () => {
      try {
        let freshQuery = 'fresh=1';
        if (shouldBypassEdgeCache) {
          try {
            const ver = window.localStorage.getItem('colombo-tours-data-version');
            if (ver && /^\d+$/.test(ver)) {
              freshQuery = `fresh=1&v=${ver}`;
            }
          } catch {
            // ignore
          }
        }
        const endpoint = shouldBypassEdgeCache
          ? `/api/bootstrap?${freshQuery}`
          : '/api/bootstrap';

        let data = null;
        if (!shouldBypassEdgeCache) {
          const preloaded = consumePreloadedBootstrapPromise();
          if (preloaded) {
            data = await preloaded;
          }
        }
        if (!data) {
          data = await apiFetch(endpoint, { retries: 1 });
        }

        const nextSettings = data.settings || DEFAULT_SETTINGS;
        const nextCategories = Array.isArray(data.categories)
          ? data.categories
          : [];
        const nextServices = Array.isArray(data.services) ? data.services : [];
        const nextVehicles = Array.isArray(data.vehicles) ? data.vehicles : [];

        setSettings(nextSettings);
        setCategories(nextCategories);
        setServices(nextServices);
        setVehicles(nextVehicles);
        writeCachedBootstrap({
          settings: nextSettings,
          categories: nextCategories,
          services: nextServices,
          vehicles: nextVehicles,
        });
        hasHydratedCacheRef.current = true;
        loadedRef.current = true;
        return data;
      } catch (err) {
        // Keep cached fleet visible without an intrusive error banner if background silent revalidation fails
        if (!silent || !hasHydratedCacheRef.current) {
          setError(err.message || 'Unable to load fleet details right now.');
        }
        return null;
      } finally {
        if (inflightPromiseRef.current === requestPromise) {
          inflightPromiseRef.current = null;
        }
        if (!silent) setLoading(false);
      }
    })();

    inflightPromiseRef.current = requestPromise;
    return requestPromise;
  }, []);

  const ensureSiteDataLoaded = useCallback(() => {
    if (loadedRef.current || inflightPromiseRef.current) return;
    refreshSiteData({ silent: hasHydratedCacheRef.current });
  }, [refreshSiteData]);

  useEffect(() => {
    if (isOnAdminPathname()) {
      setLoading(false);
      return;
    }
    ensureSiteDataLoaded();
  }, [ensureSiteDataLoaded]);

  // Keep open tabs synchronized if admin updates WhatsApp number or fleet in another tab
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'colombo-tours-data-version') {
        loadedRef.current = false;
        if (!isOnAdminPathname()) {
          refreshSiteData({ silent: true, fresh: true });
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshSiteData]);

  const notifyDataUpdated = useCallback(() => {
    const now = Date.now();
    clearCachedBootstrap();
    try {
      window.localStorage.setItem('colombo-tours-data-version', String(now));
      window.localStorage.setItem(FRESH_UNTIL_KEY, String(now + 70_000));
    } catch {
      // ignore
    }
    loadedRef.current = false;
    if (!isOnAdminPathname()) {
      return refreshSiteData({ silent: true, fresh: true });
    }
    return Promise.resolve();
  }, [refreshSiteData]);

  const value = useMemo(
    () => ({
      settings,
      setSettings,
      categories,
      services,
      vehicles,
      loading,
      error,
      refreshSiteData,
      ensureSiteDataLoaded,
      notifyDataUpdated,
      wechatEnquiry,
      openWeChatEnquiry,
      closeWeChatEnquiry,
    }),
    [
      settings,
      categories,
      services,
      vehicles,
      loading,
      error,
      refreshSiteData,
      ensureSiteDataLoaded,
      notifyDataUpdated,
      wechatEnquiry,
      openWeChatEnquiry,
      closeWeChatEnquiry,
    ]
  );

  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export function useSite() {
  const ctx = useContext(SiteContext);
  if (!ctx) {
    throw new Error('useSite must be used inside SiteProvider');
  }
  return ctx;
}

export function useOptionalSite() {
  return useContext(SiteContext);
}
