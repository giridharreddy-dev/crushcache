import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const flames = require('../src/flames.js');

test('computeFlamesCore calculates deterministic FLAMES result for standard names', () => {
  const result = flames.computeFlamesCore('Sneha', 'Rahul');
  assert.equal(result.flameLetter, 'M');
  assert.equal(result.resultWord, 'Marriage');
  assert.equal(result.remainingCount, 6);
});

test('computeFlamesCore handles zero remaining letters (anagrams) without negative indexing', () => {
  const result = flames.computeFlamesCore('Amy', 'May');
  assert.equal(result.remainingCount, 0);
  assert.equal(result.flameLetter, 'L');
  assert.equal(result.resultWord, 'Love');
});

test('computeFlamesCore normalizes Latin diacritics before counting', () => {
  assert.equal(flames.cleanLetters('Zoé'), 'zoe');
  const result = flames.computeFlamesCore('Zoé', 'Leo');
  assert.equal(result.remainingCount, 2);
  assert.ok(flames.VALID_FLAME_CATEGORIES.has(result.resultWord));
});

test('getLovePercentage returns integer within 12..99 and 0 for empty/invalid inputs', () => {
  assert.equal(flames.getLovePercentage('', 'Rahul'), 0);
  assert.equal(flames.getLovePercentage('Sneha', '   '), 0);
  assert.equal(flames.getLovePercentage(null, 'Rahul'), 0);

  const score = flames.getLovePercentage('Sneha', 'Rahul');
  assert.equal(Number.isInteger(score), true);
  assert.ok(score >= 12 && score <= 99);
  assert.equal(score, flames.getLovePercentage('Sneha', 'Rahul'));
});

test('isValidName enforces 2..100 alphabetic characters and rejects unsafe inputs', () => {
  assert.equal(flames.isValidName('Sneha'), true);
  assert.equal(flames.isValidName('Mary Jane'), true);
  assert.equal(flames.isValidName('Zoé'), true);
  assert.equal(flames.isValidName('A'.repeat(100)), true);

  assert.equal(flames.isValidName('A'), false);
  assert.equal(flames.isValidName('   '), false);
  assert.equal(flames.isValidName('a '), false);
  assert.equal(flames.isValidName('A'.repeat(101)), false);
  assert.equal(flames.isValidName('Rahul123'), false);
  assert.equal(flames.isValidName('<script>alert(1)</script>'), false);
  assert.equal(flames.isValidName(12345), false);
});

test('getMessage and getPersonality cover score tiers', () => {
  for (const score of [98, 88, 75, 60, 45, 30, 15]) {
    assert.equal(typeof flames.getMessage(score), 'string');
    assert.ok(flames.getMessage(score).length > 0);
    assert.equal(typeof flames.getPersonality(score), 'string');
    assert.ok(flames.getPersonality(score).length > 0);
  }
});

test('formatWhatsAppShareUrl encodes text and drops non-http(s) URLs', () => {
  const safeUrl = flames.formatWhatsAppShareUrl(
    88,
    'Sneha',
    'Rahul',
    '🔥 SOULMATE VIBES 🔥',
    'https://crushcache.netlify.app/'
  );
  assert.ok(safeUrl.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(safeUrl).includes('https://crushcache.netlify.app/'));

  const strippedUrl = flames.formatWhatsAppShareUrl(
    88,
    'Sneha',
    'Rahul',
    '🔥 SOULMATE VIBES 🔥',
    'javascript:alert(1)'
  );
  assert.equal(decodeURIComponent(strippedUrl).includes('javascript:'), false);
});
