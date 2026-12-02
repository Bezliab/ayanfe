document.addEventListener('DOMContentLoaded', async () => {
  const { escapeHtml } = window.Ayanfe;

  const yearSelect = document.getElementById('letterYearSelect');
  const envelopeStage = document.getElementById('envelopeStage');
  const envelopeBtn = document.getElementById('envelopeBtn');
  const closeEnvelopeBtn = document.getElementById('closeEnvelopeBtn');
  const letterPaper = document.getElementById('letterPaper');

  const yearBadge = document.getElementById('letterYearBadge');
  const titleEl = document.getElementById('letterTitle');
  const dateEl = document.getElementById('letterDate');
  const bodyEl = document.getElementById('letterBody');
  const closingEl = document.getElementById('letterClosing');
  const signatureEl = document.getElementById('letterSignature');

  let lettersByYear = new Map();
  let isOpening = false;

  function renderLetterContent(letter) {
    if (!letter) {
      yearBadge.textContent = 'No Letters Found';
      titleEl.textContent = 'Add Your First Birthday Letter JSON';
      dateEl.textContent = '';
      bodyEl.innerHTML =
        '<p>Put a JSON file like <code>2026.json</code> inside the <code>letters/</code> folder or upload it from the Upload Page.</p>';
      closingEl.textContent = '';
      signatureEl.textContent = '';
      return;
    }

    yearBadge.textContent = `Birthday Letter • ${letter.year}`;
    titleEl.textContent = letter.title;
    dateEl.textContent = letter.date || '';
    bodyEl.innerHTML = (letter.paragraphs || [])
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join('');
    closingEl.textContent = letter.closing || '';
    signatureEl.textContent = letter.signature || '';
  }

  function showEnvelope() {
    isOpening = false;
    envelopeBtn.classList.remove('is-opening');
    envelopeBtn.setAttribute('aria-expanded', 'false');
    letterPaper.classList.add('hidden');
    envelopeStage.classList.remove('hidden');
  }

  function openEnvelope() {
    if (isOpening || lettersByYear.size === 0) return;
    isOpening = true;
    envelopeBtn.classList.add('is-opening');
    envelopeBtn.setAttribute('aria-expanded', 'true');

    setTimeout(() => {
      envelopeStage.classList.add('hidden');
      letterPaper.classList.remove('hidden');
      isOpening = false;
    }, 480);
  }

  envelopeBtn.addEventListener('click', openEnvelope);
  closeEnvelopeBtn.addEventListener('click', () => {
    showEnvelope();
    envelopeStage.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  try {
    const res = await fetch('/api/letters');
    if (!res.ok) throw new Error('Failed to load letters');
    const data = await res.json();
    const letters = data.letters || [];

    letters.forEach((l) => lettersByYear.set(String(l.year), l));

    if (letters.length === 0) {
      yearSelect.innerHTML = '<option value="">No years yet</option>';
      envelopeStage.classList.add('hidden');
      closeEnvelopeBtn.classList.add('hidden');
      letterPaper.classList.remove('hidden');
      renderLetterContent(null);
      return;
    }

    yearSelect.innerHTML = letters
      .map((l) => `<option value="${escapeHtml(l.year)}">${escapeHtml(l.year)}</option>`)
      .join('');

    // Respect ?year=YYYY in URL if valid, otherwise default to latest year
    const params = new URLSearchParams(window.location.search);
    const requestedYear = params.get('year');
    const initialLetter =
      (requestedYear && lettersByYear.get(requestedYear)) || letters[0];

    yearSelect.value = String(initialLetter.year);
    renderLetterContent(initialLetter);
    showEnvelope();
  } catch (err) {
    console.error(err);
    envelopeStage.classList.add('hidden');
    closeEnvelopeBtn.classList.add('hidden');
    letterPaper.classList.remove('hidden');
    titleEl.textContent = 'Could not load letters';
    bodyEl.innerHTML = '<p>Please refresh or check that your server is running.</p>';
  }

  yearSelect.addEventListener('change', () => {
    const selected = lettersByYear.get(yearSelect.value);
    renderLetterContent(selected || null);
    showEnvelope();

    const url = new URL(window.location.href);
    if (yearSelect.value) {
      url.searchParams.set('year', yearSelect.value);
    } else {
      url.searchParams.delete('year');
    }
    window.history.replaceState({}, '', url);
  });
});
