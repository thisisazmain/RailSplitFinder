// Rail Split Finder — background engine.
// Manual Find only. One request at a time, Settings timing presets,
// automatic continuation after protective pauses, and stop on any
// block response with no retry. Credentials are never stored here.
import {
  SAFETY, RequestBudget, parseApiDate, formatApiDate, formatIsoDate,
  parseSearchResponse, parseRoutesResponse, findStationIndex,
  stopDayOffsets, legDate, candidatePairs, buildOptions, rankOptions,
  optionWarnings, displayStation, formatMinutes, bookUrl,
  searchSignature, shouldStopQuickPhase,
} from "./core.js";

const api = globalThis.browser ?? globalThis.chrome;
const BASE = "https://railspaapi.shohoz.com/v1.0/web";
const budget = new RequestBudget();
const seatCache = new Map();  // cleared on every fresh Find
const routeCache = new Map(); // train routes only; session + date key
let deviceKey = null;         // rotated by API if present; memory only
let deviceKeyFor = "";        // account/device fingerprint for deviceKey
let activeSession = null;
const sessionsByTab = new Map();
const panelPorts = new Map();
const tabStates = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class BlockedError extends Error {}
class CheckError extends Error {}

async function apiRequest(path, { method = "GET", body = null, creds, session, batch = false } = {}) {
  const signal = session?.signal;
  let announcedPause = false;
  for (;;) {
    if (signal?.stopped) throw new CheckError("stopped");
    if (budget.lockedRemaining(Date.now()) > 0) {
      throw new BlockedError("protective lock");
    }
    const wait = budget.waitMs(Date.now());
    if (wait <= 0) break;
    // Announce only a real protective pause, but once announced keep
    // counting through the final seconds instead of freezing at 10s.
    if (wait > 10000) announcedPause = true;
    if (announcedPause) signal?.onWait?.(Math.ceil(wait / 1000));
    await sleep(Math.min(wait, 500));
  }
  const headers = { "Content-Type": "application/json" };
  if (creds?.token) headers.Authorization = `Bearer ${creds.token}`;
  if (creds?.uudid) headers["X-Device-Id"] = creds.uudid;
  const fingerprint = `${creds?.uudid || ""}|${creds?.ssdk || ""}`;
  if (deviceKey && deviceKeyFor !== fingerprint) deviceKey = null;
  const key = deviceKey || creds?.ssdk;
  if (key) headers["X-Device-Key"] = key;
  budget.record(Date.now(), { batch });
  if (session) {
    session.requests++;
    if (batch) session.pairRequests++;
  }
  let res;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    if (signal) signal.abort = () => ctrl.abort();
    try {
      res = await fetch(BASE + path, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
    } finally { clearTimeout(timer); }
  } catch {
    if (signal?.stopped) throw new CheckError("stopped");
    throw new CheckError("network");
  }
  if (res.status === 429 || res.status === 403) {
    budget.lockForBlock(Date.now());
    throw new BlockedError(`status ${res.status}`);
  }
  if (!res.ok) throw new CheckError(`status ${res.status}`);
  const json = await res.json().catch(() => null);
  if (!json) throw new CheckError("bad response");
  const rotated = json?.data?.device_key;
  if (rotated) {
    deviceKey = rotated; // memory only, never stored/logged
    deviceKeyFor = fingerprint;
  }
  return json;
}

function pairCacheKey(fromCity, toCity, date) {
  return `s|${fromCity}|${toCity}|${formatApiDate(date)}`;
}

async function searchPair(fromCity, toCity, date, creds, session) {
  const key = pairCacheKey(fromCity, toCity, date);
  if (seatCache.has(key)) return seatCache.get(key);
  const q = new URLSearchParams({
    from_city: fromCity, to_city: toCity, date_of_journey: formatApiDate(date),
    seat_class: "ALL",
  });
  const json = await apiRequest(`/bookings/search-trips-v2?${q}`, { creds, session, batch: true });
  const trains = parseSearchResponse(json);
  seatCache.set(key, trains);
  return trains;
}

async function trainRoute(model, date, creds, session) {
  const key = `r|${model}|${formatIsoDate(date)}`;
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached.route;
  const json = await apiRequest("/train-routes", {
    method: "POST", creds, session,
    body: { model: String(model), departure_date_time: formatIsoDate(date) },
  });
  const route = parseRoutesResponse(json);
  routeCache.set(key, { route, at: Date.now() });
  return route;
}

