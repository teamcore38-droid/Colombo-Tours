import { useTheme } from '../context/ThemeContext';

export function BrandLogo({ variant = 'compact', lazy = false, className = '' }) {
  const { isDark } = useTheme();

  if (variant === 'full') {
    const webpSrc = isDark
      ? '/brand/colombo-tours-lockup-dark.webp'
      : '/brand/colombo-tours-lockup-light.webp';
    const pngSrc = isDark
      ? '/brand/colombo-tours-lockup-dark.png'
      : '/brand/colombo-tours-lockup-light.png';
    return (
      <picture className="inline-flex shrink-0">
        <source srcSet={webpSrc} type="image/webp" />
        <img
          src={pngSrc}
          alt="Colombo Tours — Built Trust in Excellence"
          loading={lazy ? 'lazy' : 'eager'}
          decoding="async"
          className={`h-24 w-auto object-contain select-none ${className}`}
          width="276"
          height="203"
        />
      </picture>
    );
  }

  const emblemWebpSrc = isDark
    ? '/brand/colombo-tours-emblem-dark.webp'
    : '/brand/colombo-tours-emblem-light.webp';
  const emblemPngSrc = isDark
    ? '/brand/colombo-tours-emblem-dark.png'
    : '/brand/colombo-tours-emblem-light.png';

  return (
    <span
      translate="no"
      className={`notranslate inline-flex items-center gap-2.5 select-none ${className}`}
    >
      <picture className="inline-flex shrink-0">
        <source srcSet={emblemWebpSrc} type="image/webp" />
        <img
          src={emblemPngSrc}
          alt="Colombo Tours logo"
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="h-9 w-auto object-contain shrink-0 sm:h-10"
          width="46"
          height="40"
        />
      </picture>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.05rem] sm:text-[1.15rem] font-semibold tracking-wide text-[var(--text-primary)]">
          Colombo
        </span>
        <span className="font-display text-[0.95rem] sm:text-[1.05rem] font-semibold tracking-wide text-[var(--gold-accent)] -mt-0.5">
          Tours
        </span>
      </span>
    </span>
  );
}
