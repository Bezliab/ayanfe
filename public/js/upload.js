document.addEventListener('DOMContentLoaded', async () => {
  const { ANNIVERSARY_DATE, escapeHtml, showToast, getAuth, refreshAuthPill } = window.Ayanfe;

  const loginPanel = document.getElementById('loginPanel');
  const loginForm = document.getElementById('loginForm');
  const workspace = document.getElementById('uploadWorkspace');
  const signedInName = document.getElementById('signedInName');
  const logoutBtn = document.getElementById('logoutBtn');

  const upHerCount = document.getElementById('upHerCount');
  const upOurCount = document.getElementById('upOurCount');
  const upTotalCount = document.getElementById('upTotalCount');

  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  // Memory form elements
  const memoryForm = document.getElementById('memoryForm');
  const memoryDropzone = document.getElementById('memoryDropzone');
  const memoryFileInput = document.getElementById('memoryFile');
  const memoryPreview = document.getElementById('memoryPreview');
  const memoryDateInput = document.getElementById('memoryDate');
  const memoryTypeSelect = document.getElementById('memoryType');
  const typeAutoHint = document.getElementById('typeAutoHint');
  const memorySubmitBtn = document.getElementById('memorySubmitBtn');

  // Win, Letter & Hero forms
  const winForm = document.getElementById('uploadWinForm');
  const letterForm = document.getElementById('letterUploadForm');
  const letterFileInput = document.getElementById('letterJsonFile');
  const letterTextInput = document.getElementById('letterJsonText');
  const heroForm = document.getElementById('heroUploadForm');

  let userTouchedType = false;
  let selectedFiles = [];
  let previewUrls = [];

  const updateChannel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ayanfe_updates') : null;

  function notifyMemoriesUpdated(counts) {
    try {
      localStorage.setItem('ayanfe_memories_updated', String(Date.now()));
    } catch {
      // ignore storage errors
    }
    if (updateChannel) {
      updateChannel.postMessage({ type: 'memories-updated', counts });
    }
  }

  function renderMemoryCounts(counts) {
    if (!counts) return;
    if (upHerCount) upHerCount.textContent = String(counts.her ?? 0);
    if (upOurCount) upOurCount.textContent = String(counts.our ?? 0);
    if (upTotalCount) upTotalCount.textContent = String(counts.total ?? 0);
  }

  async function refreshMemoryCounts() {
    try {
      const res = await fetch('/api/memories', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const memories = data.memories || [];
      const counts = data.counts || {
        her: memories.filter((m) => m.type === 'her').length,
        our: memories.filter((m) => m.type === 'our').length,
        total: memories.length,
      };
      renderMemoryCounts(counts);
    } catch {
      // ignore count refresh errors
    }
  }

  function isVideoFile(file) {
    return (
      String(file.type || '').startsWith('video/') ||
      /\.(mp4|mov|m4v|webm|mkv|avi|3gp|ogv)$/i.test(file.name || '')
    );
  }

  function clearPreviewUrls() {
    previewUrls.forEach((u) => URL.revokeObjectURL(u));
    previewUrls = [];
  }

  function renderMediaPreview() {
    clearPreviewUrls();
    if (!selectedFiles.length) {
      memoryPreview.innerHTML = '';
      memoryPreview.classList.remove('visible');
      return;
    }

    const cards = selectedFiles
      .map((file, idx) => {
        const url = URL.createObjectURL(file);
        previewUrls.push(url);
        const video = isVideoFile(file);
        const mediaEl = video
          ? `<video src="${url}" muted playsinline preload="metadata"></video>`
          : `<img src="${url}" alt="${escapeHtml(file.name)}" />`;
        return `
          <div class="preview-item">
            ${mediaEl}
            <span class="preview-badge">${video ? '▶ Video' : 'Photo'}</span>
            <button type="button" class="preview-remove" data-remove-index="${idx}" aria-label="Remove ${escapeHtml(file.name)}">×</button>
          </div>
        `;
      })
      .join('');

    memoryPreview.innerHTML = `
      <div class="field-hint">${selectedFiles.length} ${selectedFiles.length === 1 ? 'file' : 'files'} ready to upload</div>
      <div class="preview-grid">${cards}</div>
    `;
    memoryPreview.classList.add('visible');
  }

  function addSelectedFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    selectedFiles = [...selectedFiles, ...incoming];
    renderMediaPreview();
  }

  function activateTab(tabName) {
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    tabPanels.forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tabName}`));
  }

  const hashTab = window.location.hash.replace('#', '');
  if (['memory', 'win', 'letter', 'hero'].includes(hashTab)) {
    activateTab(hashTab);
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
  });

  function updateUIForAuth(auth) {
    if (auth && auth.authenticated && auth.user) {
      loginPanel.classList.add('hidden');
      workspace.classList.remove('hidden');
      signedInName.textContent = auth.user.displayName;
      refreshMemoryCounts();
    } else {
      loginPanel.classList.remove('hidden');
      workspace.classList.add('hidden');
    }
  }

  // Login
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('loginUsername').value;
    const passcode = document.getElementById('loginPasscode').value;

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, passcode }),
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Login failed.');
        return;
      }
      updateUIForAuth(data);
      refreshAuthPill();
      showToast(`Welcome, ${data.user.displayName}! ♥`);
    } catch {
      showToast('Network error during sign in.');
    }
  });

  // Logout
  logoutBtn.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    updateUIForAuth({ authenticated: false });
    refreshAuthPill();
    showToast('Signed out.');
  });

  // Dropzone & multi-file preview for memory media
  memoryDropzone.addEventListener('click', () => memoryFileInput.click());
  memoryDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    memoryDropzone.classList.add('dragover');
  });
  memoryDropzone.addEventListener('dragleave', () => memoryDropzone.classList.remove('dragover'));
  memoryDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    memoryDropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      addSelectedFiles(e.dataTransfer.files);
    }
  });

  memoryFileInput.addEventListener('change', () => {
    addSelectedFiles(memoryFileInput.files);
    memoryFileInput.value = '';
  });

  memoryPreview.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-index]');
    if (!btn) return;
    const idx = Number(btn.dataset.removeIndex);
    selectedFiles.splice(idx, 1);
    renderMediaPreview();
  });

  // Auto-detect Her Memory vs Our Memory from Date Taken
  memoryTypeSelect.addEventListener('change', () => {
    userTouchedType = true;
  });

  memoryDateInput.addEventListener('change', () => {
    const val = memoryDateInput.value;
    if (!val) return;
    const autoType = val < ANNIVERSARY_DATE ? 'her' : 'our';
    if (!userTouchedType) {
      memoryTypeSelect.value = autoType;
    }
    typeAutoHint.textContent =
      autoType === 'her'
        ? 'Detected: Her Memory (before 6th April 2026)'
        : 'Detected: Our Memory (from 6th April 2026 onwards)';
  });

  // Submit Memory (supports single or multiple pictures & videos)
  memoryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!selectedFiles.length) {
      showToast('Please select at least one photo or video first.');
      return;
    }
    if (!memoryDateInput.value) {
      showToast('Please choose the Date Taken.');
      memoryDateInput.focus();
      return;
    }

    const total = selectedFiles.length;
    const caption = document.getElementById('memoryCaption').value;
    const location = document.getElementById('memoryLocation').value;
    const dateTaken = memoryDateInput.value;
    const type = memoryTypeSelect.value;

    memorySubmitBtn.disabled = true;
    let uploadedCount = 0;
    const failedFiles = [];
    let latestCounts = null;

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        memorySubmitBtn.textContent =
          total > 1 ? `Uploading ${i + 1} of ${total}...` : 'Uploading...';

        const fd = new FormData();
        fd.append('media', file);
        fd.append('dateTaken', dateTaken);
        fd.append('type', type);
        fd.append('caption', caption);
        fd.append('location', location);

        try {
          const res = await fetch('/api/memories', {
            method: 'POST',
            body: fd,
            credentials: 'same-origin',
          });
          const data = await res.json();
          if (!res.ok) {
            failedFiles.push({ file, reason: data.error || 'Upload failed.' });
          } else {
            uploadedCount++;
            if (data.counts) {
              latestCounts = data.counts;
              renderMemoryCounts(latestCounts);
              notifyMemoriesUpdated(latestCounts);
            }
          }
        } catch {
          failedFiles.push({ file, reason: 'Network error' });
        }
      }

      if (uploadedCount > 0 && !latestCounts) {
        await refreshMemoryCounts();
        notifyMemoriesUpdated(null);
      }

      if (failedFiles.length === 0) {
        memoryForm.reset();
        selectedFiles = [];
        userTouchedType = false;
        renderMediaPreview();
        typeAutoHint.textContent =
          'Before 6th April 2026 = Her Memory • From 6th April 2026 = Our Memory';
        showToast(
          uploadedCount === 1
            ? 'Memory saved and sorted into the timeline! ♥'
            : `${uploadedCount} memories saved and sorted into the timeline! ♥`
        );
      } else {
        selectedFiles = failedFiles.map((f) => f.file);
        renderMediaPreview();
        showToast(
          `${uploadedCount} saved, ${failedFiles.length} failed (${failedFiles[0].reason})`
        );
      }
    } finally {
      memorySubmitBtn.disabled = false;
      memorySubmitBtn.textContent = 'Save To Timeline ♥';
    }
  });

  // Submit Win
  winForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData(winForm);
      const res = await fetch('/api/wins', {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not save win.');
        return;
      }
      winForm.reset();
      showToast('Her Win saved! ♥');
    } catch {
      showToast('Network error saving win.');
    }
  });

  // Submit New Year Letter JSON
  letterFileInput.addEventListener('change', async () => {
    const file = letterFileInput.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      letterTextInput.value = text;
    } catch {
      // ignore preview error
    }
  });

  letterForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      let res;
      if (letterFileInput.files[0]) {
        const fd = new FormData();
        fd.append('letterFile', letterFileInput.files[0]);
        res = await fetch('/api/letters', {
          method: 'POST',
          body: fd,
          credentials: 'same-origin',
        });
      } else {
        res = await fetch('/api/letters', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonText: letterTextInput.value }),
          credentials: 'same-origin',
        });
      }
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not save letter JSON.');
        return;
      }
      letterFileInput.value = '';
      showToast(`Saved ${data.filename}! It now appears on the Love Letter page ♥`);
    } catch {
      showToast('Network error saving letter.');
    }
  });

  // Submit Hero Photo
  heroForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData(heroForm);
      const res = await fetch('/api/hero', {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not update hero portrait.');
        return;
      }
      heroForm.reset();
      showToast('Esther’s Home Page portrait updated! ♥');
    } catch {
      showToast('Network error updating hero portrait.');
    }
  });

  const auth = await getAuth();
  updateUIForAuth(auth);
});
