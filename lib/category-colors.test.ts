import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  CATEGORY_THEMES,
  getCategoryTheme,
  getCategoryHex,
  getCategoryBadgeClasses,
} from './category-colors';

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const [hi, lo] = [relativeLuminance(hexA), relativeLuminance(hexB)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const TAILWIND_COLORS: Record<string, Record<string, string>> = {
  teal: { '50': '#f0fdfa', '100': '#ccfbf1', '700': '#0f766e', '800': '#115e59' },
  blue: { '50': '#eff6ff', '100': '#dbeafe', '700': '#1d4ed8', '800': '#1e40af' },
  sky: { '50': '#f0f9ff', '100': '#e0f2fe', '700': '#0369a1', '800': '#075985' },
  cyan: { '50': '#ecfeff', '100': '#cffafe', '700': '#0e7490', '800': '#155e75' },
  emerald: { '50': '#ecfdf5', '100': '#d1fae5', '700': '#047857', '800': '#065f46' },
  green: { '50': '#f0fdf4', '100': '#dcfce7', '700': '#15803d', '800': '#166534' },
  lime: { '50': '#f7fee7', '100': '#ecfccb', '700': '#4d7c0f', '800': '#3f6212' },
  amber: { '50': '#fffbeb', '100': '#fef3c7', '700': '#b45309', '800': '#92400e' },
  yellow: { '50': '#fefce8', '100': '#fef9c3', '700': '#a16207', '800': '#854d0e' },
  orange: { '50': '#fff7ed', '100': '#ffedd5', '700': '#c2410c', '800': '#9a3412' },
  red: { '50': '#fef2f2', '100': '#fee2e2', '700': '#b91c1c', '800': '#991b1b' },
  rose: { '50': '#fff1f2', '100': '#ffe4e6', '700': '#be123c', '800': '#9f1239' },
  pink: { '50': '#fdf2f8', '100': '#fce7f3', '700': '#be185d', '800': '#9d174d' },
  slate: { '100': '#f1f5f9', '200': '#e2e8f0', '600': '#475569', '700': '#334155', '800': '#1e293b', '900': '#0f172a' },
};

function resolveToken(token: string): string {
  if (token === 'text-white') return '#ffffff';
  const match = token.match(/^(?:bg|text)-([a-z]+)-(\d+)$/);
  if (!match) throw new Error(`Unrecognized token: ${token}`);
  const hex = TAILWIND_COLORS[match[1]]?.[match[2]];
  if (!hex) throw new Error(`Missing Tailwind hex for: ${token}`);
  return hex;
}

describe('category-colors', () => {
  it('is scanned by Tailwind content config so active classes are never purged', () => {
    const configPath = path.resolve(process.cwd(), 'tailwind.config.ts');
    const configSource = fs.readFileSync(configPath, 'utf8');
    expect(configSource).toMatch(/\.\/lib\/\*\*\/\*\.\{[^}]*ts[^}]*\}/);
  });

  it('meets WCAG AA (>= 4.5:1) contrast for every theme in inactive, hover, count, and active states', () => {
    for (const [id, theme] of Object.entries(CATEGORY_THEMES)) {
      const badgeBg = theme.badge.match(/\bbg-[a-z]+-\d+\b/)?.[0];
      const badgeFg = theme.badge.match(/\btext-[a-z]+-\d+\b/)?.[0];
      const badgeHoverBg = theme.badge.match(/hover:(bg-[a-z]+-\d+)/)?.[1];
      const activeBg = theme.active.match(/\bbg-[a-z]+-\d+\b/)?.[0];
      const activeFg = theme.active.match(/\btext-(?:white|[a-z]+-\d+)\b/)?.[0];
      const activeHoverBg = theme.active.match(/hover:(bg-[a-z]+-\d+)/)?.[1];
      const countFg = theme.count.match(/\btext-[a-z]+-\d+\b/)?.[0];

      expect(badgeBg, `${id} badge bg`).toBeTruthy();
      expect(badgeFg, `${id} badge fg`).toBeTruthy();
      expect(badgeHoverBg, `${id} badge hover bg`).toBeTruthy();
      expect(activeBg, `${id} active bg`).toBeTruthy();
      expect(activeFg, `${id} active fg`).toBeTruthy();
      expect(activeHoverBg, `${id} active hover bg`).toBeTruthy();
      expect(countFg, `${id} count fg`).toBeTruthy();

      expect(contrastRatio(resolveToken(badgeFg!), resolveToken(badgeBg!)), `${id} inactive`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(resolveToken(badgeFg!), resolveToken(badgeHoverBg!)), `${id} inactive hover`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(resolveToken(countFg!), resolveToken(badgeBg!)), `${id} count`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(resolveToken(activeFg!), resolveToken(activeBg!)), `${id} active`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(resolveToken(activeFg!), resolveToken(activeHoverBg!)), `${id} active hover`).toBeGreaterThanOrEqual(4.5);
      if (id === 'slate') {
        expect(theme.hex.toLowerCase(), 'slate neutral hex').toBe('#64748b');
      } else {
        expect(resolveToken(activeBg!).toLowerCase(), `${id} hex matches active bg`).toBe(theme.hex.toLowerCase());
      }
    }
  });

  it('assigns distinct colors to every category shown in the Knowledge Base', () => {
    const categories = [
      'Artificial Intelligence',
      'Technology',
      'Technology & Surveillance',
      'Technology & Science',
      'Emerging Technology',
      'Arts',
      'Education',
      'Science',
      'Politics',
      'Business',
      'Health',
      'Environment',
      'Sports',
    ];

    const ids = categories.map((c) => getCategoryTheme(c).id);
    const hexes = categories.map((c) => getCategoryHex(c));
    expect(new Set(ids).size).toBe(categories.length);
    expect(new Set(hexes).size).toBe(categories.length);
  });

  it('matches qualifier keywords case-insensitively before generic technology', () => {
    expect(getCategoryTheme('Cyber Security & Tech').id).toBe('red');
    expect(getCategoryTheme('Quantum Computing & Tech').id).toBe('cyan');
    expect(getCategoryTheme('AI Agents').id).toBe('teal');
    expect(getCategoryTheme('FinTech Startups').id).toBe('emerald');
  });

  it('falls back to slate only for neutral/empty categories and hashes unknown ones deterministically', () => {
    expect(getCategoryTheme('').id).toBe('slate');
    expect(getCategoryTheme('General').id).toBe('slate');
    expect(getCategoryTheme('Other').id).toBe('slate');
    expect(getCategoryTheme('Uncategorized').id).toBe('slate');

    const first = getCategoryTheme('Macroeconomics & Trade');
    const second = getCategoryTheme('Macroeconomics & Trade');
    expect(first).toEqual(second);
    expect(first.id).not.toBe('slate');
  });

  it('never uses purple, violet, or indigo classes', () => {
    for (const theme of Object.values(CATEGORY_THEMES)) {
      const combined = `${theme.badge} ${theme.active} ${theme.count}`;
      expect(combined).not.toMatch(/purple|violet|indigo|fuchsia/);
      expect(getCategoryBadgeClasses(theme.id)).not.toMatch(/purple|violet|indigo|fuchsia/);
    }
  });
});
