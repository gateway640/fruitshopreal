import Image from "next/image";

interface BrandLogoProps {
  src?: string | null;
  alt?: string;
  size?: number;
  className?: string;
  priority?: boolean;
}

/**
 * Shared Sip n Smile brand emblem.
 * Uses the cropped transparent `/logo.png` by default and respects any custom
 * `logo_url` configured in Shop Settings.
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
