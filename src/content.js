// Rail Split Finder — panel on the railway search page.
// Design: owner's chosen mockup, reproduced as-is (cream, orange-brown
// headings, dark-green pill buttons, white rounded cards, Poppins).
(function () {
  if (window.__rsfPanel) return;
  const params = new URLSearchParams(location.search);
  const search = {
    fromcity: params.get("fromcity"), tocity: params.get("tocity"),
    doj: params.get("doj"), class: params.get("class") || "S_CHAIR",
  };
  if (!search.fromcity || !search.tocity || !search.doj) return;
  window.__rsfPanel = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const VERSION = "0.2.8";
  let port = null;
  let lastResultsAt = 0;
  let watchTimer = null, watchUntil = 0;
  let hasResults = false;

  const host = document.createElement("div");
  host.id = "rail-split-finder";
  host.style.cssText = "position:fixed;top:0;right:0;height:100vh;z-index:2147483000";
  const root = host.attachShadow({ mode: "open" });
  document.documentElement.appendChild(host);

  root.innerHTML = `
  <style>
    :host{all:initial}
    *{box-sizing:border-box;font-family:Poppins,Arial,sans-serif;color:#1f2933}
    .panel{width:440px;max-width:96vw;height:100vh;overflow-y:auto;background:#f6f3ee;
      padding:14px;display:flex;flex-direction:column;gap:12px;
      box-shadow:-6px 0 24px rgba(0,0,0,.18)}
    .panel.hidden{display:none}
    .head{display:flex;align-items:center;gap:10px;border-bottom:3px solid #c9915a;padding-bottom:10px}
    .title{font-weight:700;font-size:17px;color:#a8682f}
    .sub{font-size:12px;color:#52606d}
    .ver{margin-left:auto;font-size:11px;color:#8a94a0}
    .collapse{border:1px solid #c9bfb0;background:#fff;border-radius:16px;height:28px;padding:0 12px;
      cursor:pointer;font-size:12px;display:inline-flex;align-items:center;justify-content:center;line-height:1}
    .tab{position:fixed;top:120px;right:0;background:#1e5c3a;color:#fff;border:0;
      border-radius:16px 0 0 16px;padding:10px 12px;font:600 13px Poppins,Arial;cursor:pointer;display:none}
    .tab.show{display:block}
    .c{border:1px solid #e3ddd3;border-radius:10px;background:#fff;padding:12px}
    .controls{display:flex;flex-direction:column;gap:10px}
    .l{display:block;font-size:12px;color:#52606d;font-weight:500;margin-bottom:4px}
    .s{display:flex;justify-content:space-between;align-items:center;width:100%;height:42px;
      border:1px solid #c9bfb0;border-radius:8px;padding:0 10px;background:#fff;
      font:500 13px Poppins,Arial;color:#1f2933;cursor:pointer}
    select.s{appearance:none;-webkit-appearance:none;padding-right:34px;
      background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5 11 1.5' fill='none' stroke='%2352606d' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E");
      background-repeat:no-repeat;background-position:right 12px center}
    .chev{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex:0 0 auto}
    .r{display:flex;gap:8px}.r>div{flex:1}
    .m{border:1px solid #1e5c3a;border-radius:8px;margin-top:2px;padding:4px 10px;font-size:13px;background:#f3f8f5;display:none}
    .m.open{display:block}
    .m label{display:flex;gap:8px;align-items:center;min-height:32px;cursor:pointer}
    .m .fare{margin-left:auto;color:#52606d}
    .btn{border:0;border-radius:20px;background:#1e5c3a;color:#fff;font:600 12px Poppins,Arial;
      padding:0 14px;height:40px;cursor:pointer;text-decoration:none;
      display:inline-flex;align-items:center;justify-content:center;line-height:1;text-align:center}
    .bookcol{display:flex;flex-direction:column;align-items:center;gap:5px;flex:0 0 auto}
    .bookcol .btn{width:78px;height:36px;padding:0}
    .bookcol .ok{text-align:center;line-height:1.2}
    .btn:disabled{opacity:.5;cursor:default}
    .chip{border:1px solid #1e5c3a;border-radius:20px;padding:0 14px;height:36px;
      font:500 12px Poppins,Arial;color:#1e5c3a;background:#fff;cursor:pointer;
      display:inline-flex;align-items:center;justify-content:center;line-height:1;flex:0 0 auto}
    .chip:disabled{opacity:.45;cursor:default}
    .stop{color:#b42318;border-color:#b42318}
    .find{flex:1;font-size:14px}
    .progress{background:#c9915a;color:#2b1a08;border-radius:10px;padding:8px 12px;
      font-size:12px;font-weight:500;display:none}
    .progress.show{display:block}
    .bar{height:6px;background:rgba(255,255,255,.45);border-radius:3px;margin-top:6px;overflow:hidden}
    .bar i{display:block;height:100%;background:#1e5c3a;width:0;transition:width .3s}
    .best{border:2px solid #1e5c3a}
    .gapcard{background:#fbeeee;border-color:#e8c4c4}
    .opt-head{display:flex;justify-content:space-between;align-items:center;gap:8px}
    .opt-title{font-size:15px;color:#a8682f;font-weight:700}
    .opt-fare{font-size:18px;color:#1e6b3f;font-weight:700;white-space:nowrap}
    .opt-sub{font-size:12px;color:#52606d;margin:2px 0 6px}
    .leg{display:flex;justify-content:space-between;align-items:center;gap:10px;
      padding:9px 0;border-top:1px solid #eee;font-size:13px;line-height:1.45}
    .ok{color:#1e6b3f;font-weight:600;white-space:nowrap}
    .bad{color:#b42318;font-weight:600;font-size:13px;padding:6px 0}
    .warn{font-size:12px;color:#52606d;padding:3px 0}
    .sig{text-align:center;color:#8a7a63;font-size:12px;margin:10px 0 2px}
    .sig a{color:#a8682f;font-weight:600;text-decoration:none}
    .foot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:8px}
    .muted{font-size:12px;color:#52606d}
    .msg{font-size:13px;color:#52606d}
    label.watch{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:500;cursor:pointer}
  </style>
  <button class="tab" id="tab">Rail Split Finder</button>
  <div class="panel" id="panel">
    <div class="head">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a8682f" stroke-width="2" aria-hidden="true"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/></svg>
      <div><div class="title">Rail Split Finder</div>
      <div class="sub" id="subtitle"></div></div>
      <span class="ver">v${VERSION}</span>
      <button class="collapse" id="collapse" title="Hide panel">Hide</button>
    </div>
    <div class="c controls">
      <div><label class="l" for="train">Train</label>
        <select class="s" id="train"><option value="all">All trains</option></select></div>
      <div><span class="l">Seat type (first checked is preferred)</span>
        <button class="s" id="seatToggle" type="button"><span id="seatSummary"></span><span class="chev"><svg width="12" height="8" viewBox="0 0 12 8"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="#52606d" stroke-width="1.8" stroke-linecap="round"/></svg></span></button>
        <div class="m" id="seatMenu"></div></div>
      <div class="r">
        <div><label class="l" for="persons">Persons</label>
          <select class="s" id="persons"><option>1</option><option>2</option><option>3</option><option>4</option></select></div>
        <div><label class="l" for="maxtix">Max tickets</label>
          <select class="s" id="maxtix"><option value="3">Up to 3</option><option value="2">Up to 2</option><option value="1">1 only</option></select></div>
      </div>
      <div class="r">
        <div><label class="l" for="nearby">Nearby stations</label>
          <select class="s" id="nearby"><option value="2">Up to 2 away</option><option value="1">Up to 1 away</option><option value="0">Off</option></select></div>
        <div><label class="l" for="gap">Gap with no ticket</label>
          <select class="s" id="gap"><option value="2">Up to 2 stations</option><option value="1">Up to 1 station</option><option value="0">None</option></select></div>
      </div>
      <div><label class="l" for="sort">Sort by</label>
        <select class="s" id="sort"><option value="best">Best match</option><option value="cheapest">Cheapest</option><option value="fewest">Fewest tickets</option></select></div>
      <label class="watch"><input type="checkbox" id="watch"> Watch this journey and alert me</label>
      <div class="r"><button class="btn find" id="find">Find tickets</button>
        <button class="chip stop" id="stop">Stop</button></div>
    </div>
    <div class="progress" id="progress"><span id="progressText"></span>
      <div class="bar"><i id="progressBar"></i></div></div>
    <div id="results"><div class="c msg">Press <b>Find tickets</b> — I'll check split tickets for your search, carefully and slowly to protect your ID. Seats are not held until you book.</div></div>
    <div class="sig">Made by <b>Azmain</b> ·
      <a href="https://github.com/thisisazmain/RailSplitFinder/issues"
         target="_blank" rel="noopener">Report a bug / contact</a></div>
  </div>`;

  const $ = (id) => root.getElementById(id);
  $("subtitle").textContent =
    `${search.fromcity} → ${search.tocity} · ${search.doj.replace(/-/g, " ")}`;

  // Seat types: start with searched class preferred; refreshed after
  // the first Find with real classes/fares from the API.
  const ALL_SEAT_TYPES = ["S_CHAIR", "SNIGDHA", "AC_S", "AC_B",
    "F_CHAIR", "F_BERTH", "SHOVAN", "SHULOV"];
  let seatOrder = [search.class];
  const seatFares = {};
  let seatWays = {};
  function renderSeats() {
    $("seatSummary").textContent = seatOrder.join(", ") || "Choose seat type";
    $("seatMenu").innerHTML = "";
    const known = [...new Set([search.class, ...ALL_SEAT_TYPES,
      ...seatOrder, ...Object.keys(seatFares)])];
    for (const type of known) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = seatOrder.includes(type);
      box.addEventListener("change", () => {
        if (box.checked) seatOrder.push(type);
        else seatOrder = seatOrder.filter((t) => t !== type);
        renderSeats();
        refilter();
      });
      label.append(box, document.createTextNode(" " + type));
      if (seatWays[type] != null) {
        const w = document.createElement("span");
        w.className = "fare";
        w.textContent = seatWays[type] + (seatWays[type] === 1 ? " way" : " ways");
        label.appendChild(w);
      }
      $("seatMenu").appendChild(label);
    }
  }
  renderSeats();
  $("seatToggle").addEventListener("click", () => $("seatMenu").classList.toggle("open"));

  // Train choices are primary: each train by name first, then
  // "All trains" as an option in the same dropdown. Names are read
  // from the page (no extra request before Find), watching for the
  // results to finish loading.
  const knownTrains = new Map(); // model -> name
  let trainTouched = false;
  $("train").addEventListener("change", () => { trainTouched = true; });
  function renderTrains() {
    const select = $("train");
    const current = select.value;
    select.innerHTML = "";
    for (const [model, name] of knownTrains) {
      const opt = document.createElement("option");
      opt.value = model;
      opt.textContent = name;
      select.appendChild(opt);
    }
    const all = document.createElement("option");
    all.value = "all";
    all.textContent = "All trains";
    select.appendChild(all);
    if (trainTouched && [...select.options].some((o) => o.value === current)) {
      select.value = current;
    } else if (knownTrains.size) {
      select.selectedIndex = 0; // primary: first train by name
    } else {
      select.value = "all";
    }
  }
  function scrapeTrains() {
    const text = document.body?.innerText || "";
    let changed = false;
    for (const m of text.matchAll(/([A-Z][A-Z .'-]*\(\d{3}\))/g)) {
      const name = m[1].trim().replace(/\s+/g, " ");
      const model = /\((\d+)\)/.exec(name)?.[1];
      if (model && !knownTrains.has(model) && /EXPRESS|MAIL|INTERCITY|LOCAL/.test(name)) {
        knownTrains.set(model, name);
        changed = true;
      }
    }
    if (changed) renderTrains();
    return knownTrains.size;
  }
  renderTrains();
  scrapeTrains();
  const trainObserver = new MutationObserver(() => {
    if (scrapeTrains() > 0) trainObserver.disconnect();
  });
  trainObserver.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => trainObserver.disconnect(), 20000);

  $("collapse").addEventListener("click", () => {
    $("panel").classList.add("hidden"); $("tab").classList.add("show");
  });
  $("tab").addEventListener("click", () => {
    $("panel").classList.remove("hidden"); $("tab").classList.remove("show");
  });

  function creds() {
    const clean = (v) => (v || "").replace(/^"|"$/g, "");
    try {
      return {
        token: clean(localStorage.getItem("token")),
        uudid: clean(localStorage.getItem("uudid")),
        ssdk: clean(localStorage.getItem("ssdk")),
      };
    } catch { return { token: "", uudid: "", ssdk: "" }; }
  }

  function setProgress(text, done, total) {
    const box = $("progress");
    if (!text) { box.classList.remove("show"); return; }
    box.classList.add("show");
    $("progressText").textContent = text;
    $("progressBar").style.width = total ? `${Math.round((done / total) * 100)}%` : "10%";
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderOptions(options, meta = {}) {
    const box = $("results");
    box.innerHTML = "";
    if (!options.length) {
      box.innerHTML = `<div class="c msg">${esc(meta.message ||
        "No option found in the checked pairs. Try All trains, more seat types, or check again later — seats open up when payments fail.")}</div>`;
      return;
    }
    options.forEach((o, i) => {
      const card = document.createElement("div");
      card.className = "c" + (i === 0 ? " best" : o.gap > 0 ? " gapcard" : "");
      card.style.marginBottom = "12px";
      const scarcestIdx = o.legs.reduce((mi, l, li) =>
        l.online < o.legs[mi].online ? li : mi, 0);
      let html = `<div class="opt-head"><span class="opt-title">${
        i === 0 ? "Best option" : "Other option"} · ${o.tickets} ticket${o.tickets > 1 ? "s" : ""}${
        o.gap ? ", gap" : ""}</span><span class="opt-fare">৳${o.totalFare}</span></div>
        <div class="opt-sub">${esc(o.trainName)} · ${
        o.gap === 0 ? "Covers your whole journey · no gap"
          : `Gap: ${o.gap} station${o.gap > 1 ? "s" : ""} with no ticket`}${
        o.persons > 1 ? ` · total for ${o.persons} persons incl. charges` : " · incl. charges"}</div>`;
      o.legs.forEach((l, li) => {
        html += `<div class="leg"><div><b>${esc(l.from)} → ${esc(l.to)}</b><br>
          ${esc(l.dateLabel)}${l.timeLabel ? ", " + esc(l.timeLabel) : ""} · ${esc(l.type)} · ৳${l.fare}</div>
          <div class="bookcol"><span class="ok">${l.online} online seat${l.online === 1 ? "" : "s"}</span>
          <a class="btn" target="_blank" rel="noopener" href="${esc(l.bookUrl)}">BOOK</a></div></div>`;
        if (li === scarcestIdx && o.tickets > 1) { /* marker below */ }
      });
      for (const w of o.warnings) {
        html += w.startsWith("NO TICKET")
          ? `<div class="bad">${esc(w)}</div>` : `<div class="warn">${esc(w)}</div>`;
      }
      html += `<div class="foot"><span class="muted">${
        o.tickets > 1 ? `Buy the scarcest first (${o.scarcest} seat${o.scarcest === 1 ? "" : "s"})` : "Seats are not held until you book"}</span>
        <button class="chip" data-check="${i}">Check again</button></div>`;
      card.innerHTML = html;
      box.appendChild(card);
    });
    if (meta.failed) {
      const note = document.createElement("div");
      note.className = "c msg";
      note.textContent = `${meta.failed} check(s) couldn't be completed — shown results may be incomplete.`;
      box.appendChild(note);
    }
    box.querySelectorAll("[data-check]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const wait = 120000 - (Date.now() - lastResultsAt);
        if (wait > 0) {
          setProgress(`Check again is locked to protect your ID — try in ${Math.ceil(wait / 1000)}s`, 0, 1);
          return;
        }
        startFind();
      });
    });
  }

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = 880; gain.gain.value = 0.08;
      osc.connect(gain).connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.6);
    } catch {}
  }

  function currentOptions() {
    return {
      trainModel: $("train").value,
      seatPreference: [...seatOrder],
      persons: +$("persons").value,
      maxTickets: +$("maxtix").value,
      nearby: +$("nearby").value,
      maxGap: +$("gap").value,
      sortBy: $("sort").value,
    };
  }
  function refilter() {
    if (!hasResults || !port) return;
    try { port.postMessage({ type: "refilter", options: currentOptions() }); } catch {}
  }

  function startFind() {
    if (!seatOrder.length) { setProgress("Choose at least one seat type first.", 0, 1); return; }
    if (port) { try { port.disconnect(); } catch {} }
    port = api.runtime.connect({ name: "rsf" });
    $("find").disabled = true;
    setProgress("Starting…", 0, 1);
    port.onMessage.addListener((msg) => {
      if (msg.type === "progress") setProgress(msg.text, msg.done, msg.total);
      if (msg.type === "trains") {
        for (const t of msg.trains) {
          knownTrains.set(String(t.model), t.name);
          for (const c of t.classes) seatFares[c.type] = c.fare;
        }
        renderTrains();
        renderSeats();
      }
      if (msg.ways) { seatWays = msg.ways; renderSeats(); }
      if (msg.type === "results") {
        hasResults = true;
        const filtered = (msg.options || []).filter((o) =>
          o.legs.every((l) => seatOrder.includes(l.type)));
        renderOptions(filtered, msg);
        if (!filtered.length) {
          $("results").innerHTML =
            '<div class="empty">No option in the selected seat type(s) ' +
            "from your last check. Tick another seat type, or press " +
            "Find tickets to check again.</div>";
        }
        if (msg.refiltered) setProgress(
          "Updated from your last check — no new search, no extra requests.", 1, 1);
      }
      if (msg.type === "done") {
        lastResultsAt = Date.now();
        hasResults = true;
        setProgress(msg.checked != null
          ? `Done — checked ${msg.checked}/${msg.total} pairs (${msg.requests} requests).` : null,
          msg.checked, msg.total);
        renderOptions(msg.options, msg);
        $("find").disabled = false;
        if ($("watch").checked && !msg.options.length) startWatch();
        if ($("watch").checked && msg.options.length) { beep(); stopWatch(); }
      }
      if (msg.type === "blocked" || msg.type === "error" || msg.type === "stopped") {
        setProgress(msg.message, 0, 1);
        $("find").disabled = false;
        stopWatch();
      }
    });
    port.postMessage({
      type: "find", search, creds: creds(),
      options: currentOptions(),
    });
  }

  function startWatch() {
    stopWatch();
    watchUntil = Date.now() + 30 * 60000;
    setProgress("Watching this journey — rechecking carefully every 5 minutes for up to 30 minutes. Keep this tab open.", 0, 1);
    watchTimer = setInterval(() => {
      if (Date.now() > watchUntil) { stopWatch(); setProgress("Watch stopped after 30 minutes.", 0, 1); return; }
      startFind();
    }, 5 * 60000);
  }
  function stopWatch() { if (watchTimer) clearInterval(watchTimer); watchTimer = null; }

  $("find").addEventListener("click", startFind);
  $("stop").addEventListener("click", () => {
    stopWatch();
    try { port?.postMessage({ type: "stop" }); } catch {}
    $("find").disabled = false;
    setProgress("Stopped.", 0, 1);
  });
  $("watch").addEventListener("change", (e) => { if (!e.target.checked) stopWatch(); });
  for (const id of ["persons", "maxtix", "nearby", "gap", "sort"]) {
    $(id).addEventListener("change", refilter);
  }
})();
