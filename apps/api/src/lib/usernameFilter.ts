/**
 * Username content filter.
 *
 * Two-layer approach:
 *  1. obscenity's English dataset with its recommended transformers — handles
 *     leetspeak and character-substitution obfuscation for English slurs.
 *  2. A hand-maintained Italian blocklist checked as plain substrings after
 *     lowercasing. Italian-specific obfuscation is rare in this context.
 *
 * The filter only returns a boolean so callers never learn which word matched.
 */
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

// Common Italian insults and slurs.
const ITALIAN_BLOCKLIST: readonly string[] = [
  'cazzo', 'minchia', 'figa', 'fica',
  'stronzo', 'stronza',
  'puttana', 'troia',
  'bastardo', 'bastarda',
  'coglione', 'coglioni',
  'vaffanculo', 'fanculo', 'vaffan',
  'merda',
  'porco', 'porcodio', 'porcod',
  'negro', 'negra',
  'culattone',
  'frocio', 'froci',
  'ritardo',
];

/**
 * Returns true if the (already lowercased, normalized) username is free of
 * English and Italian slurs/insults, false if it should be blocked.
 */
export function isUsernameContentAllowed(username: string): boolean {
  if (matcher.hasMatch(username)) return false;
  if (ITALIAN_BLOCKLIST.some(word => username.includes(word))) return false;
  return true;
}