function presentOptions(all, sortBy) {
  return rankOptions(all, sortBy).slice(0, 8).map((o, i) => ({
    rank: i,
    trainName: o.trainName,
    trainModel: o.trainModel,
    tickets: o.tickets,
    gap: o.gap,
    totalFare: o.totalFare,
    persons: o.persons,
    scarcest: o.scarcest,
    warnings: o.warnings,
    legs: o.legs.map((l) => ({
      from: displayStation(l.fromCity), to: displayStation(l.toCity),
      dateLabel: l.dateLabel, timeLabel: l.timeLabel, type: l.type,
      fare: l.fare, online: l.online, bookUrl: l.bookUrl,
      pair: { fromCity: l.fromCity, toCity: l.toCity, date: l.dateIso },
    })),
  }));
}

function rawOptions(session, options = session.options) {
  const cacheKey = JSON.stringify({
    v: session.legsVersion || 0,
    trainModel: options.trainModel, persons: options.persons,
    maxTickets: options.maxTickets, nearby: options.nearby,
    maxGap: options.maxGap, seatPreference: options.seatPreference,
  });
  session.optionCache ||= new Map();
  if (session.optionCache.has(cacheKey)) return session.optionCache.get(cacheKey);
  const all = [];
  const contexts = options.trainModel === "all"
    ? session.contexts
    : session.contexts.filter((c) => String(c.train.model) === String(options.trainModel));
  for (const ctx of contexts) {
    const opts = buildOptions({
      legs: session.legsByTrain.get(ctx.train.model),
      fromIdx: ctx.fromIdx, toIdx: ctx.toIdx,
      persons: options.persons, maxTickets: options.maxTickets,
      nearby: options.nearby, maxGap: options.maxGap,
      seatPreference: options.seatPreference,
    });
    for (const o of opts) {
      o.trainName = ctx.train.name;
      o.trainModel = ctx.train.model;
      o.warnings = optionWarnings(o, ctx);
      for (const l of o.legs) {
        l.fromCity = ctx.stops[l.fromIdx].city;
        l.toCity = ctx.stops[l.toIdx].city;
        const d = legDate(ctx.stops, ctx.offsets, ctx.fromIdx, l.fromIdx, session.searchDate);
        l.dateIso = formatApiDate(d);
        l.dateLabel = formatApiDate(d).replace(/-/g, " ");
        l.timeLabel = formatMinutes(ctx.stops[l.fromIdx].departure);
        l.bookUrl = bookUrl({ fromCity: l.fromCity, toCity: l.toCity, date: d, seatClass: l.type });
      }
      all.push(o);
    }
  }
  session.optionCache.set(cacheKey, all);
  return all;
}

const ALL_TYPES = ["S_CHAIR","SNIGDHA","AC_S","AC_B","F_CHAIR","F_BERTH","SHOVAN","SHULOV"];
function waysPerType(session, options = session.options) {
  const ways = {};
  for (const type of ALL_TYPES) {
    // Count before presentation slicing, so ways are never capped at 8.
    ways[type] = rawOptions(session, { ...options, seatPreference: [type] }).length;
  }
  return ways;
}

function send(session, message) {
  try { session.port?.postMessage({ ...message, searchSignature: session.signature }); } catch {}
}

function emit(session, type = "results", extra = {}) {
  const raw = rawOptions(session);
  send(session, {
    type,
    options: presentOptions(raw, session.options.sortBy),
    ways: waysPerType(session),
    checked: session.checked,
    total: session.pairs.length,
    failed: session.failed,
    requests: session.requests,
    phase: session.phase,
    partial: session.nextPairIndex < session.pairs.length,
    canCheckMore: session.nextPairIndex < session.pairs.length,
    ...extra,
  });
  return raw;
}

function updateLegsFromResult(session, pair, result, onlyModel = null) {
  let changed = false;
  for (const ctx of session.contexts) {
    if (onlyModel != null && String(ctx.train.model) !== String(onlyModel)) continue;
    const train = result.find((t) => String(t.model) === String(ctx.train.model));
    if (!train) continue;
    const a = findStationIndex(ctx.stops, pair.fromCity);
    const b = findStationIndex(ctx.stops, pair.toCity);
    if (a < 0 || b < 0) continue;
    const legs = session.legsByTrain.get(ctx.train.model);
    const existing = legs.find((l) => l.fromIdx === a && l.toIdx === b);
    if (existing) existing.classes = train.classes;
    else legs.push({ fromIdx: a, toIdx: b, classes: train.classes });
    changed = true;
  }
  if (changed) {
    session.legsVersion = (session.legsVersion || 0) + 1;
    session.optionCache?.clear();
  }
}

