document.addEventListener('DOMContentLoaded', async () => {
  const { escapeHtml, formatDate, formatMonthYear, monthKey, showToast, getAuth } = window.Ayanfe;

  const container = document.getElementById('timelineContent');
  const yearFiltersEl = document.getElementById('yearFilters');
  const searchInput = document.getElementById('captionSearch');

  // Lightbox elements
  const lightbox = document.getElementById('lightbox');
  const lightboxMedia = document.getElementById('lightboxMedia');
  const lightboxDate = document.getElementById('lightboxDate');
  const lightboxType = document.getElementById('lightboxType');
  const lightboxCaption = document.getElementById('lightboxCaption');
  const lightboxLocation = document.getElementById('lightboxLocation');
  const lightboxClose = document.getElementById('lightboxClose');
  const lightboxPrev = document.getElementById('lightboxPrev');
  const lightboxNext = document.getElementById('lightboxNext');
  const lightboxDelete = document.getElementById('lightboxDelete');

  let allMemories = [];
  let visibleMemories = [];
  let activeYear = 'all';
  let searchQuery = '';
  let currentIndex = -1;
  let isAuthenticated = false;

  function buildYearButtons() {
    const baseYears = ['2024', '2025', '2026'];
    const dynamicYears = allMemories
      .map((m) => String(m.dateTaken || '').slice(0, 4))
      .filter((y) => /^\d{4}$/.test(y));
    const uniqueYears = Array.from(new Set([...baseYears, ...dynamicYears])).sort();

    yearFiltersEl.innerHTML = [
      `<button type="button" class="year-pill ${activeYear === 'all' ? 'active' : ''}" data-year="all">All</button>`,
      ...uniqueYears.map(
        (y) =>
          `<button type="button" class="year-pill ${activeYear === y ? 'active' : ''}" data-year="${escapeHtml(y)}">${escapeHtml(y)}</button>`
      ),
    ].join('');
  }

  function groupByMonth(list) {
    const groups = [];
    const map = new Map();
    for (const item of list) {
      const key = monthKey(item.dateTaken);
      if (!map.has(key)) {
        const group = { key, label: formatMonthYear(item.dateTaken), items: [] };
        map.set(key, group);
        groups.push(group);
      }
      map.get(key).items.push(item);
    }
    return groups;
  }

  function renderSection(title, subtitle, items) {
    if (items.length === 0) {
      return `
        <section class="era-section">
          <div class="era-banner">
            <div>
              <h2>${escapeHtml(title)}</h2>
              <div class="field-hint">${escapeHtml(subtitle)}</div>
            </div>
            <span class="era-count">0 memories</span>
          </div>
          <div class="empty-state" style="padding: 26px 18px;">
            <p style="margin: 0;">No memories match this filter here yet.</p>
          </div>
        </section>
      `;
    }

    const groups = groupByMonth(items);
    const groupsHtml = groups
      .map((group) => {
        const cardsHtml = group.items
          .map((item) => {
            const idx = visibleMemories.findIndex((v) => v.id === item.id);
            const mediaHtml =
              item.mediaType === 'video'
                ? `<video src="${escapeHtml(item.mediaUrl)}" muted playsinline preload="metadata"></video><span class="video-badge">▶ Video</span>`
                : `<img src="${escapeHtml(item.thumbUrl || item.mediaUrl)}" alt="${escapeHtml(item.caption || 'Memory photo')}" loading="lazy" decoding="async" />`;

            return `
              <article class="memory-card" data-index="${idx}" tabindex="0" role="button" aria-label="Open memory from ${escapeHtml(formatDate(item.dateTaken))}">
                <div class="memory-thumb">${mediaHtml}</div>
                <div class="memory-body">
                  <span class="memory-date">${escapeHtml(formatDate(item.dateTaken))}</span>
                  <p class="memory-caption">${escapeHtml(item.caption || 'A special moment')}</p>
                  ${item.location ? `<span class="memory-location">📍 ${escapeHtml(item.location)}</span>` : ''}
                </div>
              </article>
            `;
          })
          .join('');

        return `
          <div class="month-group">
            <h3 class="month-heading">${escapeHtml(group.label)}</h3>
            <div class="memory-grid">${cardsHtml}</div>
          </div>
        `;
      })
      .join('');

    return `
      <section class="era-section">
        <div class="era-banner">
          <div>
            <h2>${escapeHtml(title)}</h2>
            <div class="field-hint">${escapeHtml(subtitle)}</div>
          </div>
          <span class="era-count">${items.length} ${items.length === 1 ? 'memory' : 'memories'}</span>
        </div>
        ${groupsHtml}
      </section>
    `;
  }

  function renderTimeline() {
    const q = searchQuery.trim().toLowerCase();

    const filtered = allMemories
      .filter((m) => {
        if (activeYear !== 'all' && !String(m.dateTaken || '').startsWith(activeYear)) {
          return false;
        }
        if (q) {
          const haystack = `${m.caption || ''} ${m.location || ''}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const d = String(a.dateTaken || '').localeCompare(String(b.dateTaken || ''));
        if (d !== 0) return d;
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });

    if (allMemories.length === 0) {
      visibleMemories = [];
      container.innerHTML = `
        <div class="empty-state">
          <h3>Our Timeline Is Ready For Its First Memory</h3>
          <p style="max-width: 520px; margin: 0 auto 18px;">
            Upload Esther’s photos from before us and your moments together since 6th April 2026 — everything will automatically sort by Date Taken.
          </p>
          <a href="/upload" class="btn btn-primary">Upload First Memory ♥</a>
        </div>
      `;
      return;
    }

    const herItems = filtered.filter((m) => m.type === 'her');
    const ourItems = filtered.filter((m) => m.type !== 'her');
    visibleMemories = [...herItems, ...ourItems];

    container.innerHTML =
      renderSection(
        'Her Memories (Before 6th April 2026)',
        'Because I love every version of you, even before you were mine.',
        herItems
      ) +
      renderSection(
        'Our Memories (From 6th April 2026 Onwards)',
        'From the day you became my girl, till forever.',
        ourItems
      );
  }

  function openLightbox(index) {
    if (index < 0 || index >= visibleMemories.length) return;
    currentIndex = index;
    const item = visibleMemories[index];

    lightboxMedia.innerHTML =
      item.mediaType === 'video'
        ? `<video src="${escapeHtml(item.mediaUrl)}" controls autoplay playsinline></video>`
        : `<img src="${escapeHtml(item.mediaUrl)}" alt="${escapeHtml(item.caption || 'Memory')}" />`;

    lightboxDate.textContent = formatDate(item.dateTaken);
    lightboxType.textContent =
      item.type === 'her' ? 'Her Memory (Before 6th April 2026)' : 'Our Memory (From 6th April 2026)';
    lightboxCaption.textContent = item.caption || 'A cherished moment';
    lightboxLocation.textContent = item.location ? `📍 ${item.location}` : '';

    lightboxPrev.disabled = index === 0;
    lightboxNext.disabled = index === visibleMemories.length - 1;
    lightboxDelete.classList.toggle('hidden', !isAuthenticated);

    lightbox.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    lightbox.classList.remove('open');
    lightboxMedia.innerHTML = '';
    document.body.style.overflow = '';
  }

  yearFiltersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.year-pill');
    if (!btn) return;
    activeYear = btn.dataset.year;
    yearFiltersEl.querySelectorAll('.year-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    renderTimeline();
  });

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderTimeline();
  });

  container.addEventListener('click', (e) => {
    const card = e.target.closest('.memory-card');
    if (!card) return;
    openLightbox(Number(card.dataset.index));
  });

  container.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.memory-card');
      if (card) {
        e.preventDefault();
        openLightbox(Number(card.dataset.index));
      }
    }
  });

  lightboxClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  lightboxPrev.addEventListener('click', () => openLightbox(currentIndex - 1));
  lightboxNext.addEventListener('click', () => openLightbox(currentIndex + 1));

  document.addEventListener('keydown', (e) => {
    if (!lightbox.classList.contains('open')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') openLightbox(currentIndex - 1);
    if (e.key === 'ArrowRight') openLightbox(currentIndex + 1);
  });

  lightboxDelete.addEventListener('click', async () => {
    const item = visibleMemories[currentIndex];
    if (!item) return;
    if (!confirm('Remove this memory from the timeline?')) return;
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || 'Could not delete memory.');
        return;
      }
      allMemories = allMemories.filter((m) => m.id !== item.id);
      closeLightbox();
      buildYearButtons();
      renderTimeline();
      showToast('Memory removed.');
    } catch {
      showToast('Network error while deleting memory.');
    }
  });

  // Load initial data
  try {
    const [auth, memRes] = await Promise.all([getAuth(), fetch('/api/memories')]);
    isAuthenticated = Boolean(auth.authenticated);
    if (memRes.ok) {
      const data = await memRes.json();
      allMemories = data.memories || [];
    }
    buildYearButtons();
    renderTimeline();
  } catch (err) {
    console.error(err);
    container.innerHTML = `<div class="empty-state"><h3>Could not load timeline</h3><p>Please refresh the page.</p></div>`;
  }
});
