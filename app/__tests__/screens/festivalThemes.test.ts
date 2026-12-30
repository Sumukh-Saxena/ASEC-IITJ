import { resolveTheme, themeRegistry, validateTheme } from '../../src/theme/tokens';
import { statusTone } from '../../src/theme/status';

function luminance(hex: string): number {
  const components = hex.slice(1).match(/.{2}/g) ?? [];
  const [red, green, blue] = components.map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground: string, background: string): number {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

describe('bundled festival appearance', () => {
  it('validates every preset and keeps the supplied palettes', () => {
    expect(Object.values(themeRegistry).every(validateTheme)).toBe(true);
    expect(resolveTheme('isekai-shift').colors.primary).toBe('#A78BFA');
    expect(resolveTheme('asec-classic').colors.primary).toBe('#1d4ed8');
    expect(resolveTheme('circuit').colors.primary).toBe('#0B6E69');
  });

  it('rejects an unsupported schema, missing tokens and unsafe values', () => {
    const classic = resolveTheme('asec-classic');
    expect(validateTheme({ ...classic, schemaVersion: 2 })).toBe(false);
    expect(validateTheme({ ...classic, colors: {} })).toBe(false);
    expect(validateTheme({ ...classic, colors: { ...classic.colors, primary: 'url(example)' } })).toBe(false);
    expect(resolveTheme('unregistered')).toBe(classic);
  });

  it.each(Object.values(themeRegistry))('keeps body, action, and status text readable in $name', (theme) => {
    const colors = theme.colors;
    const pairs = [
      [colors.textPrimary, colors.surface], [colors.textMuted, colors.surfaceMuted],
      [colors.onPrimary, colors.primary], [colors.onDanger, colors.destructive],
      ...(['pending', 'stale', 'approved', 'in_progress'] as const).map((kind) => {
        const tone = statusTone(kind, theme);
        return [tone.color, tone.backgroundColor];
      }),
    ];
    for (const [foreground, background] of pairs) expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });
});
