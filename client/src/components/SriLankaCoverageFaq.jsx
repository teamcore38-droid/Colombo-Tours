import {
  ChevronDown,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
} from 'lucide-react';
import { resolveApiUrl } from '../lib/api';
import { optimizeCloudinaryDeliveryUrl } from '../lib/imageOptimize';

export const SRI_LANKA_DESTINATIONS = [
  { label: 'Colombo', queryValue: 'Colombo City' },
  {
    label: 'Bandaranaike Airport (BIA / CMB)',
    queryValue: 'Bandaranaike International Airport (CMB)',
  },
  { label: 'Negombo', queryValue: 'Negombo' },
  { label: 'Kandy', queryValue: 'Kandy' },
  { label: 'Galle & South Coast', queryValue: 'Galle & Unawatuna' },
  { label: 'Bentota', queryValue: 'Bentota' },
  { label: 'Ella', queryValue: 'Ella' },
  { label: 'Sigiriya', queryValue: 'Sigiriya / Cultural Triangle' },
  { label: 'Nuwara Eliya', queryValue: 'Nuwara Eliya' },
  { label: 'Yala', queryValue: 'Yala' },
];

export function buildFactualFaqs(settings = {}) {
  const companyName = settings.companyName || 'Colombo Tours';
  const openingHours = settings.openingHours || 'Open 24/7';
  const phoneDisplay = settings.whatsappDisplay || '+94 71 664 4663';

  return [
    {
      question: `How do I rent a vehicle in Sri Lanka with ${companyName}?`,
      answer: `Browse our available cars, SUVs, vans, and wedding vehicles on this page, select the vehicle you prefer, and tap WhatsApp, Telegram, or WeChat. Your chosen vehicle name, link, and optional pickup dates are pre-filled so our team can confirm availability and tailored rates directly.`,
    },
    {
      question:
        'Do you provide 24/7 Bandaranaike International Airport (BIA / CMB) pickups?',
      answer: `Yes. ${companyName} operates ${openingHours} for meet-and-greet airport transfers from Bandaranaike International Airport (Katunayake / CMB) to Colombo, Negombo, Kandy, Galle, Bentota, and hotels island-wide.`,
    },
    {
      question:
        'Are vehicles available with an English-speaking chauffeur or self-drive?',
      answer:
        'We offer chauffeur-driven luxury sedans, SUVs, wedding cars, and passenger vans across Sri Lanka, with self-drive enquiries available on eligible vehicles. Check each vehicle’s specifications or mention your preference in Quick Enquiry.',
    },
    {
      question: 'Which cities and regions in Sri Lanka do you cover?',
      answer:
        'We serve Colombo and island-wide destinations across Sri Lanka, including Bandaranaike International Airport (BIA / CMB), Negombo, Kandy, Galle, Bentota, Ella, Sigiriya, Nuwara Eliya, and Yala.',
    },
    {
      question: `What are ${companyName}’s operating hours and contact number?`,
      answer: `${companyName} is ${openingHours}. You can reach us directly by phone, WhatsApp, or Telegram on ${phoneDisplay}, or via WeChat using the booking buttons on this website.`,
    },
  ];
}

