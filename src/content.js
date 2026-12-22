// Rail Split Finder — panel/launcher on Bangladesh Railway e-ticket.
// Design: owner's chosen mockup (cream, orange-brown headings,
// dark-green pill buttons, white rounded cards, Poppins-style type).
(function () {
  if (window.__rsfPanel) return;
  window.__rsfPanel = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const VERSION = api.runtime.getManifest?.().version || "0.3.0";
  const ALL_SEAT_TYPES = ["S_CHAIR", "SNIGDHA", "AC_S", "AC_B",
    "F_CHAIR", "F_BERTH", "SHOVAN", "SHULOV"];

  let search = null;
  let signature = "";
  let lastHref = "";
  let port = null;
  let scanning = false;
  let stopping = false;
  let keepAliveTimer = null;
  let progressHideTimer = null;
  let currentOptionsShown = [];
  let hasResults = false;
  let canCheckMore = false;
  let partialResults = false;
  let lastResultsAt = 0;
  let watchTimer = null;
  let watchUntil = 0;
  let statusText = "Ready";
  let bestOption = null;
  let seatOrder = ["S_CHAIR"];
  let seatWays = null;
  let directSeats = {};
  let trainData = [];
  const knownTrains = new Map();
  const hiddenSignatures = new Set();
  const siteRequestSent = new Set();
  let trainTouched = false;
  let trainObserver = null;
  let panelOpenedByUser = false;
  let settings = {
    paceV2: "fast", autoOpen: true, showLauncher: true, sound: true,
  };

  const host = document.createElement("div");
  host.id = "rail-split-finder";
  host.style.cssText = "position:fixed;top:0;right:0;height:100dvh;z-index:2147483000";
  const root = host.attachShadow({ mode: "open" });
  document.documentElement.appendChild(host);

  root.innerHTML = `
  <style>
    :host{all:initial}
    *{box-sizing:border-box;font-family:Poppins,Arial,sans-serif;color:#1f2933}
    .panel{width:min(440px,100dvw);height:100vh;height:100dvh;overflow-y:auto;background:#f6f3ee;
      padding:14px;display:flex;flex-direction:column;gap:12px;
      box-shadow:-6px 0 24px rgba(0,0,0,.18)}
    .panel.hidden{display:none}
    .head{display:flex;align-items:center;gap:10px;border-bottom:3px solid #c9915a;padding-bottom:10px}
    .title{font-weight:700;font-size:17px;color:#a8682f}
    .sub{font-size:12px;color:#52606d}
    .ver{margin-left:auto;font-size:11px;color:#8a94a0}
    .collapse{border:1px solid #c9bfb0;background:#fff;border-radius:16px;min-height:32px;padding:0 12px;
      cursor:pointer;font-size:12px;display:inline-flex;align-items:center;justify-content:center;line-height:1}
    .tab{position:fixed;top:120px;right:0;background:#1e5c3a;color:#fff;border:0;
      border-radius:16px 0 0 16px;padding:12px 14px;font:600 13px Poppins,Arial;cursor:pointer;display:none;
      box-shadow:0 4px 16px rgba(0,0,0,.2)}
    .tab.show{display:block}
    .c{border:1px solid #e3ddd3;border-radius:10px;background:#fff;padding:12px}
    .controls{display:flex;flex-direction:column;gap:10px}
    .l{display:block;font-size:12px;color:#52606d;font-weight:500;margin-bottom:4px}
    .s{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;min-height:42px;
      border:1px solid #c9bfb0;border-radius:8px;padding:0 10px;background:#fff;
      font:500 13px Poppins,Arial;color:#1f2933;cursor:pointer;text-align:left}
    .s span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    select.s{appearance:none;-webkit-appearance:none;padding-right:34px;
      background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5 11 1.5' fill='none' stroke='%2352606d' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E");
      background-repeat:no-repeat;background-position:right 12px center}
    .chev{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex:0 0 auto}
    .r{display:flex;gap:8px}.r>div{flex:1;min-width:0}
    .m{border:1px solid #1e5c3a;border-radius:8px;margin-top:2px;padding:4px 10px;font-size:13px;background:#f3f8f5;display:none;max-height:45dvh;overflow-y:auto}
    .m.open{display:block}
    .m label{display:flex;gap:8px;align-items:center;min-height:36px;cursor:pointer}
    .m .fare{margin-left:auto;color:#52606d;white-space:nowrap}
    .availability{margin-top:8px}
    .availability-title{font-size:11px;font-weight:600;color:#52606d;margin-bottom:5px}
    .chips{display:flex;flex-wrap:wrap;gap:5px}
    .achip{border:1px solid #d8d0c2;background:#fbfaf7;border-radius:999px;padding:6px 9px;
      font-size:11px;font-weight:600;color:#5f6b76;white-space:nowrap;min-height:32px}
    .achip.good{border-color:#1e5c3a;background:#e8f3ec;color:#1e5c3a}
    button.achip{cursor:pointer;font-family:Poppins,Arial,sans-serif;font-size:11px;font-weight:600;line-height:1.35}
    button.achip.selected{background:#1e5c3a;color:#fff;border-color:#1e5c3a}
    .btn{border:0;border-radius:20px;background:#1e5c3a;color:#fff;font:600 12px Poppins,Arial;
      padding:0 14px;min-height:40px;cursor:pointer;text-decoration:none;
      display:inline-flex;align-items:center;justify-content:center;line-height:1;text-align:center}
    .bookcol{display:flex;flex-direction:column;align-items:center;gap:5px;flex:0 0 auto}
    .bookcol .btn{width:78px;height:36px;padding:0}
    .bookcol .ok{text-align:center;line-height:1.2}
    .btn:disabled{opacity:.5;cursor:default}
    .chip{border:1px solid #1e5c3a;border-radius:20px;padding:0 14px;min-height:36px;
      font:500 12px Poppins,Arial;color:#1e5c3a;background:#fff;cursor:pointer;
      display:inline-flex;align-items:center;justify-content:center;line-height:1;flex:0 0 auto}
    .chip:disabled{opacity:.45;cursor:default}
    .stop{color:#b42318;border-color:#b42318}
    .find{flex:1;font-size:14px}
    .checkmore{width:100%;display:none}
    .checkmore.show{display:inline-flex}
    .progress{background:#c9915a;color:#2b1a08;border-radius:10px;padding:8px 12px;
      font-size:12px;font-weight:500;display:none}
    .progress.show{display:block}
    .bar{height:6px;background:rgba(255,255,255,.45);border-radius:3px;margin-top:6px;overflow:hidden}
    .bar i{display:block;height:100%;background:#1e5c3a;width:0;transition:width .3s}
    .best{border:2px solid #1e5c3a}
    .gapcard{background:#fbeeee;border-color:#e8c4c4}
    .opt-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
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
    .foot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:8px;flex-wrap:wrap}
    .muted{font-size:12px;color:#52606d}
    .msg{font-size:13px;color:#52606d;line-height:1.45}
    label.watch{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:500;cursor:pointer}
    button:focus-visible,a:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #c9915a;outline-offset:2px}
    @media (max-width:600px){
      .panel{width:100dvw;max-width:100dvw;padding:12px;padding-bottom:calc(12px + env(safe-area-inset-bottom))}
      .tab{top:auto;bottom:24px;padding:14px 16px}
      .s,select.s,.btn,.chip{min-height:44px}
      .s,select.s{font-size:16px}
      .r{flex-wrap:wrap}.r>div{flex:1 1 140px}
      .m label{min-height:44px}
      .leg{flex-direction:column;align-items:stretch}
      .bookcol{flex-direction:row;justify-content:space-between;width:100%}
      .bookcol .btn{flex:1;height:44px}
      .head{align-items:flex-start}.title{font-size:16px}.ver{display:none}
      button.achip{min-height:44px;padding:8px 11px}
      .collapse{min-height:44px}
    }
  </style>
  <button class="tab" id="tab" type="button">Rail Split Finder</button>
  <div class="panel" id="panel">
    <div class="head">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#a8682f" stroke-width="2" aria-hidden="true"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/></svg>
      <div><div class="title">Rail Split Finder</div>
      <div class="sub" id="subtitle"></div></div>
      <span class="ver">v${VERSION}</span>
      <button class="collapse" id="collapse" type="button" title="Hide panel">Hide</button>
    </div>
    <div class="c controls">
      <div><label class="l" for="train">Train</label>
        <select class="s" id="train"><option value="all">All trains</option></select></div>
      <div><span class="l">Seat type (first checked is preferred)</span>
        <button class="s" id="seatToggle" type="button" aria-expanded="false" aria-controls="seatMenu"><span id="seatSummary"></span><span class="chev"><svg width="12" height="8" viewBox="0 0 12 8"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="#52606d" stroke-width="1.8" stroke-linecap="round"/></svg></span></button>
        <div class="m" id="seatMenu"></div>
        <div class="availability" id="seatAvailability"></div></div>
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
      <div class="r"><button class="btn find" id="find" type="button">Find tickets</button>
        <button class="chip stop" id="stop" type="button">Stop</button></div>
      <button class="chip checkmore" id="checkMore" type="button">Check more station pairs</button>
    </div>
    <div class="progress" id="progress" role="status" aria-live="polite"><span id="progressText"></span>
      <div class="bar"><i id="progressBar"></i></div></div>
    <div id="results"></div>
    <div class="sig">Made by <a href="https://github.com/thisisazmain"
         target="_blank" rel="noopener">thisisazmain</a> ·
      <a href="https://github.com/thisisazmain/RailSplitFinder/issues"
         target="_blank" rel="noopener">Report a bug / contact</a></div>
  </div>`;

  const $ = (id) => root.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function parseSearch() {
    const params = new URLSearchParams(location.search);
    const fromcity = params.get("fromcity");
    const tocity = params.get("tocity");
    const doj = params.get("doj");
    if (!fromcity || !tocity || !doj) return null;
    return { fromcity, tocity, doj, class: params.get("class") || "S_CHAIR" };
  }
  function signatureFor(s) {
    return s ? [s.fromcity, s.tocity, s.doj, s.class]
      .map((v) => String(v).trim().toLowerCase()).join("|") : "";
  }
  function routeAllowed() {
    const path = location.pathname.toLowerCase();
    if (/login|payment|checkout|account|profile|otp/.test(path)) return false;
    return path === "/" || path.startsWith("/booking");
  }
  function panelVisible() { return !$("panel").classList.contains("hidden"); }
  function showPanel(show) {
    $("panel").classList.toggle("hidden", !show);
    $("tab").classList.toggle("show", !show && routeAllowed());
    publishState();
  }

  function panelState() {
    return {
      version: VERSION, search, signature, status: statusText,
      scanning, canCheckMore, partial: partialResults,
      ways: seatWays, directSeats, bestOption,
      panelVisible: panelVisible(), onRailway: routeAllowed(),
    };
  }
  function publishState() {
    try { port?.postMessage({ type: "state", state: panelState() }); } catch {}
  }

  function renderAvailability() {
    const box = $("seatAvailability");
    if (!search) {
      box.innerHTML = '<div class="availability-title">Search your journey first — seat availability will appear here.</div>';
      return;
    }
    const usingWays = seatWays != null;
    const values = usingWays ? seatWays : directSeats;
    const common = ["S_CHAIR", "SNIGDHA", "AC_S", "AC_B"];
    const types = [...new Set([...seatOrder, ...common, ...ALL_SEAT_TYPES])]
      .filter((t) => seatOrder.includes(t) || common.includes(t) || (values[t] ?? 0) > 0);
    if (!types.length || !Object.keys(values).length) {
      box.innerHTML = '<div class="availability-title">Seat availability will appear here after Find tickets.</div>';
      return;
    }
    const title = usingWays
      ? (partialResults || scanning ? "Available ways found so far" : "Available ways")
      : ($("train").value === "all" ? "Best direct online seats" : "Direct online seats");
    box.innerHTML = `<div class="availability-title">${title}</div><div class="chips">` +
      types.map((t) => {
        const n = values[t] ?? 0;
        const unit = usingWays ? (n === 1 ? "way" : "ways") : (n === 1 ? "seat" : "seats");
        const selected = seatOrder.length === 1 && seatOrder[0] === t;
        return `<button type="button" class="achip${n > 0 ? " good" : ""}${selected ? " selected" : ""}" data-seat-chip="${esc(t)}" title="Show ${esc(t)} options">${esc(t)} · ${n} ${unit}</button>`;
      }).join("") + "</div>";
    box.querySelectorAll("[data-seat-chip]").forEach((chip) => {
      chip.addEventListener("click", () => {
        seatOrder = [chip.dataset.seatChip];
        renderSeatMenu(); renderAvailability(); refilter(); publishState();
      });
    });
  }

  function renderSeatMenu() {
    $("seatSummary").textContent = seatOrder.join(", ") || "Choose seat type";
    const menu = $("seatMenu");
    menu.innerHTML = "";
    for (const type of ALL_SEAT_TYPES) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = seatOrder.includes(type);
      box.addEventListener("change", () => {
        if (box.checked) seatOrder.push(type);
        else seatOrder = seatOrder.filter((t) => t !== type);
        renderSeatMenu(); renderAvailability(); refilter(); publishState();
      });
      label.append(box, document.createTextNode(" " + type));
      const w = document.createElement("span");
      w.className = "fare";
      w.dataset.wayFor = type;
      if (seatWays?.[type] != null) {
        w.textContent = seatWays[type] + (seatWays[type] === 1 ? " way" : " ways");
      }
      label.appendChild(w);
      menu.appendChild(label);
    }
  }
  function updateSeatMenuWays() {
    root.querySelectorAll("[data-way-for]").forEach((el) => {
      const n = seatWays?.[el.dataset.wayFor];
      el.textContent = n == null ? "" : n + (n === 1 ? " way" : " ways");
    });
  }

  function renderTrains() {
    const select = $("train");
    const current = select.value;
    select.innerHTML = "";
    for (const [model, name] of knownTrains) {
      const opt = document.createElement("option");
      opt.value = model; opt.textContent = name;
      select.appendChild(opt);
    }
    const all = document.createElement("option");
    all.value = "all"; all.textContent = "All trains";
    select.appendChild(all);
    if (trainTouched && [...select.options].some((o) => o.value === current)) select.value = current;
    else if (knownTrains.size) select.selectedIndex = 0;
    else select.value = "all";
  }
  function scrapeTrains() {
    if (!search) return 0;
    const text = document.body?.innerText || "";
    let changed = false;
    for (const m of text.matchAll(/([A-Z][A-Z .'-]*\(\d{2,6}\))/g)) {
      const name = m[1].trim().replace(/\s+/g, " ");
      const model = /\((\d+)\)/.exec(name)?.[1];
      if (model && !knownTrains.has(model) && /EXPRESS|MAIL|INTERCITY|LOCAL/.test(name)) {
        knownTrains.set(model, name); changed = true;
      }
    }
    if (changed) renderTrains();
    return knownTrains.size;
  }
  function watchForTrains() {
    trainObserver?.disconnect();
    if (!search) return;
    scrapeTrains();
    let scrapeTimer = null;
    trainObserver = new MutationObserver(() => {
      if (scrapeTimer) return;
      scrapeTimer = setTimeout(() => { scrapeTimer = null; scrapeTrains(); }, 500);
    });
    trainObserver.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => trainObserver?.disconnect(), 20000);
  }

  function setProgress(text, done, total) {
    if (progressHideTimer) { clearTimeout(progressHideTimer); progressHideTimer = null; }
    statusText = text || statusText;
    const box = $("progress");
    if (!text) { box.classList.remove("show"); publishState(); return; }
    box.classList.add("show");
    $("progressText").textContent = text;
    $("progressBar").style.width = total ? `${Math.round((done / total) * 100)}%` : "10%";
    publishState();
  }
  function updateButtons() {
    $("find").disabled = scanning || stopping || !search;
    $("stop").disabled = !scanning && !watchTimer;
    $("checkMore").classList.toggle("show", canCheckMore && !scanning && !!search);
    $("checkMore").disabled = scanning;
    publishState();
  }
  function initialResults() {
    $("results").innerHTML = search
      ? '<div class="c msg">Press <b>Find tickets</b> — I\'ll check carefully and continue automatically after any protective pause. Seats are not held until you book.</div>'
      : '<div class="c msg">Search your journey on the railway site first. Then open this panel on the results page and press <b>Find tickets</b>.</div>';
  }

  function renderOptions(options, meta = {}) {
    currentOptionsShown = options;
    const box = $("results");
    box.innerHTML = "";
    bestOption = options[0] ? {
      trainName: options[0].trainName, tickets: options[0].tickets,
      totalFare: options[0].totalFare, gap: options[0].gap,
    } : null;
    if (!options.length) {
      box.innerHTML = `<div class="c msg">${esc(meta.message ||
        "No option found yet in the checked station pairs. Try Check more, All trains, or more seat types.")}</div>`;
      publishState(); return;
    }
    options.forEach((o, i) => {
      const card = document.createElement("div");
      card.className = "c" + (i === 0 ? " best" : o.gap > 0 ? " gapcard" : "");
      card.style.marginBottom = "12px";
      let html = `<div class="opt-head"><span class="opt-title">${
        i === 0 ? "Best option" : "Other option"} · ${o.tickets} ticket${o.tickets > 1 ? "s" : ""}${
        o.gap ? ", gap" : ""}</span><span class="opt-fare">৳${o.totalFare}</span></div>
        <div class="opt-sub">${esc(o.trainName)} · ${
        o.gap === 0 ? "Covers your whole journey · no gap"
          : `Gap: ${o.gap} station${o.gap > 1 ? "s" : ""} with no ticket`}${
        o.persons > 1 ? ` · total for ${o.persons} persons incl. charges` : " · incl. charges"}</div>`;
      o.legs.forEach((l) => {
        html += `<div class="leg"><div><b>${esc(l.from)} → ${esc(l.to)}</b><br>
          ${esc(l.dateLabel)}${l.timeLabel ? ", " + esc(l.timeLabel) : ""} · ${esc(l.type)} · ৳${l.fare}</div>
          <div class="bookcol"><span class="ok">${l.online} online seat${l.online === 1 ? "" : "s"}</span>
          <a class="btn" target="_blank" rel="noopener" href="${esc(l.bookUrl)}">BOOK</a></div></div>`;
      });
      for (const w of o.warnings) {
        html += w.startsWith("NO TICKET")
          ? `<div class="bad">${esc(w)}</div>` : `<div class="warn">${esc(w)}</div>`;
      }
      html += `<div class="foot"><span class="muted">${
        o.tickets > 1 ? `Buy the scarcest first (${o.scarcest} seat${o.scarcest === 1 ? "" : "s"})` : "Seats are not held until you book"}</span>
        <button class="chip" data-check="${i}" type="button">Check again</button></div>`;
      card.innerHTML = html;
      box.appendChild(card);
    });
    if (meta.partial) {
      const note = document.createElement("div");
      note.className = "c msg";
      note.textContent = "More station pairs remain. Check more can look for other or cheaper options.";
      box.appendChild(note);
    }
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
        startCheckAgain(currentOptionsShown[+btn.dataset.check]);
      });
    });
    publishState();
  }

  function beep() {
    if (!settings.sound) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = 880; gain.gain.value = 0.08;
      osc.connect(gain).connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.6); setTimeout(() => ctx.close?.(), 800);
    } catch {}
  }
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
  function currentOptions() {
    return {
      trainModel: $("train").value,
      seatPreference: [...seatOrder],
      persons: +$("persons").value,
      maxTickets: +$("maxtix").value,
      nearby: +$("nearby").value,
      maxGap: +$("gap").value,
      sortBy: $("sort").value,
      pace: settings.paceV2,
    };
  }
  function updateDirectSeats() {
    directSeats = {};
    const selected = $("train").value;
    for (const train of trainData) {
      if (selected !== "all" && String(train.model) !== String(selected)) continue;
      for (const c of train.classes) {
        directSeats[c.type] = Math.max(directSeats[c.type] ?? 0, c.online);
      }
    }
    renderAvailability();
  }
  function refilter() {
    if (!hasResults && !scanning) return;
    if (!seatOrder.length) {
      renderOptions([], { message: "Choose at least one seat type to see options." });
      setProgress("Choose at least one seat type.", 0, 1);
      return;
    }
    const message = { type: "refilter", searchSignature: signature, options: currentOptions() };
    try {
      ensurePort().postMessage(message);
    } catch {
      port = null;
      try { ensurePort().postMessage(message); } catch {}
    }
  }

  function startKeepAlive() {
    stopKeepAlive();
    keepAliveTimer = setInterval(() => {
      try { port?.postMessage({ type: "keepAlive" }); } catch {}
    }, 20000);
  }
  function stopKeepAlive() {
    if (keepAliveTimer) clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
  function finishScanUi() {
    scanning = false; stopping = false; stopKeepAlive();
  }

  function handleScanMessage(msg) {
    if (msg.type === "popupCommand") {
      if (msg.command === "openPanel") { panelOpenedByUser = true; showPanel(true); }
      if (msg.command === "find") { showPanel(true); startFind(); }
      if (msg.command === "checkMore") { showPanel(true); startCheckMore(); }
      if (msg.command === "stop") stopScan();
      return;
    }
    if (msg.searchSignature && msg.searchSignature !== signature) return;
    if (msg.type === "progress") setProgress(msg.text, msg.done, msg.total);
    if (msg.type === "refilterExpired") setProgress(msg.message, 0, 1);
    if (msg.type === "trains") {
      trainData = msg.trains;
      trainObserver?.disconnect();
      for (const t of msg.trains) knownTrains.set(String(t.model), t.name);
      renderTrains(); updateDirectSeats();
    }
    if (msg.ways) {
      seatWays = msg.ways;
      partialResults = !!msg.partial;
      renderAvailability(); updateSeatMenuWays();
    }
    if (msg.type === "results") {
      hasResults = true;
      canCheckMore = !!msg.canCheckMore;
      partialResults = !!msg.partial;
      const filtered = (msg.options || []).filter((o) =>
        o.legs.every((l) => seatOrder.includes(l.type)));
      renderOptions(filtered, msg);
      if (!filtered.length && !msg.refiltered) {
        $("results").innerHTML =
          '<div class="c msg">No option in the selected seat type(s) yet. ' +
          "Check the available ways above, tick another seat type, or use Check more.</div>";
      }
      if (msg.refiltered && !scanning) {
        setProgress("Updated from your last check — no new search, no extra requests.", 1, 1);
        progressHideTimer = setTimeout(() => setProgress(null, 0, 1), 5000);
      }
      updateButtons();
    }
    if (msg.type === "done") {
      finishScanUi();
      hasResults = true;
      canCheckMore = !!msg.canCheckMore;
      partialResults = !!msg.partial;
      lastResultsAt = Date.now();
      const label = msg.partial ? "Partial check done" : "Done";
      setProgress(msg.checked != null
        ? `${label} — checked ${msg.checked}/${msg.total} station-pair checks (${msg.requests} requests).`
        : msg.message, msg.checked, msg.total);
      const filtered = (msg.options || []).filter((o) =>
        o.legs.every((l) => seatOrder.includes(l.type)));
      renderOptions(filtered, msg);
      renderAvailability();
      updateButtons();
      if ($("watch").checked && !filtered.length) startWatch();
      if ($("watch").checked && filtered.length) {
        beep(); stopWatch(); $("watch").checked = false;
      }
    }
    if (msg.type === "blocked" || msg.type === "error" || msg.type === "stopped") {
      if (!(msg.code === "alreadyChecking" && msg.sameTab && scanning)) finishScanUi();
      if (msg.type === "blocked") canCheckMore = false;
      setProgress(msg.message, 0, 1);
      updateButtons();
      if (msg.type !== "error" || msg.code !== "alreadyChecking") {
        stopWatch(); $("watch").checked = false;
      }
    }
    publishState();
  }

  function ensurePort() {
    if (port) return port;
    port = api.runtime.connect({ name: "rsf" });
    port.onMessage.addListener(handleScanMessage);
    port.onDisconnect.addListener(() => {
      port = null;
      if (scanning || stopping) {
        finishScanUi();
        setProgress("Checking was interrupted. Press Find tickets to start again.", 0, 1);
        updateButtons();
      }
    });
    publishState();
    return port;
  }
  function startFind(extraOptions = {}) {
    if (scanning || stopping) return;
    if (!search) { showPanel(true); setProgress("Search your journey first, then press Find tickets.", 0, 1); return; }
    if (!seatOrder.length) { setProgress("Choose at least one seat type first.", 0, 1); return; }
    ensurePort();
    scanning = true; canCheckMore = false; seatWays = null; partialResults = true;
    startKeepAlive();
    renderAvailability(); updateButtons();
    setProgress("Starting careful check…", 0, 1);
    port.postMessage({ type: "find", search, creds: creds(),
      options: { ...currentOptions(), ...extraOptions } });
  }
  function startCheckMore() {
    if (scanning || !search || !canCheckMore) return;
    ensurePort();
    scanning = true; startKeepAlive(); updateButtons();
    setProgress("Checking more station pairs carefully…", 0, 1);
    port.postMessage({ type: "checkMore", search, creds: creds(), options: currentOptions() });
  }
  function startCheckAgain(option) {
    if (scanning || stopping || !search || !option) return;
    ensurePort();
    scanning = true; startKeepAlive(); updateButtons();
    setProgress("Rechecking only this option's legs…", 0, option.legs.length);
    port.postMessage({
      type: "checkAgain", search, creds: creds(), options: currentOptions(),
      trainModel: option.trainModel,
      legs: option.legs.map((l) => l.pair),
    });
  }
  function stopScan() {
    stopWatch(); $("watch").checked = false;
    if (!scanning) { updateButtons(); return; }
    stopping = true; updateButtons();
    setProgress("Stopping…", 0, 1);
    try { port?.postMessage({ type: "stop", searchSignature: signature }); }
    catch { finishScanUi(); setProgress("Stopped.", 0, 1); updateButtons(); }
  }
  function startWatch() {
    if (watchTimer) return;
    watchUntil = Date.now() + 30 * 60000;
    setProgress("Watching this journey — limited recheck every 5 minutes for up to 30 minutes. Keep this tab open.", 0, 1); updateButtons();
    watchTimer = setInterval(() => {
      if (Date.now() > watchUntil) {
        stopWatch(); $("watch").checked = false;
        setProgress("Watch stopped after 30 minutes.", 0, 1); updateButtons(); return;
      }
      startFind({ watchRecheck: true });
    }, 5 * 60000);
  }
  function stopWatch() { if (watchTimer) clearInterval(watchTimer); watchTimer = null; }

  function resetForSearch() {
    if (scanning || stopping) {
      try { port?.postMessage({ type: "stop", searchSignature: signature }); } catch {}
    }
    stopWatch(); finishScanUi();
    hasResults = false; canCheckMore = false;
    partialResults = false; lastResultsAt = 0; bestOption = null;
    seatWays = null; directSeats = {}; trainData = [];
    knownTrains.clear(); trainTouched = false;
    seatOrder = [ALL_SEAT_TYPES.includes(search?.class) ? search.class : "S_CHAIR"];
    $("watch").checked = false;
    statusText = search ? "Ready" : "Search your journey first";
    $("subtitle").textContent = search
      ? `${search.fromcity} → ${search.tocity} · ${search.doj.replace(/-/g, " ")}`
      : "Search first, then find split tickets";
    renderSeatMenu(); renderAvailability(); renderTrains(); initialResults();
    setProgress(null, 0, 1); updateButtons(); watchForTrains();
  }

  function updateForLocation(force = false) {
    if (!document.documentElement.contains(host)) document.documentElement.appendChild(host);
    if (!force && location.href === lastHref) return;
    const firstLoad = !lastHref;
    lastHref = location.href;
    const nextSearch = parseSearch();
    const nextSignature = signatureFor(nextSearch);
    const changed = nextSignature !== signature;
    search = nextSearch;
    signature = nextSignature;
    if (changed || force) {
      panelOpenedByUser = false;
      resetForSearch();
    }
    host.style.display = routeAllowed() && (search || settings.showLauncher) ? "" : "none";
    if (!routeAllowed()) return;
    if (search && !siteRequestSent.has(signature)) {
      siteRequestSent.add(signature);
      ensurePort();
      try {
        port.postMessage({ type: "siteRequest",
          at: firstLoad ? performance.timeOrigin : Date.now() });
      } catch {}
    }
    const mobile = window.matchMedia?.("(max-width: 600px)").matches;
    if (search && settings.autoOpen && !hiddenSignatures.has(signature) && !mobile) showPanel(true);
    else if (panelOpenedByUser) showPanel(true);
    else showPanel(false);
    publishState();
  }

  $("collapse").addEventListener("click", () => {
    panelOpenedByUser = false;
    if (signature) hiddenSignatures.add(signature);
    showPanel(false);
  });
  $("tab").addEventListener("click", () => {
    panelOpenedByUser = true;
    if (signature) hiddenSignatures.delete(signature);
    showPanel(true);
  });
  $("seatToggle").addEventListener("click", () => {
    const open = $("seatMenu").classList.toggle("open");
    $("seatToggle").setAttribute("aria-expanded", String(open));
  });
  $("train").addEventListener("change", () => {
    trainTouched = true; updateDirectSeats(); refilter(); publishState();
  });
  $("find").addEventListener("click", startFind);
  $("checkMore").addEventListener("click", startCheckMore);
  $("stop").addEventListener("click", stopScan);
  $("watch").addEventListener("change", (e) => {
    if (!e.target.checked) { stopWatch(); updateButtons(); return; }
    if (hasResults && !scanning && !bestOption) startWatch();
    else if (hasResults && bestOption) {
      setProgress("An option is already available above — Watch is not needed.", 1, 1);
      e.target.checked = false;
    }
    updateButtons();
  });
  for (const id of ["persons", "maxtix", "nearby", "gap", "sort"]) {
    $(id).addEventListener("change", refilter);
  }

  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type === "getPanelState") { sendResponse(panelState()); return false; }
    if (msg?.type === "openPanel") { panelOpenedByUser = true; showPanel(true); }
    if (msg?.type === "findFromPopup") { showPanel(true); startFind(); }
    if (msg?.type === "checkMoreFromPopup") { showPanel(true); startCheckMore(); }
    if (msg?.type === "stopFromPopup") stopScan();
    return false;
  });

  async function loadSettings() {
    try {
      const saved = await api.storage.local.get(settings);
      settings = { ...settings, ...saved };
    } catch {}
    resetForSearch();
    updateForLocation(true);
  }
  api.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    for (const [key, change] of Object.entries(changes)) {
      if (key in settings) settings[key] = change.newValue;
    }
    host.style.display = routeAllowed() && (search || settings.showLauncher) ? "" : "none";
    publishState();
  });
  ensurePort();
  loadSettings();
  setInterval(() => updateForLocation(false), 500);
  window.addEventListener("popstate", () => updateForLocation(false));
  window.addEventListener("hashchange", () => updateForLocation(false));
})();
