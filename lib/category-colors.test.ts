import { describe, it, expect } from 'vitest';
import { getCategoryTheme, getCategoryHex, getCategoryBadgeClasses } from './category-colors';

describe('category-colors', () => {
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
    expect(new Set(ids).size).toBe(categories.length);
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
    const samples = ['Artificial Intelligence', 'Technology', 'Science', 'Arts', 'Quantum', 'Random Topic XYZ'];
    for (const sample of samples) {
      expect(getCategoryBadgeClasses(sample)).not.toMatch(/purple|violet|indigo|fuchsia/);
      expect(getCategoryHex(sample)).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