export function SriLankaCoverageFaq({ settings = {}, onSelectLocation }) {
  const faqs = buildFactualFaqs(settings);
  const openingHours = settings.openingHours || 'Open 24/7';
  const phoneDigits = settings.whatsappNumber || '';
  const phoneDisplay = settings.whatsappDisplay || '';
  const businessAddress = String(settings.businessAddress || '').trim();
  const googleMapsUrl = String(settings.googleMapsUrl || '').trim();
  const companyPhotos = Array.isArray(settings.companyPhotos)
    ? settings.companyPhotos.filter((p) => p?.url)
    : [];

  return (
    <section
      id="sri-lanka-rental-info"
      aria-labelledby="sri-lanka-coverage-heading"
      className="mt-12 sm:mt-16 space-y-8"
    >
      {/* Sri Lanka Service Coverage & 24/7 Contact Strip */}
      <div className="card-luxury rounded-2xl p-5 sm:p-7">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-8 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold-accent)]">
              Island-Wide Vehicle Hire · Sri Lanka
            </p>
            <h2
              id="sri-lanka-coverage-heading"
              className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]"
            >
              Rent a Vehicle Anywhere in Colombo &amp; Across Sri Lanka
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
              Whether you need a chauffeur-driven luxury sedan in Colombo, a 4x4
              SUV for hill-country tours, a spacious van for family travel, a
              wedding car, or a direct Bandaranaike International Airport (BIA)
              transfer, select a pickup area below to pre-fill your enquiry.
            </p>

            <div
              className="flex flex-wrap gap-2 pt-1"
              aria-label="Sri Lanka pickup locations"
            >
              {SRI_LANKA_DESTINATIONS.map((dest) => (
                <button
                  key={dest.label}
                  type="button"
                  onClick={() => onSelectLocation?.(dest.queryValue)}
                  className="pill-gold-outline inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <MapPin
                    className="h-3.5 w-3.5 shrink-0 text-[var(--gold-accent)]"
                    aria-hidden="true"
                  />
                  <span>{dest.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-card-elevated)] p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Direct 24/7 Booking Desk
            </h3>

            <div className="space-y-2.5 text-xs sm:text-sm text-[var(--text-secondary)]">
              <p className="flex items-start gap-2.5">
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold-accent)]"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">
                    {openingHours}
                  </strong>{' '}
                  — Day &amp; night airport pickups and island-wide support
                </span>
              </p>

              <p className="flex items-start gap-2.5">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold-accent)]"
                  aria-hidden="true"
                />
                <span>
                  {businessAddress || 'Colombo & Island-Wide, Sri Lanka'}
                </span>
              </p>

              {phoneDigits && phoneDisplay ? (
                <p className="flex items-center gap-2.5">
                  <Phone
                    className="h-4 w-4 shrink-0 text-[var(--gold-accent)]"
                    aria-hidden="true"
                  />
                  <a
                    href={`tel:+${phoneDigits}`}
                    className="font-semibold text-[var(--text-primary)] hover:text-[var(--gold-accent)] transition-colors"
                  >
                    {phoneDisplay}
                  </a>
                </p>
              ) : null}

              {googleMapsUrl ? (
                <div className="pt-1">
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pill-gold-outline inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium"
                  >
                    <ExternalLink
                      className="h-3.5 w-3.5 text-[var(--gold-accent)]"
                      aria-hidden="true"
                    />
                    <span>Open Location in Google Maps</span>
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Optional Real Company Photo Gallery (renders ONLY when staff uploads company photos in Admin) */}
      {companyPhotos.length > 0 ? (
        <div
          aria-labelledby="company-gallery-heading"
          className="space-y-4"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold-accent)]">
              Colombo Tours · Sri Lanka
            </p>
            <h2
              id="company-gallery-heading"
              className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]"
            >
              Our Company &amp; Operations
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {companyPhotos.map((photo, idx) => (
              <figure
                key={`${photo.url}-${idx}`}
                className="card-luxury overflow-hidden rounded-2xl"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-[#121216]">
                  <img
                    src={optimizeCloudinaryDeliveryUrl(
                      resolveApiUrl(photo.url),
                      640
                    )}
                    alt={
                      photo.alt ||
                      `${settings.companyName || 'Colombo Tours'} Sri Lanka vehicle rental photo ${idx + 1}`
                    }
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                {photo.alt ? (
                  <figcaption className="px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                    {photo.alt}
                  </figcaption>
                ) : null}
              </figure>
            ))}
          </div>
        </div>
      ) : null}

      {/* Factual FAQ Accordion */}
      <div aria-labelledby="faq-heading" className="space-y-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold-accent)]">
            Helpful Rental Information
          </p>
          <h2
            id="faq-heading"
            className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]"
          >
            Frequently Asked Questions
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {faqs.map((faq) => (
            <details
              key={faq.question}
              className="card-luxury group rounded-2xl p-4 sm:p-5"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[var(--text-primary)]">
                <span>{faq.question}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-[var(--gold-accent)] transition-transform duration-200 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
