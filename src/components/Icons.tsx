import type { ReactNode, SVGProps } from 'react';

const paths: Record<string, ReactNode> = {
  today: (
    <>
      <path d="M3.5 19h17" />
      <path d="M7 19a5 5 0 0 1 10 0" />
      <path d="M12 4.5v2.2M5.4 8l1.5 1.5M18.6 8L17.1 9.5M2.8 14.5h1.7M19.5 14.5h1.7" />
    </>
  ),
  contract: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2.6" />
      <path d="M8.8 8.4h6.4M8.8 12h6.4M8.8 15.6h3.4" />
      <circle cx="15.7" cy="16.4" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  insights: (
    <>
      <path d="M4 20h16" />
      <path d="M7.2 20v-5.4M12 20V8.6M16.8 20v-8.2M21 20V4.6" opacity="0" />
      <path d="M7.2 20v-5.4M12 20V8.6M16.8 20v-8.2" />
    </>
  ),
  keeper: (
    <>
      <path d="M4 6.6A2.6 2.6 0 0 1 6.6 4h10.8A2.6 2.6 0 0 1 20 6.6v7.2a2.6 2.6 0 0 1-2.6 2.6H10l-4.4 3.4V16.2h-1A.6.6 0 0 1 4 15.6z" />
      <path d="M8.6 9.6h6.8M8.6 12.6h4.4" />
    </>
  ),
  play: <path d="M7.6 5.1l11 6.9-11 6.9z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="7" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowLeft: <path d="M19 12H5M11 18l-6-6 6-6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.6l4.4 4.4L19 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: <path d="M4.5 7h15M9.5 7V5h5v2M6.6 7l.8 12h9.2l.8-12M10 11v4.6M14 11v4.6" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.6" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      <circle cx="12" cy="15.4" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.6" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.7-1.5" />
      <circle cx="12" cy="15.4" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  moon: <path d="M20 14.4A8.1 8.1 0 0 1 9.6 4 8.2 8.2 0 1 0 20 14.4z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.2v5l3.1 1.9" />
    </>
  ),
  rain: (
    <>
      <path d="M7 15.4a4 4 0 0 1 .6-7.9A5.4 5.4 0 0 1 17.8 9a3.3 3.3 0 0 1 .2 6.4" />
      <path d="M8.5 18l-.7 2M12.4 18l-.7 2M16.3 18l-.7 2" />
    </>
  ),
  space: (
    <>
      <circle cx="12" cy="12" r="2.1" />
      <ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(-24 12 12)" />
      <circle cx="18.6" cy="6.8" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  ember: (
    <>
      <path d="M12 3.4c2.6 3 4.8 5.4 4.8 8.9a4.8 4.8 0 0 1-9.6 0c0-1.5.7-2.8 1.6-3.9.4 1.3 1 2.1 1.7 2.5.2-2.5.6-5 1.5-7.5z" />
      <path d="M12 19.2a2.2 2.2 0 0 1-2.2-2.2c0-1.2 1.1-1.9 2.2-3.4 1.1 1.5 2.2 2.2 2.2 3.4a2.2 2.2 0 0 1-2.2 2.2z" />
    </>
  ),
  mute: (
    <>
      <path d="M4.5 9.6h3l4-3.5v11.8l-4-3.5h-3z" />
      <path d="M15.6 9.6l4.4 5M20 9.6l-4.4 5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 2.7v5.4c0 4.4-2.9 7.7-7 9.4-4.1-1.7-7-5-7-9.4V5.7z" />
      <path d="M9 11.8l2.2 2.2 4-4.2" />
    </>
  ),
  key: (
    <>
      <circle cx="8.2" cy="15.2" r="4" />
      <path d="M11.2 12.2l8.4-8.4M16.8 6.6l2.6 2.6M14.2 9.2l2 2" />
    </>
  ),
  pencil: (
    <>
      <path d="M4.5 19.5l1-4.2L16.2 4.6a1.8 1.8 0 0 1 2.5 0l.7.7a1.8 1.8 0 0 1 0 2.5L8.7 18.5z" />
      <path d="M14.5 6.3l3.2 3.2" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4l9 15.6H3z" />
      <path d="M12 10.2v4.2" />
      <circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  leaf: (
    <>
      <path d="M5 19c0-8 5-13 14-13 0 9-5 13-11 13-1.5 0-3-.4-3 0z" />
      <path d="M5 19c3-4 7-7 11-8.5" />
    </>
  ),
  refresh: <path d="M20 11a8 8 0 0 0-14.6-4.2L4 9M4 4v5h5M4 13a8 8 0 0 0 14.6 4.2L20 15M20 20v-5h-5" />,
  chevronRight: <path d="M9 5l7 7-7 7" />,
  sparkle: (
    <>
      <path d="M12 3.5l1.9 5.4 5.6 1.9-5.6 1.9L12 18.2l-1.9-5.5-5.6-1.9 5.6-1.9z" />
    </>
  ),
  book: (
    <>
      <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5z" />
      <path d="M5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5M9 7.5h6M9 11h4" />
    </>
  ),
  send: <path d="M5 12l14-7-5.2 14-2.6-5.8z" />,
  heartbeat: (
    <>
      <path d="M3.5 12.5h4l2-4.5 3.4 9 2.6-6 1.4 1.5h4.6" />
    </>
  ),
};

export type IconName = keyof typeof paths;

export function Icon({
  name,
  size = 20,
  strokeWidth = 1.6,
  ...rest
}: { name: IconName; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paths[name]}
    </svg>
  );
}