async function processPair(session, pair, creds) {
  session.signal.done = session.checked;
  session.signal.total = session.pairs.length;
  send(session, {
    type: "progress",
    text: `Checking station-pair ${session.checked + 1}/${session.pairs.length}: ` +
      `${displayStation(pair.fromCity)} → ${displayStation(pair.toCity)} (${formatApiDate(pair.date)})`,
    done: session.checked, total: session.pairs.length, requests: session.requests,
  });
  try {
    const result = await searchPair(pair.fromCity, pair.toCity, pair.date, creds, session);
    updateLegsFromResult(session, pair, result);
  } catch (e) {
    if (e instanceof BlockedError || session.signal.stopped) throw e;
    session.failed++; // "couldn't check" — never shown as no seat
  }
  session.checked++;
  session.nextPairIndex++;
}

async function runPhase(session, creds, phase, { emitDone = true } = {}) {
  session.phase = phase;
  session.phaseError = false;
  session.running = true;
  activeSession = session;
  try {
    while (session.nextPairIndex < session.pairs.length) {
      if (session.signal.stopped) throw new CheckError("stopped");
      const pair = session.pairs[session.nextPairIndex];
      if (phase === "quick" && session.options.watchRecheck &&
          session.checked >= SAFETY.watchMaxPairs) break;
      const cached = seatCache.has(pairCacheKey(pair.fromCity, pair.toCity, pair.date));
      if (phase === "quick" && !cached &&
          session.pairRequests >= SAFETY.quickPhaseMaxPairChecks) break;
      await processPair(session, pair, creds);
      const raw = emit(session, "results");
      if (phase === "quick" && session.options.watchRecheck &&
          shouldStopQuickPhase(raw)) break;
    }
    const raw = rawOptions(session);
    if (emitDone) {
      emit(session, "done", {
        message: session.nextPairIndex < session.pairs.length
          ? "More station pairs remain. Check more can look for other or cheaper options."
          : undefined,
      });
    }
    return raw;
  } catch (e) {
    session.phaseError = true;
    if (e instanceof BlockedError) {
      send(session, { type: "blocked",
        message: "The railway site asked to slow down. Stopped everything to protect your ID. Please wait 10 minutes before trying again." });
    } else if (session.signal.stopped) {
      send(session, { type: "stopped", message: "Stopped." });
    } else {
      send(session, { type: "error",
        message: `Couldn't check just now (${e.message}). Please try again in a little while.` });
    }
    return [];
  } finally {
    session.running = false;
    if (activeSession === session) activeSession = null;
  }
}

