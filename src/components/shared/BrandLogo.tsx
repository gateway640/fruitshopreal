import Image from "next/image";

interface BrandLogoProps {
  src?: string | null;
  alt?: string;
  size?: number;
  className?: string;
  priority?: boolean;
}

/**
 * Shared Sip n Smile square cup emblem.
 * Uses `/logo.png` (extracted from the uploaded Sip n' Smile banner) by default
 * and respects any custom `logo_url` configured in Shop Settings.
 */
export function BrandLogo({
  src,
  alt = "Sip n Smile logo",
  size = 44,
  className = "",
  priority = false,
}: BrandLogoProps) {
  const safeSrc = src && src.trim() ? src.trim() : "/logo.png";

  return (
    <Image
      src={safeSrc}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      priority={priority}
      className={`shrink-0 object-contain select-none ${className}`}
    />
  );
}

interface BrandBannerProps {
  alt?: string;
  className?: string;
  priority?: boolean;
}

/**
 * Full wide Sip n' Smile wordmark banner (`/logo-banner.png`, ratio ~1024x209).
 */
export function BrandBanner({
  alt = "Sip n' Smile — Pure Goodness In Every Sip",
  className = "",
  priority = false,
}: BrandBannerProps) {
  return (
    <Image
      src="/logo-banner.png"
      alt={alt}
      width={1024}
      height={209}
      unoptimized
      priority={priority}
      className={`h-auto w-full object-contain select-none ${className}`}
    />
  );
}
