(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CrushCacheFlames = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FLAME_MEANINGS = Object.freeze({
    F: 'Friendship',
    L: 'Love',
    A: 'Affection',
    M: 'Marriage',
    E: 'Enemy',
    S: 'Sibling',
  });

  const VALID_FLAME_CATEGORIES = Object.freeze(
    new Set([...Object.values(FLAME_MEANINGS), 'Mystic Bond'])
  );

  const NAME_REGEX = /^[a-zA-Z\u00C0-\u00FF\s]{2,100}$/;

  function cleanLetters(name) {
    if (typeof name !== 'string') return '';
    return name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z]/g, '');
  }

  function isValidName(name) {
    if (typeof name !== 'string') return false;
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 100) return false;
    if (!NAME_REGEX.test(trimmed)) return false;
    return cleanLetters(trimmed).length >= 2;
  }

  function computeFlamesCore(nameA, nameB) {
    const cleanA = cleanLetters(nameA);
    const cleanB = cleanLetters(nameB);
    const arrA = cleanA.split('');
    const arrB = cleanB.split('');

    for (let i = 0; i < arrA.length; i++) {
      const foundIndex = arrB.indexOf(arrA[i]);
      if (foundIndex !== -1) {
        arrA.splice(i, 1);
        arrB.splice(foundIndex, 1);
        i--;
      }
    }

    const totalRemaining = arrA.length + arrB.length;
    if (totalRemaining === 0) {
      return {
        resultWord: FLAME_MEANINGS.L,
        flameLetter: 'L',
        remainingCount: 0,
      };
    }

    const seq = ['F', 'L', 'A', 'M', 'E', 'S'];
    let pointer = 0;
    while (seq.length > 1) {
      pointer = (pointer + totalRemaining - 1) % seq.length;
      seq.splice(pointer, 1);
    }

    const finalLetter = seq[0];
    return {
      resultWord: FLAME_MEANINGS[finalLetter] || 'Mystic Bond',
      flameLetter: finalLetter,
      remainingCount: totalRemaining,
    };
  }

  function getLovePercentage(name1, name2) {
    if (typeof name1 !== 'string' || typeof name2 !== 'string') return 0;
    if (!name1.trim() || !name2.trim()) return 0;

    const { flameLetter, remainingCount } = computeFlamesCore(name1, name2);
    const baseMap = { F: 62, L: 88, A: 78, M: 96, E: 34, S: 54 };
    const basePercent = baseMap[flameLetter] || 70;
    const combined = (name1 + name2).toLowerCase().replace(/\s/g, '');

    let hash = 0;
    for (let i = 0; i < combined.length; i++) {
      hash = ((hash << 5) - hash) + combined.charCodeAt(i);
      hash |= 0;
    }

    const variation = Math.abs(hash % 19) - 9;
    const countMod = (remainingCount % 13) - 5;
    let finalPercent = basePercent + variation + countMod;
    finalPercent = Math.min(99, Math.max(12, finalPercent));
    return Math.floor(finalPercent);
  }

  function getMessage(percent) {
    if (percent >= 95) return '💞 Cosmic soulmates! The universe celebrates you both! 💞';
    if (percent >= 85) return '🔥 Intense connection! True love blooming like wild roses. 🔥';
    if (percent >= 70) return '💖 Strong heart vibes! This crush is absolutely real. 💖';
    if (percent >= 55) return '🍀 Wonderful chemistry! The spark is definitely there. 🍀';
    if (percent >= 40) return '🌼 Sweet affection! Give it a little time — magic grows. 🌼';
    if (percent >= 25) return '🌙 A gentle bond. Your stars are learning to dance. 🌙';
    return '✨ Mysterious vibes! Love works in mysterious ways. ✨';
  }

  function getPersonality(percent) {
    if (percent >= 95) return '💞 DANGEROUSLY IN LOVE 💞';
    if (percent >= 85) return '🔥 SOULMATE VIBES 🔥';
    if (percent >= 70) return '💖 STRONG ATTRACTION 💖';
    if (percent >= 55) return '🍀 CONFUSING SIGNALS 🍀';
    if (percent >= 40) return '🌼 ONE-SIDED ENERGY 👀';
    return '✨ COSMIC MYSTERY ✨';
  }

  function formatWhatsAppShareUrl(percent, yourName, crushName, personality, pageUrl) {
    const safeUrl = typeof pageUrl === 'string' && /^https?:\/\//i.test(pageUrl)
      ? pageUrl
      : '';
    const suffix = safeUrl ? `\n\nTry yours 👇\n${safeUrl}` : '';
    const shareText = `${personality} 💖 ${yourName} ❤️ ${crushName} = ${percent}% Love!${suffix}`;
    return `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  }

  return {
    FLAME_MEANINGS,
    VALID_FLAME_CATEGORIES,
    NAME_REGEX,
    cleanLetters,
    isValidName,
    computeFlamesCore,
    getLovePercentage,
    getMessage,
    getPersonality,
    formatWhatsAppShareUrl,
  };
}));
