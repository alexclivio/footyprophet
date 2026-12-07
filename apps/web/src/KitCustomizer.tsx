// Kit customisation section shown on the Account page.
// Live preview updates as the user changes options; Save persists to the API.
import { useState } from 'react';
import {
  KIT_PALETTE, KIT_PATTERNS, KIT_TEXT_OPTIONS, wcagContrast,
} from '@footyprophet/shared';
import type { MeResponse } from '@footyprophet/shared';
import { apiFetch } from './api';
import { KitAvatar, autoTextColor } from './KitAvatar';

type Pattern = typeof KIT_PATTERNS[number];

// ── Display labels ────────────────────────────────────────────────────────────

const PATTERN_LABELS: Record<Pattern, string> = {
  plain:   'Plain',
  stripes: 'Stripes',
  sash:    'Sash',
  halves:  'Halves',
};

const COLOR_LABELS: Record<string, string> = {
  black:        'Black',
  white:        'White',
  blue:         'Blue',
  'light-blue': 'Sky',
  red:          'Red',
  maroon:       'Maroon',
  yellow:       'Yellow',
  green:        'Green',
  purple:       'Purple',
  orange:       'Orange',
};

const TEXT_LABELS: Record<string, string> = {
  auto:  'Auto',
  white: 'White',
  black: 'Black',
  gold:  'Gold',
  red:   'Red',
  blue:  'Blue',
};

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  currentUser: MeResponse;
  onSaved: (updated: MeResponse) => void;
}

export default function KitCustomizer({ currentUser, onSaved }: Props) {
  const [pattern,   setPattern]   = useState<Pattern>((currentUser.kitPattern as Pattern | null) ?? 'plain');
  const [primary,   setPrimary]   = useState<string>(currentUser.kitPrimary   ?? 'green');
  const [secondary, setSecondary] = useState<string>(currentUser.kitSecondary ?? 'white');
  const [textColor, setTextColor] = useState<string>(currentUser.kitText      ?? 'auto');

  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  // Compute effective text hex for contrast check
  const primaryHex  = KIT_PALETTE[primary]!;
  const textHexRaw  = KIT_TEXT_OPTIONS[textColor];
  const effectiveTextHex = textHexRaw === 'auto' ? autoTextColor(primaryHex) : textHexRaw as string;

  const contrastRatio = wcagContrast(effectiveTextHex, primaryHex);
  const lowContrast   = textColor !== 'auto' && contrastRatio < 3;

  async function handleSave() {
    if (lowContrast) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await apiFetch<MeResponse>('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kitPattern: pattern,
          kitPrimary: primary,
          kitSecondary: secondary,
          kitText: textColor,
        }),
      });
      onSaved(updated);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await apiFetch<MeResponse>('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kitPattern: null,
          kitPrimary: null,
          kitSecondary: null,
          kitText: null,
        }),
      });
      onSaved(updated);
      // Reset local controls to defaults
      setPattern('plain');
      setPrimary('green');
      setSecondary('white');
      setTextColor('auto');
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="acc-card kit-card">
      <div className="acc-card__body">
        <h2 className="acc-section-title">Your kit</h2>

        {/* Live preview */}
        <div className="kit-preview">
          <KitAvatar
            userId={currentUser.id}
            username={currentUser.username ?? currentUser.email}
            size={72}
            kitPattern={pattern}
            kitPrimary={primary}
            kitSecondary={secondary}
            kitText={textColor}
          />
        </div>

        {/* Pattern */}
        <div className="kit-field">
          <span className="kit-field__label">Pattern</span>
          <div className="kit-pattern-row">
            {KIT_PATTERNS.map(p => (
              <button
                key={p}
                type="button"
                className={`kit-pattern-btn${pattern === p ? ' kit-pattern-btn--active' : ''}`}
                onClick={() => { setPattern(p); setSaved(false); }}
                aria-pressed={pattern === p}
              >
                {PATTERN_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        {/* Primary colour */}
        <div className="kit-field">
          <span className="kit-field__label">Primary</span>
          <div className="kit-swatch-row">
            {Object.entries(KIT_PALETTE).map(([name, hex]) => (
              <button
                key={name}
                type="button"
                className={`kit-swatch${primary === name ? ' kit-swatch--active' : ''}`}
                style={{ background: hex }}
                title={COLOR_LABELS[name]}
                aria-label={COLOR_LABELS[name]}
                aria-pressed={primary === name}
                onClick={() => { setPrimary(name); setSaved(false); }}
              />
            ))}
          </div>
        </div>

        {/* Secondary colour */}
        <div className="kit-field">
          <span className="kit-field__label">Secondary</span>
          <div className="kit-swatch-row">
            {Object.entries(KIT_PALETTE).map(([name, hex]) => (
              <button
                key={name}
                type="button"
                className={`kit-swatch${secondary === name ? ' kit-swatch--active' : ''}`}
                style={{ background: hex }}
                title={COLOR_LABELS[name]}
                aria-label={COLOR_LABELS[name]}
                aria-pressed={secondary === name}
                onClick={() => { setSecondary(name); setSaved(false); }}
              />
            ))}
          </div>
        </div>

        {/* Letter colour */}
        <div className="kit-field">
          <span className="kit-field__label">Letter</span>
          <div className="kit-text-row">
            {Object.keys(KIT_TEXT_OPTIONS).map(opt => (
              <button
                key={opt}
                type="button"
                className={`kit-text-btn${textColor === opt ? ' kit-text-btn--active' : ''}`}
                onClick={() => { setTextColor(opt); setSaved(false); }}
                aria-pressed={textColor === opt}
              >
                {TEXT_LABELS[opt]}
              </button>
            ))}
          </div>
        </div>

        {/* Contrast warning */}
        {lowContrast && (
          <p className="kit-contrast-warn">
            {TEXT_LABELS[textColor]} on {COLOR_LABELS[primary]} only has {contrastRatio.toFixed(1)}:1 contrast — too hard to read (minimum 3:1). Try Auto or choose a different letter colour.
          </p>
        )}

        {error && <p className="acc-error">{error}</p>}
        {saved && !error && <p className="acc-success">Kit saved.</p>}

        <div className="kit-actions">
          <button
            type="button"
            className="acc-btn acc-btn--primary"
            onClick={handleSave}
            disabled={saving || lowContrast}
          >
            {saving ? 'Saving…' : 'Save kit'}
          </button>
          <button
            type="button"
            className="acc-btn acc-btn--secondary"
            onClick={handleReset}
            disabled={saving}
          >
            Reset to random
          </button>
        </div>
      </div>
    </section>
  );
}
