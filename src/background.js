// Rail Split Finder — background engine.
// Manual Find only. One request at a time, safer timing budget,
// progressive results, stop on any block response with no retry.
import {
  SAFETY, RequestBudget, parseApiDate, formatApiDate, formatIsoDate,
  parseSearchResponse, parseRoutesResponse, findStationIndex,
  stopDayOffsets, legDate, candidatePairs, buildOptions, rankOptions,
  optionWarnings, displayStation, formatMinutes, bookUrl,
} from "./core.js";

const api = globalThis.browser ?? globalThis.chrome;
const BASE = "https://railspaapi.shohoz.com/v1.0/web";
const budget = new RequestBudget();
const cache = new Map(); // pair/route results during session
let deviceKey = null;    // rotated by API if present; memory only
let activeScan = null;
let lastScan = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class BlockedError extends Error {}
class CheckError extends Error {}

async function apiRequest(path, { method = "GET", body = null, creds, signal, onWait } = {}) {
  // Wait for budget (spacing + rolling cap + block lock), checking stop.
  for (;;) {
    if (signal?.stopped) throw new CheckError("stopped");
    const wait = budget.waitMs(Date.now());
    if (wait <= 0) break;
    if (wait > 3500 && onWait) onWait(Math.ceil(wait / 1000));
    await sleep(Math.min(wait, 500));
  }
  const headers = { "Content-Type": "application/json" };
  if (creds?.token) headers.Authorization = `Bearer ${creds.token}`;
  if (creds?.uudid) headers["X-Device-Id"] = creds.uudid;
  const key = deviceKey || creds?.ssdk;
  if (key) headers["X-Device-Key"] = key;
  budget.record(Date.now());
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
  if (rotated) deviceKey = rotated; // memory only, never stored/logged
  return json;
}

async function searchPair(fromCity, toCity, date, creds, signal) {
  const key = `s|${fromCity}|${toCity}|${formatApiDate(date)}`;
  if (cache.has(key)) return cache.get(key);
  const q = new URLSearchParams({
    from_city: fromCity, to_city: toCity, date_of_journey: formatApiDate(date),
    seat_class: "ALL",
  });
  const json = await apiRequest(`/bookings/search-trips-v2?${q}`, { creds, signal, onWait: signal?.onWait });
  const trains = parseSearchResponse(json);
  cache.set(key, trains);
  return trains;
}

async function trainRoute(model, date, creds, signal) {
  const key = `r|${model}|${formatIsoDate(date)}`;
  if (cache.has(key)) return cache.get(key);
  const json = await apiRequest("/train-routes", {
    method: "POST", creds, signal, onWait: signal?.onWait,
    body: { model: String(model), departure_date_time: formatIsoDate(date) },
  });
  const route = parseRoutesResponse(json);
  cache.set(key, route);
  return route;
}

