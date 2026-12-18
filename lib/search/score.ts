/**
 * Lead score 0–100 with human-readable reasons (shown on the lead page).
 */
import { CATEGORIES } from '../constants';
import { OWNER_FREE } from './emails';

export type ScoreInput = {
  email?: string | null;
  website?: string | null;
  phone?: string | null;
  category?: string | null;
  /** true = we fetched the homepage and found no careers/jobs link; null = unknown. */
  noCareersPage?: boolean | null;
};

export function scoreLead(i: ScoreInput): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];
  if (i.email) {
    score += 35;
    reasons.push('Email address found (+35)');
  }
  if (i.website) {
    score += 10;
    reasons.push('Has a website (+10)');
  }
  if (i.phone) {
    score += 5;
    reasons.push('Phone number listed (+5)');
  }
  const cat = i.category ? CATEGORIES[i.category] : undefined;
  if (cat) {
    score += cat.weight * 3;
    reasons.push(`Good fit: ${cat.label} (+${cat.weight * 3})`);
  }
  if (i.email && OWNER_FREE.test(i.email)) {
    score += 5;
    reasons.push('Owner-style personal email (+5)');
  }
  if (i.noCareersPage === true) {
    score += 10;
    reasons.push('No careers page — likely small team (+10)');
  }
  return { score: Math.min(100, score), reasons };
}