async function startScan(msg, port, tabId) {
  if (activeSession?.running) {
    try { port.postMessage({ type: "error", code: "alreadyChecking",
      sameTab: activeSession.tabId === tabId,
      message: activeSession.tabId === tabId
        ? "Rail Split Finder is already checking this journey."
        : "Rail Split Finder is already checking in another tab. Stop it there first to protect your ID." }); } catch {}
    return;
  }
  const { search, options, creds } = msg;
  const paces = {
    balanced: {},
    fast: { batchSize: 8, batchPauseMs: 35000, maxPerMinute: 12 },
    gentle: { minSpacingMs: 8200, batchSize: Infinity, batchPauseMs: 0 },
  };
  budget.configure(paces[options.pace] || {});
  const session = {
    tabId, port, search, options, planOptions: { ...options },
    signature: searchSignature(search),
    signal: { stopped: false, done: 0, total: 1 },
    contexts: [], pairs: [], legsByTrain: new Map(),
    checked: 0, nextPairIndex: 0, failed: 0, requests: 0, pairRequests: 0,
    legsVersion: 0, optionCache: new Map(), lastDoneAt: 0,
    phase: "quick", running: true, searchDate: parseApiDate(search.doj),
  };
  session.signal.onWait = (secs) => send(session, {
    type: "progress", pause: true,
    text: `Pausing to protect your ID — continuing in ${secs}s`,
    done: session.checked, total: session.pairs.length || 1,
    requests: session.requests,
  });
  sessionsByTab.set(tabId, session);
  activeSession = session;

  if (!session.searchDate) {
    send(session, { type: "error", message: "Could not read your search date." });
    session.running = false; activeSession = null; return;
  }
  if (!creds?.token) {
    send(session, { type: "error",
      message: "Please log in on the railway site first, then press Find tickets." });
    session.running = false; activeSession = null; return;
  }

  if (budget.lockedRemaining(Date.now()) > 0) {
    const mins = Math.ceil(budget.lockedRemaining(Date.now()) / 60000);
    send(session, { type: "blocked",
      message: `Protective lock is active. Please wait about ${mins} minute${mins === 1 ? "" : "s"} before trying again.` });
    session.running = false; activeSession = null; return;
  }
  seatCache.clear(); // fresh seat data every Find; routes stay cached
  try {
    send(session, { type: "progress", text: "Checking your trains…",
      done: 0, total: 1, requests: 0 });
    const trains = await searchPair(search.fromcity, search.tocity,
      session.searchDate, creds, session);
    if (!trains.length) {
      session.pairs = [];
      emit(session, "done", { message: "No trains found for this search." });
      session.running = false; activeSession = null; return;
    }
    send(session, { type: "trains", trains: trains.map((t) => ({
      name: t.name, model: t.model,
      classes: t.classes.map((c) => ({ type: c.type, fare: c.fare, online: c.online })),
    })) });

    const chosen = options.trainModel === "all"
      ? trains
      : trains.filter((t) => String(t.model) === String(options.trainModel));
    if (!chosen.length) {
      session.pairs = [];
      emit(session, "done", {
        message: "The selected train was not returned for this search. Choose All trains or another train, then press Find tickets.",
      });
      session.running = false; activeSession = null; return;
    }
    const useTrains = chosen;
    for (const train of useTrains) {
      if (session.signal.stopped) throw new CheckError("stopped");
      const route = await trainRoute(train.model, session.searchDate, creds, session);
      const fromIdx = findStationIndex(route.stops, search.fromcity);
      const toIdx = findStationIndex(route.stops, search.tocity);
      if (fromIdx < 0 || toIdx < 0 || toIdx <= fromIdx) continue;
      session.contexts.push({ train, stops: route.stops, fromIdx, toIdx,
        offsets: stopDayOffsets(route.stops) });
    }
    if (!session.contexts.length) {
      session.pairs = [];
      emit(session, "done", { message: "Could not match your stations on the train route." });
      session.running = false; activeSession = null; return;
    }

    // Shared pair list across trains: one pair-check returns all trains.
    // Interleave candidates so All trains does not spend the whole cap
    // on the first train's unique split stations.
    const perTrainPairs = session.contexts.map((ctx) =>
      candidatePairs({
        stops: ctx.stops, fromIdx: ctx.fromIdx, toIdx: ctx.toIdx,
        nearby: options.nearby, maxGap: options.maxGap,
        maxTickets: options.maxTickets,
      }).map((p) => {
        const date = legDate(ctx.stops, ctx.offsets, ctx.fromIdx, p.fromIdx, session.searchDate);
        return {
          fromCity: ctx.stops[p.fromIdx].city,
          toCity: ctx.stops[p.toIdx].city,
          date, phase: p.phase,
        };
      }));
    const pairMap = new Map();
    const maxCandidates = Math.max(0, ...perTrainPairs.map((x) => x.length));
    for (let i = 0; i < maxCandidates; i++) {
      for (const list of perTrainPairs) {
        const pair = list[i];
        if (!pair) continue;
        const key = `${pair.fromCity}|${pair.toCity}|${formatApiDate(pair.date)}`;
        const existing = pairMap.get(key);
        if (!existing) pairMap.set(key, pair);
        else if (pair.phase === "quick") existing.phase = "quick";
      }
    }
    session.pairs = [...pairMap.values()].slice(0, SAFETY.maxPairsPerJourney);
    session.legsByTrain = new Map(session.contexts.map((c) => [c.train.model, []]));
    session.running = false;
    const quickRaw = await runPhase(session, creds, "quick", { emitDone: false });
    if (options.watchRecheck && !session.signal.stopped && !session.phaseError) {
      emit(session, "done", {
        message: session.nextPairIndex < session.pairs.length
          ? "Watch recheck done — only the most useful pairs were checked."
          : undefined,
      });
      session.lastDoneAt = Date.now();
    } else if (!session.signal.stopped && !session.phaseError &&
        session.nextPairIndex < session.pairs.length) {
      // Do not stop at 7/24. Continue the same
      // manual Find automatically; apiRequest shows the protective
      // countdown while the per-minute budget refills.
      send(session, { type: "progress", pause: true,
        text: "Continuing automatically after the protective pause…",
        done: session.checked, total: session.pairs.length,
        requests: session.requests });
      await runPhase(session, creds, "more");
      if (!session.phaseError) session.lastDoneAt = Date.now();
    } else if (!session.signal.stopped && !session.phaseError) {
      emit(session, "done", {
        message: session.nextPairIndex < session.pairs.length
          ? "More station pairs remain. Check more can look for other or cheaper options."
          : undefined,
      });
      session.lastDoneAt = Date.now();
    }
  } catch (e) {
    session.running = false;
    if (activeSession === session) activeSession = null;
    if (e instanceof BlockedError) {
      send(session, { type: "blocked",
        message: "The railway site asked to slow down. Stopped everything to protect your ID. Please wait 10 minutes before trying again." });
    } else if (session.signal.stopped) {
      send(session, { type: "stopped", message: "Stopped." });
    } else {
      send(session, { type: "error",
        message: `Couldn't check just now (${e.message}). Please try again in a little while.` });
    }
  }
}

