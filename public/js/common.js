(function () {
  const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return dateStr || '';
    const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
    return `${d} ${MONTHS[m - 1] || ''} ${y}`;
  }

  function formatMonthYear(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return 'Undated';
    const [y, m] = dateStr.slice(0, 10).split('-').map(Number);
    return `${MONTHS[m - 1] || ''} ${y}`;
  }

  function monthKey(dateStr) {
    return (dateStr || '0000-00').slice(0, 7);
  }

  function showToast(message) {
    let toast = document.getElementById('globalToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'globalToast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3400);
  }

  async function getAuth() {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
      if (!res.ok) return { authenticated: false, user: null };
      return await res.json();
    } catch {
      return { authenticated: false, user: null };
    }
  }

  async function refreshAuthPill() {
    const pill = document.getElementById('authStatusPill');
    if (!pill) return null;
    const auth = await getAuth();
    if (auth.authenticated && auth.user) {
      pill.textContent = `♥ ${auth.user.displayName}`;
      pill.title = 'Signed in — tap to upload';
    } else {
      pill.textContent = 'Sign In';
      pill.title = 'Sign in to upload memories';
    }
    return auth;
  }

  function initFloatingHearts() {
    const layer = document.getElementById('heartsLayer');
    if (!layer) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const count = window.innerWidth < 640 ? 12 : 20;
    const glyphs = ['♥', '♡', '✦'];
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      const isGold = i % 3 === 0;
      el.className = `floating-heart${isGold ? ' is-gold' : ''}`;
      el.textContent = isGold ? '✦' : glyphs[i % 2];
      el.style.left = `${(i * 100) / count + Math.random() * 4}%`;
      el.style.fontSize = `${11 + Math.random() * 14}px`;
      el.style.animationDuration = `${11 + Math.random() * 12}s`;
      el.style.animationDelay = `${Math.random() * 10}s`;
      layer.appendChild(el);
    }
  }

  function initRevealObserver() {
    const nodes = document.querySelectorAll('.reveal');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window)) {
      nodes.forEach((n) => n.classList.add('visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    nodes.forEach((n) => observer.observe(n));
  }

  document.addEventListener('DOMContentLoaded', () => {
    initFloatingHearts();
    initRevealObserver();
    refreshAuthPill();
  });

  window.Ayanfe = {
    ANNIVERSARY_DATE: '2026-04-06',
    BIRTHDAY: { month: 12, day: 9, firstYear: 2026 },
    ANNIVERSARY: { month: 4, day: 6, firstCelebrationYear: 2027, showForDays: 1 },
    escapeHtml,
    formatDate,
    formatMonthYear,
    monthKey,
    showToast,
    getAuth,
    refreshAuthPill,
  };
})();
