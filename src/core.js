// Rail Split Finder — core logic (pure, no browser, no network).
// Everything here is unit-tested with fake data. The extension shell
// (panel, requests) builds on top of these functions.
//
// Core principle: find the ticket without repeated searching; travel
// comfortably, purchase quickly. Only details that help purchasing.

export const SERVICE_CHARGE_PER_SEAT = 20; // Tk, per seat per leg

// Timing presets are chosen in Settings. Balanced/Gentle stay at
// 8 requests/minute; the Fast default uses 8 pair checks, a 35-second
// pause, and a 12/minute cap. No timing can be guaranteed safe.
export const SAFETY = Object.freeze({
  minSpacingMs: 2500,          // pair checks stay responsive
  batchSize: 4,                // fast checks in small batches
  batchPauseMs: 25000,         // then a short protective pause
  maxPerMinute: 8,             // hard budget in any rolling 60s
  windowMs: 60000,
  quickPhaseMaxPairChecks: 8,  // first batch before protective pause
  maxPairsPerJourney: 24,      // hard cap for one manual Find
  checkAgainLockMs: 120000,    // 2 min after a scan
  watchMaxPairs: 4,
  watchIntervalMs: 300000,     // 5 min
  watchMaxMs: 1800000,         // 30 min, then stops itself
  blockLockMs: 600000,         // 10 min self-lock on block response
});

// ---------- dates ----------

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// "19-Dec-2026" -> Date at UTC midnight (timezone-proof arithmetic)
export function parseApiDate(s) {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(String(s).trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[2][0].toUpperCase() + m[2].slice(1, 3).toLowerCase());
  if (month < 0) return null;
  return new Date(Date.UTC(+m[3], month, +m[1]));
}

export function formatApiDate(d) {
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}

export function formatIsoDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

export function addDays(d, n) {
  const out = new Date(d.getTime());
  out.setUTCDate(out.getUTCDate() + n);
  return out;
}

// "07:15 am BST" / "09:15 pm" / "12:18 am BST" -> minutes since midnight
export function parseTimeToMinutes(s) {
  if (!s) return null;
  const m = /(\d{1,2}):(\d{2})\s*([ap]m)/i.exec(String(s));
  if (!m) return null;
  let h = +m[1] % 12;
  if (/pm/i.test(m[3])) h += 12;
  return h * 60 + +m[2];
}