function presentOptions(all, sortBy) {
  const ranked = rankOptions(all, sortBy);
  return ranked.slice(0, 8).map((o, i) => ({
    rank: i,
    trainName: o.trainName,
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


function computeOptions(contexts, legsByTrain, options, searchDate) {
  const all = [];
  for (const ctx of contexts) {
    const opts = buildOptions({
      legs: legsByTrain.get(ctx.train.model),
      fromIdx: ctx.fromIdx, toIdx: ctx.toIdx,
      persons: options.persons, maxTickets: options.maxTickets,
      nearby: options.nearby, maxGap: options.maxGap,
      seatPreference: options.seatPreference,
    });
    for (const o of opts) {
      o.trainName = ctx.train.name;
      o.warnings = optionWarnings(o, ctx);
      for (const l of o.legs) {
        l.fromCity = ctx.stops[l.fromIdx].city;
        l.toCity = ctx.stops[l.toIdx].city;
        const d = legDate(ctx.stops, ctx.offsets, ctx.fromIdx, l.fromIdx, searchDate);
        l.dateIso = formatApiDate(d);
        l.dateLabel = formatApiDate(d).replace(/-/g, " ");
        l.timeLabel = formatMinutes(ctx.stops[l.fromIdx].departure);
        l.bookUrl = bookUrl({ fromCity: l.fromCity, toCity: l.toCity, date: d, seatClass: l.type });
      }
      all.push(o);
    }
  }
  return presentOptions(all, options.sortBy);
}

const ALL_TYPES = ["S_CHAIR","SNIGDHA","AC_S","AC_B","F_CHAIR","F_BERTH","SHOVAN","SHULOV"];
function waysPerType(contexts, legsByTrain, options, searchDate) {
  const ways = {};
  for (const type of ALL_TYPES) {
    ways[type] = computeOptions(contexts, legsByTrain,
      { ...options, seatPreference: [type] }, searchDate).length;
  }
  return ways;
}

async function runScan(msg, port) {
  const signal = { stopped: false };
  activeScan = signal;
  const send = (m) => { try { port.postMessage(m); } catch {} };
  const { search, options, creds } = msg;
  signal.onWait = (secs) => send({ type: "progress", pause: true,
    text: `Pausing to protect your ID — continuing in ${secs}s`,
    done: signal.done || 0, total: signal.total || 1 });
  const searchDate = parseApiDate(search.doj);
  if (!searchDate) { send({ type: "error", message: "Could not read your search date." }); return; }
  if (!creds?.token) {
    send({ type: "error", message: "Please log in on the railway site first, then press Find tickets." });
    return;
  }
  cache.clear(); // fresh data every Find; never reuse stale seats
  let requests = 0;
  const counted = async (fn) => { requests++; return fn(); };
  try {
    send({ type: "progress", text: "Checking your trains…", done: 0, total: 1, requests });
    const trains = await counted(() =>
      searchPair(search.fromcity, search.tocity, searchDate, creds, signal));
    if (!trains.length) {
      send({ type: "done", options: [], message: "No trains found for this search." });
      return;
    }
    send({ type: "trains", trains: trains.map((t) => ({
      name: t.name, model: t.model,
      classes: t.classes.map((c) => ({ type: c.type, fare: c.fare, online: c.online })),
    })) });

    const chosen = options.trainModel === "all"
      ? trains
      : trains.filter((t) => String(t.model) === String(options.trainModel));
    const useTrains = chosen.length ? chosen : trains;

    // Routes for chosen trains (cached; counts toward budget).
    const contexts = [];
    for (const train of useTrains) {
      if (signal.stopped) throw new CheckError("stopped");
      const route = await counted(() => trainRoute(train.model, searchDate, creds, signal));
      const fromIdx = findStationIndex(route.stops, search.fromcity);
      const toIdx = findStationIndex(route.stops, search.tocity);
      if (fromIdx < 0 || toIdx < 0 || toIdx <= fromIdx) continue;
      contexts.push({ train, stops: route.stops, fromIdx, toIdx,
        offsets: stopDayOffsets(route.stops) });
    }
    if (!contexts.length) {
      send({ type: "done", options: [], message: "Could not match your stations on the train route." });
      return;
    }

    // Shared pair list across trains: one pair-check returns all trains.
    const pairMap = new Map();
    for (const ctx of contexts) {
      for (const p of candidatePairs({ stops: ctx.stops, fromIdx: ctx.fromIdx,
        toIdx: ctx.toIdx, nearby: options.nearby })) {
        const date = legDate(ctx.stops, ctx.offsets, ctx.fromIdx, p.fromIdx, searchDate);
        const fromCity = ctx.stops[p.fromIdx].city;
        const toCity = ctx.stops[p.toIdx].city;
        const key = `${fromCity}|${toCity}|${formatApiDate(date)}`;
        if (!pairMap.has(key)) pairMap.set(key, { fromCity, toCity, date });
      }
    }
    // Most useful first: exact journey, then shorter station distance.
    const pairs = [...pairMap.values()].slice(0, SAFETY.maxPairsPerJourney);

    const legsByTrain = new Map(contexts.map((c) => [c.train.model, []]));
    let checked = 0, failed = 0;
    const emit = (final = false) => {
      lastScan = { contexts, legsByTrain, searchDate, checked,
        total: pairs.length, failed, requests };
      send({ type: final ? "done" : "results",
        ways: final ? waysPerType(contexts, legsByTrain, options, searchDate) : undefined,
        options: computeOptions(contexts, legsByTrain, options, searchDate),
        checked, total: pairs.length, failed, requests });
    };

    for (const pair of pairs) {
      if (signal.stopped) throw new CheckError("stopped");
      // Protective pause after the first phase.
      if (checked === SAFETY.firstPhasePairs && pairs.length > checked) {
        let wait = budget.waitMs(Date.now());
        while (wait > 0 && !signal.stopped) {
          send({ type: "progress", pause: true,
            text: `Pausing to protect your ID — continuing in ${Math.ceil(wait / 1000)}s`,
            done: checked, total: pairs.length, requests });
          await sleep(Math.min(wait, 1000));
          wait = budget.waitMs(Date.now());
        }
      }
      signal.done = checked; signal.total = pairs.length;
      send({ type: "progress",
        text: `Checking ${checked + 1}/${pairs.length}: ${displayStation(pair.fromCity)} → ${displayStation(pair.toCity)} (${formatApiDate(pair.date)})`,
        done: checked, total: pairs.length, requests });
      try {
        const result = await counted(() =>
          searchPair(pair.fromCity, pair.toCity, pair.date, creds, signal));
        for (const ctx of contexts) {
          const train = result.find((t) => String(t.model) === String(ctx.train.model));
          if (!train) continue;
          const a = findStationIndex(ctx.stops, pair.fromCity);
          const b = findStationIndex(ctx.stops, pair.toCity);
          if (a < 0 || b < 0) continue;
          legsByTrain.get(ctx.train.model).push({
            fromIdx: a, toIdx: b, classes: train.classes,
          });
        }
      } catch (e) {
        if (e instanceof BlockedError) throw e;
        if (signal.stopped) throw e;
        failed++; // "couldn't check" — never shown as no seat
      }
      checked++;
      emit(false);
    }
    emit(true);
  } catch (e) {
    if (e instanceof BlockedError) {
      send({ type: "blocked",
        message: "The railway site asked to slow down. Stopped everything to protect your ID. Please wait 10 minutes before trying again." });
    } else if (signal.stopped) {
      send({ type: "stopped", message: "Stopped." });
    } else {
      send({ type: "error", message: `Couldn't check just now (${e.message}). Please try again in a little while.` });
    }
  } finally {
    if (activeScan === signal) activeScan = null;
  }
}

api.runtime.onConnect.addListener((port) => {
  if (port.name !== "rsf") return;
  port.onMessage.addListener((msg) => {
    if (msg?.type === "find") runScan(msg, port);
    if (msg?.type === "stop" && activeScan) { activeScan.stopped = true; activeScan.abort?.(); }
    if (msg?.type === "siteRequest") budget.record(Date.now());
    if (msg?.type === "refilter" && lastScan) {
      // Instant re-filter from the last scan's data — zero new requests.
      try {
        port.postMessage({ type: "results", refiltered: true,
          ways: waysPerType(lastScan.contexts, lastScan.legsByTrain, msg.options, lastScan.searchDate),
          options: computeOptions(lastScan.contexts, lastScan.legsByTrain,
            msg.options, lastScan.searchDate),
          checked: lastScan.checked, total: lastScan.total,
          failed: lastScan.failed, requests: lastScan.requests });
      } catch {}
    }
  });
});