async function checkMore(msg, port, tabId) {
  const session = sessionsByTab.get(tabId);
  if (!session || session.signature !== searchSignature(msg.search)) {
    try { port.postMessage({ type: "error",
      message: "This check has expired. Press Find tickets to start again." }); } catch {}
    return;
  }
  if (activeSession?.running) {
    try { port.postMessage({ type: "error", code: "alreadyChecking",
      sameTab: activeSession.tabId === tabId,
      message: "Rail Split Finder is already checking. Please wait or press Stop." }); } catch {}
    return;
  }
  if (budget.lockedRemaining(Date.now()) > 0) {
    session.port = port;
    const mins = Math.ceil(budget.lockedRemaining(Date.now()) / 60000);
    send(session, { type: "blocked",
      message: `Protective lock is active. Please wait about ${mins} minute${mins === 1 ? "" : "s"} before trying again.` });
    return;
  }
  if (String(msg.options.trainModel) !== String(session.planOptions.trainModel) ||
      msg.options.nearby !== session.planOptions.nearby ||
      msg.options.maxTickets !== session.planOptions.maxTickets ||
      msg.options.maxGap !== session.planOptions.maxGap) {
    session.port = port;
    send(session, { type: "error",
      message: "Train, nearby-station, max-ticket, or gap settings changed. Press Find tickets for a fresh check." });
    return;
  }
  if (!msg.creds?.token) {
    session.port = port;
    send(session, { type: "error",
      message: "Please log in on the railway site first, then press Check more." });
    return;
  }
  session.port = port;
  session.options = msg.options;
  session.signal.stopped = false;
  await runPhase(session, msg.creds, "more");
  if (!session.phaseError) session.lastDoneAt = Date.now();
}

async function checkAgain(msg, port, tabId) {
  const session = sessionsByTab.get(tabId);
  if (!session || session.signature !== searchSignature(msg.search)) {
    try { port.postMessage({ type: "error",
      message: "This check has expired. Press Find tickets to start again." }); } catch {}
    return;
  }
  session.port = port;
  if (activeSession?.running) {
    send(session, { type: "error", code: "alreadyChecking",
      sameTab: activeSession.tabId === tabId,
      message: "Rail Split Finder is already checking. Please wait or press Stop." });
    return;
  }
  if (budget.lockedRemaining(Date.now()) > 0) {
    const mins = Math.ceil(budget.lockedRemaining(Date.now()) / 60000);
    send(session, { type: "blocked",
      message: `Protective lock is active. Please wait about ${mins} minute${mins === 1 ? "" : "s"} before trying again.` });
    return;
  }
  const lockWait = SAFETY.checkAgainLockMs - (Date.now() - (session.lastDoneAt || 0));
  if (session.lastDoneAt && lockWait > 0) {
    send(session, { type: "error",
      message: `Check again is locked to protect your ID — try in ${Math.ceil(lockWait / 1000)}s.` });
    return;
  }
  if (!msg.creds?.token) {
    send(session, { type: "error",
      message: "Please log in on the railway site first, then press Check again." });
    return;
  }
  const pairs = [];
  const seen = new Set();
  for (const leg of msg.legs || []) {
    const date = parseApiDate(leg.date);
    if (!date || !leg.fromCity || !leg.toCity) continue;
    const key = `${leg.fromCity}|${leg.toCity}|${leg.date}`;
    if (!seen.has(key)) { seen.add(key); pairs.push({ ...leg, date }); }
  }
  if (!pairs.length) {
    send(session, { type: "error", message: "Could not recheck this option. Press Find tickets for a fresh check." });
    return;
  }
  session.options = msg.options;
  session.signal.stopped = false;
  session.running = true;
  activeSession = session;
  let checked = 0;
  try {
    for (const pair of pairs) {
      send(session, { type: "progress",
        text: `Rechecking this option — leg ${checked + 1}/${pairs.length}: ${displayStation(pair.fromCity)} → ${displayStation(pair.toCity)}`,
        done: checked, total: pairs.length, requests: session.requests });
      seatCache.delete(pairCacheKey(pair.fromCity, pair.toCity, pair.date));
      const result = await searchPair(pair.fromCity, pair.toCity, pair.date, msg.creds, session);
      updateLegsFromResult(session, pair, result, msg.trainModel);
      checked++;
    }
    emit(session, "done", {
      checked, total: pairs.length,
      message: "Rechecked only this option's legs.",
    });
    session.lastDoneAt = Date.now();
  } catch (e) {
    if (e instanceof BlockedError) {
      send(session, { type: "blocked",
        message: "The railway site asked to slow down. Stopped everything to protect your ID. Please wait 10 minutes before trying again." });
    } else if (session.signal.stopped) {
      send(session, { type: "stopped", message: "Stopped." });
    } else {
      send(session, { type: "error",
        message: `Couldn't recheck just now (${e.message}). Please try again in a little while.` });
    }
  } finally {
    session.running = false;
    if (activeSession === session) activeSession = null;
  }
}

