import { Link } from 'react-router-dom';
import { useSite } from '../context/SiteContext';
import { BrandLogo } from './BrandLogo';
import { BookingChannelGroup } from './ChannelButtons';

export function Footer() {
  const { settings } = useSite();

  return (
    <footer className="mt-16 border-t border-[var(--border-gold)] bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-7xl px-4 pt-10 pb-44 sm:px-6 md:pb-12 lg:px-8">
        <div className="flex flex-col items-center justify-between gap-6 text-center md:flex-row md:text-left">
          <div className="flex flex-col items-center md:items-start">
            <BrandLogo variant="full" lazy className="h-20 sm:h-22" />
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-[var(--text-muted)]">
              Curated luxury car rentals, bridal vehicles, airport transfers,
              and chauffeur-driven tours across Sri Lanka.
            </p>
          </div>

          <div className="flex flex-col items-center gap-3 md:items-end">
            <BookingChannelGroup
              message={settings.supportGreeting}
              subjectLabel="General Concierge Support"
              whatsappNumber={settings.whatsappNumber}
              telegramHandle={settings.telegramHandle}
              wechatId={settings.wechatId}
              wechatQrUrl={settings.wechatQrUrl}
              size="sm"
              layout="row"
              whatsappTestId="footer-whatsapp-btn"
              telegramTestId="footer-telegram-btn"
              wechatTestId="footer-wechat-btn"
              className="justify-center md:justify-end"
            />

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[var(--text-muted)]">
              <Link
                to="/#fleet"
                className="hover:text-[var(--gold-accent)] transition-colors"
              >
                Fleet
              </Link>
              <Link
                to="/#services"
                className="hover:text-[var(--gold-accent)] transition-colors"
              >
                Services
              </Link>
              <Link
                to="/#quick-enquiry"
                className="hover:text-[var(--gold-accent)] transition-colors"
              >
                Quick Enquiry
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-8 border-t border-[var(--border-subtle)] pt-5 flex flex-col items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] sm:flex-row">
          <span>
            © {new Date().getFullYear()} {settings.companyName}. All rights
            reserved.
          </span>
          <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <span>
              {settings.businessAddress || 'Colombo, Sri Lanka'} ·{' '}
              {settings.openingHours || 'Open 24/7'}
            </span>
            {settings.whatsappNumber && settings.whatsappDisplay ? (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={`tel:+${settings.whatsappNumber}`}
                  className="hover:text-[var(--gold-accent)] transition-colors"
                >
                  {settings.whatsappDisplay}
                </a>
              </>
            ) : null}
            {settings.googleMapsUrl ? (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={settings.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--gold-accent)] transition-colors"
                >
                  Google Maps
                </a>
              </>
            ) : null}
          </span>
        </div>
      </div>
    </footer>
  );
}
