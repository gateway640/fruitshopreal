import type { SVGProps } from "react";

export type FruitKind = "mango" | "orange" | "watermelon" | "pineapple" | "strawberry";

export function MangoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path
        d="M37 15c2-6 8-10 14-9-2 6-8 10-14 9Z"
        fill="#7CC243"
        stroke="#2B1B3D"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M34 14c-1-3-1-6 1-8"
        stroke="#5B2A86"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M44 21c9 9 8 27-5 34-12 6-26 0-26-13 0-10 8-15 15-21 5-4 11-5 16 0Z"
        fill="#FFB300"
        stroke="#2B1B3D"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M20 38c1-5 5-9 10-12"
        stroke="#FFF8EC"
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="38" cy="40" r="3" fill="#FF4D6D" opacity="0.5" />
    </svg>
  );
}

export function OrangeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path
        d="M32 13c2-6 8-9 13-7-2 5-7 8-13 7Z"
        fill="#7CC243"
        stroke="#2B1B3D"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <circle
        cx="32"
        cy="35"
        r="20"
        fill="#FF9F1C"
        stroke="#2B1B3D"
        strokeWidth="2.5"
      />
      <circle cx="24" cy="27" r="4" fill="#FFF8EC" opacity="0.55" />
      <circle cx="40" cy="39" r="1.8" fill="#D96B00" />
      <circle cx="35" cy="45" r="1.6" fill="#D96B00" />
      <circle cx="42" cy="31" r="1.5" fill="#D96B00" />
    </svg>
  );
}

export function WatermelonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path
        d="M10 28c0 14 10 25 22 25s22-11 22-25H10Z"
        fill="#7CC243"
        stroke="#2B1B3D"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M15 28c0 10 7.5 19 17 19s17-9 17-19H15Z"
        fill="#FFF8EC"
      />
      <path
        d="M18 28c0 8.5 6 15.5 14 15.5s14-7 14-15.5H18Z"
        fill="#FF4D6D"
      />
      <circle cx="25" cy="33" r="1.9" fill="#2B1B3D" />
      <circle cx="32" cy="36" r="1.9" fill="#2B1B3D" />
      <circle cx="39" cy="33" r="1.9" fill="#2B1B3D" />
    </svg>
  );
}

export function PineappleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path
        d="M32 6l4 13 8-8-2 11 8-2-10 8H24l-10-8 8 2-2-11 8 8 4-13Z"
        fill="#7CC243"
        stroke="#2B1B3D"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <ellipse
        cx="32"
        cy="40"
        rx="14"
        ry="16"
        fill="#FFB300"
        stroke="#2B1B3D"
        strokeWidth="2.5"
      />
      <path
        d="M23 32l18 16M41 32L23 48M20 40h24"
        stroke="#C98200"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <ellipse cx="26" cy="34" rx="2.5" ry="4" fill="#FFF8EC" opacity="0.55" />
    </svg>
  );
}

export function StrawberryIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <path
        d="M32 18c-8-4-14-3-16 1 5 2 9 3 16 1Zm0 0c8-4 14-3 16 1-5 2-9 3-16 1Zm0 0c-2-5 0-9 3-11 1 4 0 8-3 11Z"
        fill="#7CC243"
        stroke="#2B1B3D"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <path
        d="M17 24c0-5 7-7 15-7s15 2 15 7c0 13-9 29-15 29s-15-16-15-29Z"
        fill="#FF4D6D"
        stroke="#2B1B3D"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <circle cx="25" cy="29" r="1.6" fill="#FFF8EC" />
      <circle cx="32" cy="31" r="1.6" fill="#FFF8EC" />
      <circle cx="39" cy="29" r="1.6" fill="#FFF8EC" />
      <circle cx="28" cy="38" r="1.6" fill="#FFF8EC" />
      <circle cx="36" cy="38" r="1.6" fill="#FFF8EC" />
      <circle cx="32" cy="45" r="1.6" fill="#FFF8EC" />
    </svg>
  );
}

export function FruitIcon({ kind, ...props }: { kind: FruitKind } & SVGProps<SVGSVGElement>) {
  switch (kind) {
    case "mango":
      return <MangoIcon {...props} />;
    case "orange":
      return <OrangeIcon {...props} />;
    case "watermelon":
      return <WatermelonIcon {...props} />;
    case "pineapple":
      return <PineappleIcon {...props} />;
    case "strawberry":
      return <StrawberryIcon {...props} />;
  }
}

export const FRUIT_ORDER: readonly FruitKind[] = [
  "mango",
  "orange",
  "watermelon",
  "pineapple",
  "strawberry",
];