api.runtime.onConnect.addListener((port) => {
  if (port.name !== "rsf") return;
  const tabId = port.sender?.tab?.id ?? "unknown";
  panelPorts.set(tabId, port);
  port.onDisconnect.addListener(() => {
    if (panelPorts.get(tabId) === port) panelPorts.delete(tabId);
    const session = sessionsByTab.get(tabId);
    if (session?.running && session.port === port) {
      session.signal.stopped = true;
      session.signal.abort?.();
    }
  });
  port.onMessage.addListener((msg) => {
    if (msg?.type === "find") startScan(msg, port, tabId);
    if (msg?.type === "checkMore") checkMore(msg, port, tabId);
    if (msg?.type === "checkAgain") checkAgain(msg, port, tabId);
    if (msg?.type === "keepAlive") { /* event resets background idle timer */ }
    if (msg?.type === "stop") {
      const session = sessionsByTab.get(tabId);
      if (session?.running) { session.signal.stopped = true; session.signal.abort?.(); }
      else {
        try { port.postMessage({ type: "stopped", message: "Stopped.",
          searchSignature: msg.searchSignature }); } catch {}
      }
    }
    if (msg?.type === "siteRequest") {
      const at = Number(msg.at);
      if (Number.isFinite(at) && Date.now() - at < SAFETY.windowMs) budget.record(at, { batch: false });
    }
    if (msg?.type === "state") tabStates.set(tabId, msg.state);
    if (msg?.type === "refilter") {
      const session = sessionsByTab.get(tabId);
      if (!session?.contexts.length || session.signature !== msg.searchSignature) {
        try { port.postMessage({ type: "refilterExpired",
          searchSignature: msg.searchSignature,
          message: "This check has expired. Press Find tickets for fresh results." }); } catch {}
        return;
      }
      session.port = port;
      const plan = session.planOptions;
      const needsFresh =
        (String(plan.trainModel) !== "all" &&
          String(msg.options.trainModel) !== String(plan.trainModel)) ||
        msg.options.nearby > plan.nearby ||
        msg.options.maxTickets > plan.maxTickets ||
        msg.options.maxGap > plan.maxGap;
      if (needsFresh) {
        send(session, { type: "refilterExpired",
          message: "That setting needs a fresh check. Press Find tickets to include the wider choices." });
        return;
      }
      session.options = msg.options;
      emit(session, "results", { refiltered: true });
    }
  });
});

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "getPopupState") {
    sendResponse({ state: tabStates.get(msg.tabId) || null });
    return false;
  }
  if (msg?.type === "popupCommand") {
    const port = panelPorts.get(msg.tabId);
    if (!port) { sendResponse({ ok: false }); return false; }
    try {
      port.postMessage({ type: "popupCommand", command: msg.command });
      sendResponse({ ok: true });
    } catch { sendResponse({ ok: false }); }
    return false;
  }
  return false;
});
