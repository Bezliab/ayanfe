document.addEventListener('DOMContentLoaded', async () => {
  const { ANNIVERSARY_DATE, escapeHtml } = window.Ayanfe;

  // 0. Gift Welcome Overlay
  const giftOverlay = document.getElementById('giftOverlay');
  const giftTrigger = document.getElementById('giftTrigger');

  if (giftOverlay && giftTrigger) {
    const isSkipped = document.documentElement.classList.contains('skip-gift');
    if (isSkipped) {
      giftOverlay.remove();
    } else {
      document.body.classList.add('gift-locked');
      let opening = false;

      giftTrigger.addEventListener('click', () => {
        if (opening) return;
        opening = true;
        giftTrigger.classList.add('is-opening');

        try {
          sessionStorage.setItem('ayanfe_gift_opened', '1');
        } catch {
          // ignore storage errors
        }

        setTimeout(() => {
          giftOverlay.classList.add('is-dismissed');
          document.body.classList.remove('gift-locked');
          setTimeout(() => giftOverlay.remove(), 680);
        }, 560);
      });
    }
  }

  // 0b. Live "days since you became mine" counter
  function updateDaysSince() {
    const noteEl = document.getElementById('daysSinceNote');
    if (!noteEl) return;
    const [ay, am, ad] = ANNIVERSARY_DATE.split('-').map(Number);
    const now = new Date();
    const startUtc = Date.UTC(ay, am - 1, ad);
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.max(0, Math.floor((todayUtc - startUtc) / 86400000));
    const unit = diffDays === 1 ? 'day' : 'days';
    noteEl.innerHTML = `${diffDays.toLocaleString()} ${unit} since you became mine <span class="days-since-heart" aria-hidden="true">♥</span>`;
  }

  updateDaysSince();
  setInterval(updateDaysSince, 60 * 1000);

  // 1. Load Hero Portrait
  try {
    const cfgRes = await fetch('/api/config');
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      const heroImg = document.getElementById('heroImage');
      if (heroImg && cfg.heroPhoto) {
        heroImg.src = cfg.heroPhoto;
      }
    }
  } catch (err) {
    console.error('Config load error:', err);
  }

  // 2. Load Memories for counts & 3-photo teaser
  try {
    const memRes = await fetch('/api/memories');
    if (memRes.ok) {
      const { memories = [] } = await memRes.json();
      const herMemories = memories.filter((m) => m.type === 'her');
      const ourMemories = memories.filter((m) => m.type === 'our');

      const herPill = document.getElementById('herCountPill');
      const ourPill = document.getElementById('ourCountPill');
      if (herPill) herPill.textContent = `${herMemories.length} ${herMemories.length === 1 ? 'memory' : 'memories'}`;
      if (ourPill) ourPill.textContent = `${ourMemories.length} ${ourMemories.length === 1 ? 'memory' : 'memories'}`;

      const herPick = herMemories.find((m) => m.mediaType === 'image') || herMemories[0] || null;
      const aprilPick =
        memories.find((m) => m.dateTaken === ANNIVERSARY_DATE && m.mediaType === 'image') ||
        ourMemories.find((m) => m.mediaType === 'image') ||
        ourMemories[0] ||
        null;
      const recentCandidates = memories.filter((m) => m.id !== herPick?.id && m.id !== aprilPick?.id);
      const recentPick =
        [...recentCandidates].reverse().find((m) => m.mediaType === 'image') ||
        [...memories].reverse()[0] ||
        null;

      const slots = [
        {
          pick: herPick,
          fallbackImg: '/assets/teaser-her.svg',
          tag: 'Her Before Us',
          caption: '“Even before I had you, you were shining”',
        },
        {
          pick: aprilPick,
          fallbackImg: '/assets/teaser-april6.svg',
          tag: '6th April 2026',
          caption: '“The day you became my girl”',
        },
        {
          pick: recentPick,
          fallbackImg: '/assets/teaser-recent.svg',
          tag: 'Recent',
          caption: '“My favourite girl, still”',
        },
      ];

      const teaserGrid = document.getElementById('teaserGrid');
      if (teaserGrid) {
        teaserGrid.innerHTML = slots
          .map((slot) => {
            const mediaHtml =
              slot.pick && slot.pick.mediaType === 'video'
                ? `<video src="${escapeHtml(slot.pick.mediaUrl)}" muted playsinline preload="metadata"></video>`
                : `<img src="${escapeHtml(slot.pick ? slot.pick.mediaUrl : slot.fallbackImg)}" alt="${escapeHtml(slot.tag)}" loading="lazy" />`;

            return `
              <a href="/timeline" class="polaroid-card">
                <div class="polaroid-media">${mediaHtml}</div>
                <span class="polaroid-tag">${escapeHtml(slot.tag)}</span>
                <p class="polaroid-caption">${escapeHtml(slot.caption)}</p>
              </a>
            `;
          })
          .join('');
      }
    }
  } catch (err) {
    console.error('Memories teaser load error:', err);
  }

  // 3. Load Wins teaser subtitle
  try {
    const winsRes = await fetch('/api/wins');
    if (winsRes.ok) {
      const { wins = [] } = await winsRes.json();
      const sub = document.getElementById('winsTeaserSubtitle');
      if (sub && wins.length > 0) {
        sub.textContent = `She is not just beautiful, she is doing amazing things. (${wins.length} ${wins.length === 1 ? 'win' : 'wins'} celebrated — latest: “${wins[0].title}”)`;
      }
    }
  } catch (err) {
    console.error('Wins teaser load error:', err);
  }
});
