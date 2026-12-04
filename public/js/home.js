document.addEventListener('DOMContentLoaded', async () => {
  const { ANNIVERSARY_DATE, BIRTHDAY, ANNIVERSARY, escapeHtml } = window.Ayanfe;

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

  // 0a. Hero eyebrow: birthday count (every 9 December) + anniversary (every 6 April)
  const ORDINAL_WORDS = [
    '', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth',
    'Ninth', 'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth',
    'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth',
  ];

  function ordinal(n) {
    if (ORDINAL_WORDS[n]) return ORDINAL_WORDS[n];
    const mod100 = n % 100;
    const suffix =
      mod100 >= 11 && mod100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
    return `${n}${suffix}`;
  }

  // "Today" in the visitor's own timezone. For previewing, open the page with
  // ?previewDate=YYYY-MM-DD (e.g. /?previewDate=2027-04-06).
  function getToday() {
    const param = new URLSearchParams(window.location.search).get('previewDate');
    const m = param && /^(\d{4})-(\d{2})-(\d{2})$/.exec(param);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  // Returns the anniversary number (1, 2, 3...) if today is an anniversary day, else 0.
  function getAnniversaryNumber(today) {
    const year = today.getFullYear();
    if (year < ANNIVERSARY.firstCelebrationYear) return 0;
    const annivDay = new Date(year, ANNIVERSARY.month - 1, ANNIVERSARY.day);
    const daysIn = Math.round((today - annivDay) / 86400000);
    if (daysIn < 0 || daysIn >= ANNIVERSARY.showForDays) return 0;
    return year - 2026;
  }

  function getBirthdayNumber(today) {
    const year = today.getFullYear();
    const passedThisYear = today >= new Date(year, BIRTHDAY.month - 1, BIRTHDAY.day);
    const birthdayYear = passedThisYear ? year : year - 1;
    return Math.max(1, birthdayYear - BIRTHDAY.firstYear + 1);
  }

  function getEyebrowText(today) {
    const annivNumber = getAnniversaryNumber(today);
    if (annivNumber) return `✦ Happy ${ordinal(annivNumber)} Anniversary, My Love ✦`;
    return `✦ ${ordinal(getBirthdayNumber(today))} Birthday As My Girl ✦`;
  }

  // On an anniversary day the heading and the messages switch to anniversary wording.
  const ANNIVERSARY_COPY = {
    title: 'Happy Anniversary, Esther',
    documentTitle: 'ÀYÀNFẸ́ — Happy Anniversary, Esther',
    giftLabel: 'Anniversary Gift for Esther',
    strip:
      '“Today we celebrate us. Another year of choosing each other, and I would choose you all over again.”',
    finalNote:
      '“Esther, this site is not finished, and it will never be finished. Because every day with you is another memory I want to keep. Happy Anniversary, my love. I will always be your number 1 fan.”',
    finalSign: 'Happy Anniversary, Àyànfẹ́ mí ♥',
  };

  function applySeasonalCopy(today) {
    const eyebrow = document.getElementById('heroEyebrow');
    if (eyebrow) eyebrow.textContent = getEyebrowText(today);

    if (!getAnniversaryNumber(today)) return; // birthday wording is already in the HTML
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('heroTitle', ANNIVERSARY_COPY.title);
    setText('messageStripText', ANNIVERSARY_COPY.strip);
    setText('finalNoteText', ANNIVERSARY_COPY.finalNote);
    setText('finalNoteSign', ANNIVERSARY_COPY.finalSign);
    document.title = ANNIVERSARY_COPY.documentTitle;
    const gift = document.getElementById('giftOverlay');
    if (gift) gift.setAttribute('aria-label', ANNIVERSARY_COPY.giftLabel);
  }

  applySeasonalCopy(getToday());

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
  async function refreshHeroPhoto() {
    try {
      const cfgRes = await fetch('/api/config', { cache: 'no-store' });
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
  }

  // 2. Load Memories for live counts & 3-photo/video teaser
  async function refreshHomeMemories() {
    try {
      const memRes = await fetch('/api/memories', { cache: 'no-store' });
      if (!memRes.ok) return;

      const { memories = [], counts } = await memRes.json();
      const herMemories = memories.filter((m) => m.type === 'her');
      const ourMemories = memories.filter((m) => m.type === 'our');
      const herCount = counts ? counts.her : herMemories.length;
      const ourCount = counts ? counts.our : ourMemories.length;

      const herPill = document.getElementById('herCountPill');
      const ourPill = document.getElementById('ourCountPill');
      if (herPill) herPill.textContent = `${herCount} ${herCount === 1 ? 'memory' : 'memories'}`;
      if (ourPill) ourPill.textContent = `${ourCount} ${ourCount === 1 ? 'memory' : 'memories'}`;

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
                : `<img src="${escapeHtml(slot.pick ? slot.pick.thumbUrl || slot.pick.mediaUrl : slot.fallbackImg)}" alt="${escapeHtml(slot.tag)}" loading="lazy" />`;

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
    } catch (err) {
      console.error('Memories teaser load error:', err);
    }
  }

  // 3. Load Wins teaser subtitle
  async function refreshHomeWins() {
    try {
      const winsRes = await fetch('/api/wins', { cache: 'no-store' });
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
  }

  await Promise.all([refreshHeroPhoto(), refreshHomeMemories(), refreshHomeWins()]);

  // Auto-refresh counts whenever navigating back, switching tabs, or uploading in another tab
  window.addEventListener('pageshow', () => {
    refreshHomeMemories();
    refreshHomeWins();
    refreshHeroPhoto();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      refreshHomeMemories();
      refreshHomeWins();
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'ayanfe_memories_updated') {
      refreshHomeMemories();
    }
  });

  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('ayanfe_updates');
    channel.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'memories-updated') {
        refreshHomeMemories();
      }
    });
  }
});