export function formatMinutes(mins) {
  if (mins == null) return "";
  let h = Math.floor(mins / 60);
  const m = String(mins % 60).padStart(2, "0");
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${suffix}`;
}

// ---------- stations ----------

// "Darshana_Halt", "Khulna Station", "khulna" -> comparable key
export function stationKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\bstation\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Clean name for the user: "Darshana_Halt" -> "Darshana Halt"
export function displayStation(name) {
  return String(name || "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
}

export function findStationIndex(stops, name) {
  const key = stationKey(name);
  return stops.findIndex((s) => stationKey(s.city) === key);
}

// ---------- route / timetable ----------

// Normalise train-routes response: data{days, routes[{city,
// arrival_time, departure_time, halt, duration}], total_duration}
export function parseRoutesResponse(json) {
  const data = json?.data ?? {};
  if (!Array.isArray(data.routes) || !data.routes.length) {
    throw new Error("route data unavailable");
  }
  const stops = (data.routes ?? []).map((r) => ({
    city: r.city,
    arrival: parseTimeToMinutes(r.arrival_time),
    departure: parseTimeToMinutes(r.departure_time),
    halt: r.halt ?? null,
  }));
  return { days: data.days ?? [], stops, totalDuration: data.total_duration ?? null };
}

// Day offset of each stop relative to the train's origin departure.
// Walk the timetable; each time the clock goes backwards past
// midnight, add a day. Returns offsets for departure (or arrival at
// the final stop).
export function stopDayOffsets(stops) {
  const offsets = [];
  let day = 0;
  let prev = null;
  for (const stop of stops) {
    for (const t of [stop.arrival, stop.departure]) {
      if (t == null) continue;
      if (prev != null && t < prev) day += 1;
      prev = t;
    }
    offsets.push(day);
  }
  return offsets;
}

// Date the train leaves stops[idx], given the user's search date is
// the date it leaves stops[fromIdx]. This is the date_of_journey for
// a leg boarding at idx. Handles midnight, month and year changes.
export function legDate(stops, offsets, fromIdx, idx, searchDate) {
  return addDays(searchDate, offsets[idx] - offsets[fromIdx]);
}

// ---------- search response ----------

// Normalise search-trips-v2: data{trains[{trip_number, train_model,
// departure_full_date, seat_types[{type, fare, seat_counts{online,
// offline}, trip_id, trip_route_id}]}]}. One request returns all
// trains and all seat classes for the pair/date.
export function parseSearchResponse(json) {
  const trains = json?.data?.trains;
  if (!Array.isArray(trains)) throw new Error("search data unavailable");
  return trains.map((t) => ({
    name: t.trip_number,
    model: t.train_model ?? null,
    departureDateTime: t.departure_date_time ?? null,
    arrivalDateTime: t.arrival_date_time ?? null,
    departureFullDate: t.departure_full_date ?? null,
    classes: (t.seat_types ?? []).map((s) => ({
      type: s.type,
      // API fare excludes VAT for AC classes; site price includes it.
      fare: Math.round((Number.parseFloat(s.fare) || 0) +
        (Number.parseFloat(s.vat_amount) || 0)),
      online: s.seat_counts?.online ?? 0,
      offline: s.seat_counts?.offline ?? 0,
    })),
  }));
}

// ---------- candidate pairs ----------

// All station pairs worth checking for one train, most useful first.
// Candidate stations run from fromIdx-nearby to toIdx+nearby; a pair
// must overlap the user's journey.
export function candidatePairs({ stops, fromIdx, toIdx, nearby = 2,
  maxGap = 2, maxTickets = 3 }) {
  const lo = Math.max(0, fromIdx - nearby);
  const hi = Math.min(stops.length - 1, toIdx + nearby);
  const all = [];
  for (let a = lo; a <= hi; a++) {
    for (let b = a + 1; b <= hi; b++) {
      if (a >= toIdx || b <= fromIdx) continue; // must overlap journey
      all.push({ fromIdx: a, toIdx: b });
    }
  }
  // Order so the first ~24 checks can actually form splits anywhere on
  // the route: direct first, then from->split / split->to for every
  // interior station (evenly, middle-out), then nearby variants, then rest.
  const key = (p) => p.fromIdx + "-" + p.toIdx;
  const byKey = new Map(all.map((p) => [key(p), p]));
  const ordered = [], seen = new Set();
  const add = (a, b, phase = "more") => {
    const p = byKey.get(a + "-" + b);
    if (p && !seen.has(key(p))) {
      seen.add(key(p));
      ordered.push({ ...p, phase });
    }
  };
  add(fromIdx, toIdx, "quick"); // direct
  const interior = [];
  for (let sIdx = fromIdx + 1; sIdx < toIdx; sIdx++) interior.push(sIdx);
  const mid = (fromIdx + toIdx) / 2;
  interior.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  if (maxTickets > 1) {
    // Quick/core phase: exact split legs, middle-out, so a complete
    // split can form anywhere on the route within a few checks.
    for (const sIdx of interior) {
      add(fromIdx, sIdx, "quick"); add(sIdx, toIdx, "quick");
    }
  }
  // Nearby start/end variants of direct and split legs.
  for (let d = 1; d <= nearby; d++) {
    add(fromIdx - d, toIdx); add(fromIdx, toIdx + d);
    if (maxGap >= d) { add(fromIdx + d, toIdx); add(fromIdx, toIdx - d); }
    if (maxTickets > 1) {
      for (const sIdx of interior) {
        add(fromIdx - d, sIdx); add(sIdx, toIdx + d);
      }
    }
  }
  // Gap variants only when the user allows a gap.
  if (maxTickets > 1 && maxGap > 0) {
    for (const sIdx of interior) {
      for (let g = 1; g <= maxGap; g++) add(sIdx + g, toIdx);
    }
  }
  if (maxTickets > 1) {
    for (const p of all) {
      if (!seen.has(key(p))) ordered.push({ ...p, phase: "more" });
    }
  }
  return ordered;
}

// legs: checked availability, one entry per pair:
//   { fromIdx, toIdx, classes: [{type, fare, online}] }
// Only ticked seat types count; every leg needs >= persons online seats.
// Chains legs into options of at most maxTickets, total gap (start +
// middle + end, in stations) at most maxGap. Start/end may be up to
// `nearby` stations before/after the user's stations.
export function buildOptions({
  legs, fromIdx, toIdx,
  persons = 1, maxTickets = 3, nearby = 2, maxGap = 2,
  seatPreference = [], // ticked types, first = preferred
}) {
  if (!seatPreference.length) return [];
  const usable = [];
  for (const leg of legs) {
    for (const c of leg.classes) {
      if (seatPreference.length && !seatPreference.includes(c.type)) continue;
      if (c.online < persons) continue;
      usable.push({ ...leg, type: c.type, fare: c.fare, online: c.online });
    }
  }
  const byStart = new Map();
  for (const leg of usable) {
    if (!byStart.has(leg.fromIdx)) byStart.set(leg.fromIdx, []);
    byStart.get(leg.fromIdx).push(leg);
  }

  const options = [];
  const seen = new Set();

  function finish(chain, gap) {
    const last = chain[chain.length - 1];
    const endGap = Math.max(0, toIdx - last.toIdx);
    const totalGap = gap + endGap;
    if (totalGap > maxGap) return;
    if (last.toIdx < toIdx - maxGap) return;
    const key = chain.map((l) => `${l.fromIdx}-${l.toIdx}:${l.type}`).join("|");
    if (seen.has(key)) return;
    seen.add(key);
    const farePerPerson = chain.reduce((s, l) => s + l.fare + SERVICE_CHARGE_PER_SEAT, 0);
    options.push({
      legs: chain,
      tickets: chain.length,
      gap: totalGap,
      startDistance: Math.abs(chain[0].fromIdx - fromIdx),
      endDistance: Math.abs(last.toIdx - toIdx),
      preferredLegs: seatPreference.length
        ? chain.filter((l) => l.type === seatPreference[0]).length
        : 0,
      scarcest: Math.min(...chain.map((l) => l.online)),
      totalFare: farePerPerson * persons,
      persons,
    });
  }

  function walk(chain, gap) {
    const last = chain[chain.length - 1];
    if (last.toIdx >= toIdx - maxGap) finish(chain, gap);
    if (chain.length >= maxTickets) return;
    // Next leg starts at last.toIdx (no gap) or a few stations later.
    for (let start = last.toIdx; start <= last.toIdx + maxGap; start++) {
      const jump = start - last.toIdx;
      if (gap + jump > maxGap) continue;
      for (const next of byStart.get(start) ?? []) {
        if (next.toIdx <= last.toIdx) continue;
        walk([...chain, next], gap + jump);
      }
    }
  }

  for (let start = Math.max(0, fromIdx - nearby); start <= fromIdx + maxGap; start++) {
    const startGap = Math.max(0, start - fromIdx);
    if (startGap > maxGap) continue;
    for (const first of byStart.get(start) ?? []) {
      walk([first], startGap);
    }
  }
  return options;
}

// Ranking: comfort first, then price. Full coverage / smallest gap,
// fewest tickets, closest stations, more legs in preferred class,
// lowest total fare, then scarcest-leg seats (safer to buy).
export function rankOptions(options, sortBy = "best") {
  const by = {
    best: (a, b) =>
      a.gap - b.gap ||
      a.tickets - b.tickets ||
      a.startDistance + a.endDistance - (b.startDistance + b.endDistance) ||
      b.preferredLegs - a.preferredLegs ||
      a.totalFare - b.totalFare ||
      b.scarcest - a.scarcest,
    cheapest: (a, b) => a.totalFare - b.totalFare || a.gap - b.gap || a.tickets - b.tickets,
    fewest: (a, b) => a.tickets - b.tickets || a.gap - b.gap || a.totalFare - b.totalFare,
  };
  return [...options].sort(by[sortBy] ?? by.best);
}

// Plain travel warnings only — nothing a purchaser does not need.
export function optionWarnings(option, { stops, fromIdx, toIdx }) {
  const warnings = [];
  const first = option.legs[0];
  const last = option.legs[option.legs.length - 1];
  if (first.fromIdx < fromIdx)
    warnings.push(`Board ${fromIdx - first.fromIdx} station(s) earlier at ${displayStation(stops[first.fromIdx].city)}`);
  if (first.fromIdx > fromIdx)
    warnings.push(`NO TICKET: ${displayStation(stops[fromIdx].city)} → ${displayStation(stops[first.fromIdx].city)} — you need a valid ticket for this stretch`);
  for (let i = 1; i < option.legs.length; i++) {
    const prev = option.legs[i - 1], leg = option.legs[i];
    if (leg.fromIdx > prev.toIdx)
      warnings.push(`NO TICKET: ${displayStation(stops[prev.toIdx].city)} → ${displayStation(stops[leg.fromIdx].city)} — you need a valid ticket for this stretch`);
    else
      warnings.push(`Change seat at ${displayStation(stops[leg.fromIdx].city)} — same train`);
  }
  if (last.toIdx > toIdx)
    warnings.push(`Ticket goes ${last.toIdx - toIdx} station(s) past ${displayStation(stops[toIdx].city)} — get off at ${displayStation(stops[toIdx].city)}`);
  if (last.toIdx < toIdx)
    warnings.push(`NO TICKET: ${displayStation(stops[last.toIdx].city)} → ${displayStation(stops[toIdx].city)} — you need a valid ticket for this stretch`);
  return warnings;
}

// BOOK link: official site search page for that leg.
export function bookUrl({ fromCity, toCity, date, seatClass }) {
  const q = new URLSearchParams({
    fromcity: displayStation(fromCity),
    tocity: displayStation(toCity),
    doj: formatApiDate(date),
    class: seatClass,
  });
  return `https://eticket.railway.gov.bd/booking/train/search?${q}`;
}

