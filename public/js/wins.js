document.addEventListener("DOMContentLoaded", async () => {
  const { escapeHtml, formatDate, showToast, getAuth } = window.Ayanfe;

  const winsContainer = document.getElementById("winsContainer");
  const toggleBtn = document.getElementById("toggleWinFormBtn");
  const panel = document.getElementById("inlineWinPanel");
  const authNotice = document.getElementById("winAuthNotice");
  const signInLink = document.getElementById("winSignInLink");
  const form = document.getElementById("inlineWinForm");

  let wins = [];
  let isAuthenticated = false;

  function renderWins() {
    if (wins.length === 0) {
      winsContainer.innerHTML = `
        <div class="empty-state">
          <h3>Her Wins Wall Is Waiting</h3>
          <p style="max-width: 500px; margin: 0 auto 18px;">
            Every academic triumph, career milestone, bold step, and personal victory of Esther’s deserves to be remembered here.
          </p>
        </div>
      `;
      return;
    }

    winsContainer.innerHTML = `
      <div class="wins-grid">
        ${wins
          .map((w) => {
            const isVideo =
              w.mediaType === "video" ||
              /\.(mp4|mov|m4v|webm|mkv|avi|3gp|ogv)$/i.test(w.imageUrl || "");
            const mediaHtml = w.imageUrl
              ? `<div class="win-photo">${
                  isVideo
                    ? `<video src="${escapeHtml(w.imageUrl)}" controls playsinline preload="metadata"></video>`
                    : `<img src="${escapeHtml(w.imageUrl)}" alt="${escapeHtml(w.title)}" loading="lazy" />`
                }</div>`
              : "";
            return `
            <article class="win-card">
              ${mediaHtml}
              <div class="win-content">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                  <span class="win-date">✦ ${escapeHtml(formatDate(w.date))}</span>
                  ${
                    isAuthenticated
                      ? `<button type="button" class="btn btn-danger btn-sm delete-win-btn" data-id="${escapeHtml(w.id)}">Remove</button>`
                      : ""
                  }
                </div>
                <h2 class="win-title">${escapeHtml(w.title)}</h2>
                <p class="win-desc">${escapeHtml(w.description)}</p>
              </div>
            </article>
          `;
          })
          .join("")}
      </div>
    `;
  }

  toggleBtn.addEventListener("click", () => {
    panel.classList.toggle("hidden");
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      showToast("Please sign in first on the Upload page.");
      return;
    }
    const fd = new FormData(form);
    try {
      const res = await fetch("/api/wins", {
        method: "POST",
        body: fd,
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not save win.");
        return;
      }
      wins.unshift(data.win);
      wins.sort((a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")),
      );
      form.reset();
      panel.classList.add("hidden");
      renderWins();
      showToast("Her win has been celebrated and saved! ♥");
    } catch {
      showToast("Network error saving win.");
    }
  });

  winsContainer.addEventListener("click", async (e) => {
    const btn = e.target.closest(".delete-win-btn");
    if (!btn) return;
    if (!confirm("Remove this win?")) return;
    const id = btn.dataset.id;
    try {
      const res = await fetch(`/api/wins/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || "Could not remove win.");
        return;
      }
      wins = wins.filter((w) => w.id !== id);
      renderWins();
      showToast("Win removed.");
    } catch {
      showToast("Network error removing win.");
    }
  });

  try {
    const [auth, winsRes] = await Promise.all([getAuth(), fetch("/api/wins")]);
    isAuthenticated = Boolean(auth.authenticated);
    if (!isAuthenticated) {
      authNotice.textContent =
        "Sign in first so we know whether Esther or Your Sweet Man is adding this win.";
      signInLink.classList.remove("hidden");
    } else {
      authNotice.textContent = `Signed in as ${auth.user.displayName}. Add her win below.`;
    }

    if (winsRes.ok) {
      const data = await winsRes.json();
      wins = data.wins || [];
    }
    renderWins();
  } catch (err) {
    console.error(err);
    winsContainer.innerHTML = `<div class="empty-state"><h3>Could not load wins</h3></div>`;
  }
});
