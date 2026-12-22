// Rail Split Finder popup: settings, support, and future
// Rail Pass information. Journey results live in the side panel, so
// this popup does not duplicate them.
(function () {
  const api = globalThis.browser ?? globalThis.chrome;
  if (/Android/i.test(navigator.userAgent)) {
    document.documentElement.classList.add("mobile");
  }
  const $ = (id) => document.getElementById(id);
  const defaults = {
    paceV2: "fast",
    autoOpen: true,
    showLauncher: true,
    sound: true,
  };
  const fields = Object.keys(defaults).filter((f) => f !== "paceV2");
  let pace = defaults.paceV2;
  const paceNotes = {
    balanced: "Safer: 4 pair checks, then a 25-second pause. Maximum 8 requests per minute.",
    fast: "Default: 8 pair checks, then a 35-second pause. Up to 12 requests per minute; no timing is guaranteed safe.",
    gentle: "Safer: slow spacing between checks, no batch pause. Maximum 8 requests per minute.",
  };
  function renderPace() {
    document.querySelectorAll(".pace-btn").forEach((btn) => {
      const active = btn.dataset.pace === pace;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    $("paceNote").textContent = paceNotes[pace] || paceNotes.balanced;
  }

  $("version").textContent = "v" + (api.runtime.getManifest?.().version || "");

  document.querySelectorAll(".tabbtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tabbtn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      for (const name of ["settings", "support", "pass"]) {
        $("tab-" + name).hidden = name !== btn.dataset.tab;
      }
    });
  });

  async function loadSettings() {
    let saved = {};
    try { saved = await api.storage.local.get(defaults); } catch {}
    const settings = { ...defaults, ...saved };
    pace = settings.paceV2;
    renderPace();
    for (const field of fields) {
      const el = $(field);
      if (!el) continue;
      if (el.type === "checkbox") el.checked = !!settings[field];
      else el.value = String(settings[field]);
    }
  }
  async function saveSettings() {
    const settings = { paceV2: pace };
    for (const field of fields) {
      const el = $(field);
      settings[field] = el.type === "checkbox" ? el.checked : el.value;
    }
    try {
      await api.storage.local.set(settings);
      $("saved").textContent = "Saved in this browser";
      setTimeout(() => { $("saved").textContent = ""; }, 1800);
    } catch {
      $("saved").textContent = "Could not save settings";
    }
  }
  fields.forEach((field) => $(field)?.addEventListener("change", saveSettings));
  document.querySelectorAll(".pace-btn").forEach((btn) => {
    btn.addEventListener("click", () => { pace = btn.dataset.pace; renderPace(); saveSettings(); });
  });

  $("openPanel").addEventListener("click", async () => {
    try {
      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      const tabId = tabs?.[0]?.id;
      if (tabId == null) { $("saved").textContent = "Open the railway site first"; return; }
      let sent = false;
      try {
        const reply = await api.runtime.sendMessage(
          { type: "popupCommand", tabId, command: "openPanel" });
        sent = !!reply?.ok;
      } catch {}
      if (!sent) {
        try {
          await api.tabs.sendMessage(tabId, { type: "openPanel" });
          sent = true;
        } catch {}
      }
      if (sent) window.close();
      else $("saved").textContent = "Open eticket.railway.gov.bd first, then try again";
    } catch {
      $("saved").textContent = "Open eticket.railway.gov.bd first, then try again";
    }
  });

  loadSettings();
})();