// Search identity used to ignore stale scan results after the user
// changes journey in-page without reloading.
export function searchSignature(search) {
  if (!search) return "";
  return [search.fromcity, search.tocity, search.doj, search.class]
    .map((v) => String(v || "").trim().toLowerCase()).join("|");
}

// Quick phase can stop once the user already has a useful full-journey
// choice. Check more remains available for cheaper/other options.
export function shouldStopQuickPhase(options) {
  if (!options?.length) return false;
  if (options.some((o) => o.gap === 0 && o.tickets === 1)) return true;
  const full = options.filter((o) => o.gap === 0);
  return full.length >= 2 && options.length >= 3;
}

// ---------- request budget (ban prevention) ----------

// Rolling budget: >= minSpacingMs between requests and at most
// maxPerMinute in any rolling window. Site's own requests can be
// recorded too, so the budget counts them. A block/too-frequent
// response locks everything; no automatic retry, ever.
export class RequestBudget {
  constructor(safety = SAFETY) {
    this.safety = safety;
    this.times = [];
    this.lockedUntil = 0;
    this.sincePause = 0;
    this.pauseUntil = 0;
  }
  configure(overrides = {}) {
    // Preserve an existing protective pause so Stop + Find cannot
    // bypass it by reconfiguring the same budget.
    this.safety = { ...SAFETY, ...overrides };
  }
  record(now, { batch = true } = {}) {
    if (batch) this.sincePause++;
    if (batch && this.sincePause >= (this.safety.batchSize ?? Infinity)) {
      this.sincePause = 0;
      this.pauseUntil = Math.max(this.pauseUntil, now + this.safety.batchPauseMs);
    }
    this.times.push(now);
    this.times.sort((a, b) => a - b);
    this.times = this.times.filter((t) => now - t < this.safety.windowMs);
  }
  remaining(now) {
    if (now < this.lockedUntil) return 0;
    const recent = this.times.filter((t) => now - t < this.safety.windowMs);
    return Math.max(0, this.safety.maxPerMinute - recent.length);
  }
  // Milliseconds to wait before the next request is allowed (0 = now).
  waitMs(now) {
    if (now < this.lockedUntil) return this.lockedUntil - now;
    const recent = this.times.filter((t) => now - t < this.safety.windowMs);
    let wait = Math.max(0, this.pauseUntil - now);
    if (recent.length) {
      const spacing = this.safety.minSpacingMs;
      wait = Math.max(wait, spacing - (now - recent[recent.length - 1]));
    }
    if (recent.length >= this.safety.maxPerMinute) {
      wait = Math.max(wait, this.safety.windowMs - (now - recent[0]));
    }
    return Math.max(0, wait);
  }
  lockForBlock(now) {
    this.lockedUntil = now + this.safety.blockLockMs;
  }
  lockedRemaining(now) {
    return Math.max(0, this.lockedUntil - now);
  }
}
