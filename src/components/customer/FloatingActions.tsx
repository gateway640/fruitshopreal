import { MessageCircle, Star } from "lucide-react";

function InstagramGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

interface FloatingActionsProps {
  googleReviewUrl?: string | null;
  whatsappPhone?: string | null;
  instagramUrl?: string | null;
}

/**
 * Floating social stack positioned above the bottom bar on the right edge.
 * Any button without a configured URL in Settings is hidden automatically.
 * Google Review links never carry rewards or sticker incentives.
 */
export function FloatingActions({
  googleReviewUrl,
  whatsappPhone,
  instagramUrl,
}: FloatingActionsProps) {
  const cleanPhone = whatsappPhone ? whatsappPhone.replace(/\D/g, "") : "";
  const waHref = cleanPhone ? `https://wa.me/${cleanPhone}` : null;

  if (!googleReviewUrl && !waHref && !instagramUrl) {
    return null;
  }

  return (
    <aside
      aria-label="Quick contact and review links"
      className="fixed right-3 bottom-20 z-20 flex flex-col gap-2"
    >
      {googleReviewUrl && (
        <a
          href={googleReviewUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Leave a review on Google"
          title="Review us on Google"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-mango-dark shadow-lg ring-1 ring-berry-ink/10 transition hover:scale-105"
        >
          <Star className="h-5 w-5 fill-mango text-mango-dark" aria-hidden="true" />
        </a>
      )}
      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat on WhatsApp"
          title="Chat on WhatsApp"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-pos-primary text-white shadow-lg transition hover:scale-105"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
        </a>
      )}
      {instagramUrl && (
        <a
          href={instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Follow us on Instagram"
          title="Follow us on Instagram"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-watermelon text-white shadow-lg transition hover:scale-105"
        >
          <InstagramGlyph />
        </a>
      )}
    </aside>
  );
}
