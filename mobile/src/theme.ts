// Brand colours and type scale. High contrast swaps to pure black/white with heavier lines.
export const BRAND = {
  blue: '#2448e0',
  ink: '#0d1636',
  paper: '#f6f7fb',
  orange: '#ff6a1f',
};

export const TEXT_SCALES = [1, 1.2, 1.45, 1.75];

export interface Theme {
  bg: string;
  card: string;
  ink: string;
  muted: string;
  line: string;
  lineWidth: number;
  accent: string; // primary action
  onAccent: string;
  showBg: string;
  showText: string;
  danger: string;
  scale: number;
  fs: (base: number) => number;
}

export function makeTheme(highContrast: boolean, sizeIndex: number): Theme {
  const scale = TEXT_SCALES[sizeIndex] ?? 1;
  const fs = (base: number) => Math.round(base * scale);
  if (highContrast) {
    return {
      bg: '#ffffff', card: '#ffffff', ink: '#000000', muted: '#000000', line: '#000000', lineWidth: 2,
      accent: '#000000', onAccent: '#ffffff', showBg: '#000000', showText: '#ffffff', danger: '#b00020',
      scale, fs,
    };
  }
  return {
    bg: BRAND.paper, card: '#ffffff', ink: BRAND.ink, muted: '#4a5370', line: '#dde1ee', lineWidth: 1,
    accent: BRAND.blue, onAccent: '#ffffff', showBg: BRAND.ink, showText: BRAND.orange, danger: '#c0262d',
    scale, fs,
  };
}
