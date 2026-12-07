// Deterministic SVG football-shirt avatar — no images, no external service.
// Pick: color pair from COLORS[hash(userId) % 8], pattern from PATTERNS[hash(userId+'p') % 4].

type Pattern = 'plain' | 'halves' | 'stripes' | 'sash';

interface KitColors { main: string; accent: string }

const COLORS: KitColors[] = [
  { main: '#15803D', accent: '#FFFFFF' }, // green + white
  { main: '#1D4ED8', accent: '#FDE68A' }, // navy + amber
  { main: '#DC2626', accent: '#FFFFFF' }, // red + white
  { main: '#1E1B4B', accent: '#A5F3FC' }, // indigo + cyan
  { main: '#7C3AED', accent: '#FDE68A' }, // purple + amber
  { main: '#92400E', accent: '#FEF9C3' }, // brown + cream
  { main: '#0369A1', accent: '#BAE6FD' }, // sky blue + pale blue
  { main: '#064E3B', accent: '#FCD34D' }, // dark green + gold
];

const PATTERNS: Pattern[] = ['plain', 'halves', 'stripes', 'sash'];

function h32(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
  return h;
}

function getKit(userId: string): { colors: KitColors; pattern: Pattern } {
  return {
    colors: COLORS[h32(userId) % COLORS.length],
    pattern: PATTERNS[h32(userId + 'p') % PATTERNS.length],
  };
}

interface KitAvatarProps {
  userId: string;
  username: string;
  size?: number;
}

// Shirt geometry (40 × 40 viewBox)
const BODY   = 'M6 36 L8 18 L15 13 L20 20 L25 13 L32 18 L34 36 Z';
const L_SLV  = 'M8 18 L15 13 L11 6 L3 13 Z';
const R_SLV  = 'M32 18 L25 13 L29 6 L37 13 Z';
const COLLAR = 'M15 13 L20 20 L25 13 L23 12 L20 17 L17 12 Z';

export function KitAvatar({ userId, username, size = 36 }: KitAvatarProps) {
  const { colors, pattern } = getKit(userId);
  const initial = (username || '?').charAt(0).toUpperCase();
  // Safe ID: same userId always produces same clip ID; duplicates are fine (same shape).
  const uid = userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  const clipId = `kc-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none' }}
    >
      <defs>
        <clipPath id={clipId}>
          {/* Clip covers body + both sleeves as one filled region */}
          <path d={`${BODY} ${L_SLV} ${R_SLV}`} />
        </clipPath>
      </defs>

      {/* Base: entire shirt in main color */}
      <path d={BODY}  fill={colors.main} />
      <path d={L_SLV} fill={colors.main} />
      <path d={R_SLV} fill={colors.main} />

      {/* Accent pattern layer, clipped to shirt outline */}
      {pattern === 'halves' && (
        <rect x="20" y="0" width="20" height="40" fill={colors.accent} clipPath={`url(#${clipId})`} />
      )}
      {pattern === 'stripes' && (
        <g clipPath={`url(#${clipId})`}>
          <rect x="10" y="0" width="10" height="40" fill={colors.accent} />
          <rect x="30" y="0" width="10" height="40" fill={colors.accent} />
        </g>
      )}
      {pattern === 'sash' && (
        <polygon points="22,0 36,0 18,40 4,40" fill={colors.accent} clipPath={`url(#${clipId})`} />
      )}

      {/* Collar: narrow V in accent color */}
      <path d={COLLAR} fill={colors.accent} />

      {/* Initial — white with dark stroke so it reads on any pattern */}
      <text
        x="20"
        y="29"
        textAnchor="middle"
        dominantBaseline="middle"
        fill="#fff"
        stroke="rgba(0,0,0,0.28)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        style={{ fontSize: '14px', fontWeight: 800, fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif', paintOrder: 'stroke fill' } as React.CSSProperties}
      >
        {initial}
      </text>
    </svg>
  );
}
