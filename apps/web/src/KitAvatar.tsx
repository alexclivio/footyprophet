// Deterministic SVG football-shirt avatar — no images, no external service.
// If kitPrimary/kitSecondary/kitPattern/kitText are provided they override the
// auto-generated colours so the user's saved customisation is shown everywhere.
import { KIT_PALETTE, KIT_TEXT_OPTIONS, wcagContrast } from '@footyprophet/shared';

type Pattern = 'plain' | 'halves' | 'stripes' | 'sash';

interface KitColors { main: string; accent: string }

const AUTO_COLORS: KitColors[] = [
  { main: '#15803D', accent: '#FFFFFF' },
  { main: '#1D4ED8', accent: '#FDE68A' },
  { main: '#DC2626', accent: '#FFFFFF' },
  { main: '#1E1B4B', accent: '#A5F3FC' },
  { main: '#7C3AED', accent: '#FDE68A' },
  { main: '#92400E', accent: '#FEF9C3' },
  { main: '#0369A1', accent: '#BAE6FD' },
  { main: '#064E3B', accent: '#FCD34D' },
];

const AUTO_PATTERNS: Pattern[] = ['plain', 'halves', 'stripes', 'sash'];

function h32(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
  return h;
}

function getAutoKit(userId: string): { colors: KitColors; pattern: Pattern } {
  return {
    colors:  AUTO_COLORS[h32(userId)   % AUTO_COLORS.length],
    pattern: AUTO_PATTERNS[h32(userId + 'p') % AUTO_PATTERNS.length],
  };
}

/** Pick white or black for best contrast against a background. */
export function autoTextColor(bgHex: string): string {
  return wcagContrast('#FFFFFF', bgHex) >= wcagContrast('#0F172A', bgHex) ? '#FFFFFF' : '#0F172A';
}

export interface KitAvatarProps {
  userId: string;
  username: string;
  size?: number;
  /** Override kit fields from the user's saved customisation. */
  kitPrimary?:   string | null;
  kitSecondary?: string | null;
  kitPattern?:   string | null;
  kitText?:      string | null;
}

// Shirt geometry (40 × 40 viewBox)
const BODY   = 'M6 36 L8 18 L15 13 L20 20 L25 13 L32 18 L34 36 Z';
const L_SLV  = 'M8 18 L15 13 L11 6 L3 13 Z';
const R_SLV  = 'M32 18 L25 13 L29 6 L37 13 Z';
const COLLAR = 'M15 13 L20 20 L25 13 L23 12 L20 17 L17 12 Z';

export function KitAvatar({
  userId, username, size = 36,
  kitPrimary, kitSecondary, kitPattern, kitText,
}: KitAvatarProps) {
  const auto = getAutoKit(userId);

  const mainHex   = (kitPrimary   ? KIT_PALETTE[kitPrimary]   : null) ?? auto.colors.main;
  const accentHex = (kitSecondary ? KIT_PALETTE[kitSecondary] : null) ?? auto.colors.accent;
  const pattern   = (kitPattern as Pattern | null) ?? auto.pattern;

  // Resolve letter colour
  let letterFill: string;
  if (!kitText || kitText === 'auto') {
    letterFill = autoTextColor(mainHex);
  } else {
    letterFill = (KIT_TEXT_OPTIONS[kitText] as string | 'auto');
    if (letterFill === 'auto') letterFill = autoTextColor(mainHex);
  }

  // On patterned shirts draw a thin dark outline so the letter reads on both colours
  const hasPattern = pattern !== 'plain';
  const strokeColor   = 'rgba(0,0,0,0.30)';
  const strokeWidth   = hasPattern ? '3' : '2.5';

  const initial = (username || '?').charAt(0).toUpperCase();
  const uid     = userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const clipId  = `kc-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none', borderRadius: '50%', background: 'var(--chip)' } as React.CSSProperties}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={`${BODY} ${L_SLV} ${R_SLV}`} />
        </clipPath>
      </defs>

      {/* Base: entire shirt in primary colour */}
      <path d={BODY}  fill={mainHex} />
      <path d={L_SLV} fill={mainHex} />
      <path d={R_SLV} fill={mainHex} />

      {/* Accent pattern layer, clipped to shirt outline */}
      {pattern === 'halves' && (
        <rect x="20" y="0" width="20" height="40" fill={accentHex} clipPath={`url(#${clipId})`} />
      )}
      {pattern === 'stripes' && (
        // Body spans x=6–34 (28 px). Five equal 5.6 px stripes: P/S/P/S/P.
        // Base fill is primary; draw two secondary stripes over it.
        <g clipPath={`url(#${clipId})`}>
          <rect x="11.6" y="0" width="5.6" height="40" fill={accentHex} />
          <rect x="22.8" y="0" width="5.6" height="40" fill={accentHex} />
        </g>
      )}
      {pattern === 'sash' && (
        <polygon points="22,0 36,0 18,40 4,40" fill={accentHex} clipPath={`url(#${clipId})`} />
      )}

      {/* Collar in accent colour */}
      <path d={COLLAR} fill={accentHex} />

      {/* Shirt outline — delineates the shirt against matching-colour backgrounds */}
      <path d={BODY}  fill="none" stroke="var(--kit-outline)" strokeWidth="1" />
      <path d={L_SLV} fill="none" stroke="var(--kit-outline)" strokeWidth="1" />
      <path d={R_SLV} fill="none" stroke="var(--kit-outline)" strokeWidth="1" />

      {/* Initial */}
      <text
        x="20"
        y="29"
        textAnchor="middle"
        dominantBaseline="middle"
        fill={letterFill}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        style={{ fontSize: '14px', fontWeight: 800, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif', paintOrder: 'stroke fill' } as React.CSSProperties}
      >
        {initial}
      </text>
    </svg>
  );
}
