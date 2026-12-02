document.addEventListener('DOMContentLoaded', async () => {
  const { ANNIVERSARY_DATE, showToast, getAuth, refreshAuthPill } = window.Ayanfe;

  const loginPanel = document.getElementById('loginPanel');
  const loginForm = document.getElementById('loginForm');
  const workspace = document.getElementById('uploadWorkspace');
  const signedInName = document.getElementById('signedInName');
  const logoutBtn = document.getElementById('logoutBtn');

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

  function activateTab(tabName) {
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    tabPanels.forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tabName}`));
  }

  // Open specific tab via URL hash (e.g., /upload#letter)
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

  // Dropzone & preview for memory media
  function renderMediaPreview(file) {
    if (!file) {
      memoryPreview.innerHTML = '';
      memoryPreview.classList.remove('visible');
      return;
    }
    const url = URL.createObjectURL(file);
    memoryPreview.innerHTML = file.type.startsWith('video/')
      ? `<video src="${url}" controls muted playsinline></video>`
      : `<img src="${url}" alt="Selected memory preview" />`;
    memoryPreview.classList.add('visible');
  }

  memoryDropzone.addEventListener('click', () => memoryFileInput.click());
  memoryDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    memoryDropzone.classList.add('dragover');
  });
  memoryDropzone.addEventListener('dragleave', () => memoryDropzone.classList.remove('dragover'));
  memoryDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    memoryDropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      memoryFileInput.files = e.dataTransfer.files;
      renderMediaPreview(e.dataTransfer.files[0]);
    }
  });

  memoryFileInput.addEventListener('change', () => {
    renderMediaPreview(memoryFileInput.files[0]);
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

  // Submit Memory
  memoryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!memoryFileInput.files[0]) {
      showToast('Please select a photo or video first.');
      return;
    }
    memorySubmitBtn.disabled = true;
    memorySubmitBtn.textContent = 'Uploading...';

    try {
      const fd = new FormData(memoryForm);
      const res = await fetch('/api/memories', {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Upload failed.');
        return;
      }
      memoryForm.reset();
      userTouchedType = false;
      renderMediaPreview(null);
      typeAutoHint.textContent =
        'Before 6th April 2026 = Her Memory • From 6th April 2026 = Our Memory';
      showToast('Memory saved and sorted into the timeline! ♥');
    } catch {
      showToast('Network error while uploading memory.');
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
