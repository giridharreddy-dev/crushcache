(function () {
  'use strict';

  const flames = window.CrushCacheFlames;
  if (!flames) {
    throw new Error('CrushCacheFlames module failed to load.');
  }

  const STORAGE_KEY = 'lastLoveResult';
  let toastTimeoutId = null;

  function isBrowserOnly() {
    return document.documentElement.dataset.hosting === 'browser-only';
  }

  function showToastNotification(msg, duration = 2800) {
    const toast = document.getElementById('notificationToast');
    if (!toast) return;
    toast.textContent = msg;
    toast.style.opacity = '1';
    if (toastTimeoutId !== null) {
      clearTimeout(toastTimeoutId);
    }
    toastTimeoutId = setTimeout(() => {
      toast.style.opacity = '0';
      toastTimeoutId = null;
    }, duration);
  }

  function saveLastResult(percent, flameWord, personality) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          percent,
          flameWord,
          personality,
          date: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }

  function displayLastResult() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.percent !== 'number' ||
        typeof parsed.flameWord !== 'string' ||
        typeof parsed.personality !== 'string'
      ) {
        return;
      }
      showToastNotification(
        `💖 Your last love score: ${parsed.percent}% (${parsed.flameWord}) — ${parsed.personality}`,
        5000
      );
    } catch {
      // Ignore malformed stored payloads or disabled storage
    }
  }

  function createGentleSparkles() {
    const sparkleDiv = document.createElement('div');
    sparkleDiv.className = 'sparkle-overlay';
    document.body.appendChild(sparkleDiv);
    setTimeout(() => sparkleDiv.remove(), 1000);
  }

  function addShareButton(percent, yourName, crushName, personality) {
    const shareContainer = document.getElementById('shareContainer');
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'share-btn';
    shareBtn.textContent = '📲 Share on WhatsApp';
    const shareUrl = flames.formatWhatsAppShareUrl(
      percent,
      yourName,
      crushName,
      personality,
      window.location.href
    );
    shareBtn.addEventListener('click', () => {
      window.open(shareUrl, '_blank', 'noopener,noreferrer');
    });
    shareContainer.replaceChildren(shareBtn);
  }

  function resetUI() {
    document.getElementById('yourName').value = '';
    document.getElementById('crushName').value = '';
    document.getElementById('resultArea').style.display = 'none';
    document.getElementById('shareContainer').replaceChildren();
    showToastNotification('✨ Ready for another love test ✨', 2000);
  }

  async function saveToDatabase(yourName, crushName, lovePercent, flameCategory) {
    const counterEl = document.getElementById('totalCounter');
    if (isBrowserOnly()) {
      counterEl.textContent = 'Browser demo · no submissions collected';
      return;
    }
    try {
      const response = await fetch('/.netlify/functions/submit-love', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ yourName, crushName, lovePercent, flameCategory }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (response.ok && data && data.success) {
        counterEl.textContent = `🔥 ${data.total} love tests done 🔥`;
      } else {
        counterEl.textContent = '🔥 Love counter temporarily unavailable 🔥';
        if (response.status === 429 && data && typeof data.error === 'string') {
          showToastNotification(data.error, 4000);
        }
      }
    } catch (err) {
      console.error('Failed to save:', err);
      counterEl.textContent = '🔥 Love counter offline 🔥';
    }
  }

  function calculateAndDisplay() {
    const yourName = document.getElementById('yourName').value.trim();
    const crushName = document.getElementById('crushName').value.trim();

    if (!flames.isValidName(yourName) || !flames.isValidName(crushName)) {
      const validationMsg = isBrowserOnly()
        ? '💘 Use nicknames or sample names (2–100 letters) 💘'
        : '💘 Please enter real names (2–100 letters, no numbers) 💘';
      showToastNotification(validationMsg, 3000);
      return;
    }

    const lovePercent = flames.getLovePercentage(yourName, crushName);
    const flamesData = flames.computeFlamesCore(yourName, crushName);
    const flameCategory = flamesData.resultWord;
    const personality = flames.getPersonality(lovePercent);

    document.getElementById('percentageValue').textContent = `${lovePercent}%`;
    document.getElementById('flamesType').textContent = `❤️‍🔥 ${flameCategory} Bond ❤️‍🔥`;
    document.getElementById('romanticMsg').textContent = flames.getMessage(lovePercent);
    document.getElementById('personality').textContent = personality;

    const progressFill = document.getElementById('progressFill');
    progressFill.style.width = '0%';
    setTimeout(() => {
      progressFill.style.width = `${lovePercent}%`;
    }, 40);

    const resultArea = document.getElementById('resultArea');
    resultArea.style.display = 'block';
    resultArea.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    saveLastResult(lovePercent, flameCategory, personality);
    addShareButton(lovePercent, yourName, crushName, personality);
    saveToDatabase(yourName, crushName, lovePercent, flameCategory);

    if (lovePercent >= 85) {
      createGentleSparkles();
    }
  }

  document.getElementById('calculateBtn').addEventListener('click', calculateAndDisplay);
  document.getElementById('resetBtn').addEventListener('click', resetUI);
  document.querySelectorAll('input').forEach((input) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        calculateAndDisplay();
      }
    });
  });

  window.addEventListener('DOMContentLoaded', () => {
    displayLastResult();
    const counterEl = document.getElementById('totalCounter');
    counterEl.textContent = isBrowserOnly()
      ? 'Browser demo · no submissions collected'
      : '🔥 Ready to measure love 🔥';
  });
}());
