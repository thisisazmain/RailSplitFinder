import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseApiDate, formatApiDate, parseTimeToMinutes, stationKey,
  displayStation, findStationIndex, parseRoutesResponse,
  stopDayOffsets, legDate, parseSearchResponse, candidatePairs,
  buildOptions, rankOptions, optionWarnings, bookUrl, RequestBudget,
  searchSignature, shouldStopQuickPhase,
  SAFETY,
} from "../src/core.js";

// Simanta Express 747 style route crossing midnight (spec test case).
const simantaStops = [
  { city: "Khulna", arrival: null, departure: parseTimeToMinutes("09:15 pm") },
  { city: "Jashore", arrival: parseTimeToMinutes("10:20 pm"), departure: parseTimeToMinutes("10:24 pm") },
  { city: "Alamdanga", arrival: parseTimeToMinutes("12:16 am"), departure: parseTimeToMinutes("12:18 am") },
  { city: "Ishwardi", arrival: parseTimeToMinutes("01:40 am"), departure: parseTimeToMinutes("01:55 am") },
  { city: "Parbatipur", arrival: parseTimeToMinutes("04:50 am"), departure: parseTimeToMinutes("05:00 am") },
  { city: "Saidpur", arrival: parseTimeToMinutes("05:17 am"), departure: null },
];

test("Simanta test case: leg dates roll over midnight", () => {
  const offsets = stopDayOffsets(simantaStops);
  const search = parseApiDate("19-Dec-2026"); // leaves Khulna 19 Dec
  assert.equal(formatApiDate(legDate(simantaStops, offsets, 0, 0, search)), "19-Dec-2026");
  assert.equal(formatApiDate(legDate(simantaStops, offsets, 0, 2, search)), "20-Dec-2026");
  assert.equal(formatApiDate(legDate(simantaStops, offsets, 0, 5, search)), "20-Dec-2026");
});

test("leg dates handle month and year change", () => {
  const offsets = stopDayOffsets(simantaStops);
  const search = parseApiDate("31-Dec-2026");
  assert.equal(formatApiDate(legDate(simantaStops, offsets, 0, 2, search)), "1-Jan-2027");
});

test("boarding before user's station can be the previous date", () => {
  // User searches Alamdanga (after midnight); Khulna leg left the day before.
  const offsets = stopDayOffsets(simantaStops);
  const search = parseApiDate("20-Dec-2026");
  assert.equal(formatApiDate(legDate(simantaStops, offsets, 2, 0, search)), "19-Dec-2026");
});

test("station names normalise for matching and display", () => {
  assert.equal(stationKey("Darshana_Halt"), stationKey("Darshana Halt"));
  assert.equal(stationKey("Khulna Station"), stationKey("khulna"));
  assert.equal(displayStation("Darshana_Halt"), "Darshana Halt");
  assert.equal(findStationIndex(simantaStops, "alamdanga"), 2);
  assert.equal(findStationIndex(simantaStops, "Dhaka"), -1);
});

test("parseRoutesResponse and parseSearchResponse shapes", () => {
  const route = parseRoutesResponse({ data: { days: ["Fri"], total_duration: "09:45",
    routes: [{ city: "Khulna", arrival_time: null, departure_time: "07:15 am BST", halt: null }] } });
  assert.equal(route.stops[0].departure, 435);
  const trains = parseSearchResponse({ data: { trains: [{ trip_number: "RUPSHA EXPRESS (727)",
    train_model: "727", seat_types: [{ type: "SNIGDHA", fare: "820.00",
    seat_counts: { online: 1, offline: 0 } }] }] } });
  assert.equal(trains[0].classes[0].online, 1);
  assert.equal(trains[0].classes[0].fare, 820);
});

test("candidate pairs: direct first, all overlap journey", () => {
  const pairs = candidatePairs({ stops: simantaStops, fromIdx: 0, toIdx: 5, nearby: 2 });
  assert.deepEqual(pairs[0], { fromIdx: 0, toIdx: 5, phase: "quick" });
  assert.ok(pairs.every((p) => p.fromIdx < 5 && p.toIdx > 0));
});

const leg = (fromIdx, toIdx, type, fare, online) =>
  ({ fromIdx, toIdx, classes: [{ type, fare, online }] });

test("buildOptions: split with fare incl. Tk20 per seat per leg", () => {
  const legs = [leg(0, 2, "S_CHAIR", 185, 5), leg(2, 5, "S_CHAIR", 330, 2)];
  const [opt] = buildOptions({ legs, fromIdx: 0, toIdx: 5, seatPreference: ["S_CHAIR"] });
  assert.equal(opt.tickets, 2);
  assert.equal(opt.gap, 0);
  assert.equal(opt.totalFare, 555); // 185+330+20+20, 1 person
  assert.equal(opt.scarcest, 2);
  const [opt4] = buildOptions({ legs, fromIdx: 0, toIdx: 5, persons: 2, seatPreference: ["S_CHAIR"] });
  assert.equal(opt4.totalFare, 1110);
});

test("persons: leg without enough online seats is excluded", () => {
  const legs = [leg(0, 2, "S_CHAIR", 185, 5), leg(2, 5, "S_CHAIR", 330, 2)];
  assert.equal(buildOptions({ legs, fromIdx: 0, toIdx: 5, persons: 3, seatPreference: ["S_CHAIR"] }).length, 0);
});

test("gap options allowed up to maxGap total, warned in plain words", () => {
  const legs = [leg(0, 2, "S_CHAIR", 185, 5), leg(3, 5, "S_CHAIR", 300, 4)];
  const opts = buildOptions({ legs, fromIdx: 0, toIdx: 5, maxGap: 2, seatPreference: ["S_CHAIR"] });
  assert.equal(opts.length, 1);
  assert.equal(opts[0].gap, 1);
  const warnings = optionWarnings(opts[0], { stops: simantaStops, fromIdx: 0, toIdx: 5 });
  assert.ok(warnings.some((w) => w.startsWith("NO TICKET")));
  assert.equal(buildOptions({ legs, fromIdx: 0, toIdx: 5, maxGap: 0, seatPreference: ["S_CHAIR"] }).length, 0);
});

test("ranking: full coverage beats gap, preferred class before fare", () => {
  const legs = [
    leg(0, 5, "SNIGDHA", 900, 3),
    leg(0, 5, "S_CHAIR", 495, 3),
    leg(0, 2, "S_CHAIR", 185, 5), leg(3, 5, "S_CHAIR", 300, 4),
  ];
  const ranked = rankOptions(
    buildOptions({ legs, fromIdx: 0, toIdx: 5, seatPreference: ["S_CHAIR", "SNIGDHA"] }));
  assert.equal(ranked[0].legs[0].type, "S_CHAIR");
  assert.equal(ranked[0].gap, 0);
  assert.equal(ranked[ranked.length - 1].gap, 1);
});

test("bookUrl points at official search with leg date and class", () => {
  const url = bookUrl({ fromCity: "Alamdanga", toCity: "Saidpur",
    date: parseApiDate("20-Dec-2026"), seatClass: "S_CHAIR" });
  assert.ok(url.startsWith("https://eticket.railway.gov.bd/booking/train/search?"));
  assert.ok(url.includes("doj=20-Dec-2026"));
  assert.ok(url.includes("class=S_CHAIR"));
});

test("request budget: spacing, rolling cap, block lock", () => {
  const b = new RequestBudget();
  const t0 = 1_000_000;
  assert.equal(b.waitMs(t0), 0);
  b.record(t0);
  assert.equal(b.waitMs(t0 + 1000), SAFETY.minSpacingMs - 1000);
  assert.equal(b.waitMs(t0 + SAFETY.minSpacingMs), 0);
  for (let i = 1; i < SAFETY.maxPerMinute; i++) b.record(t0 + i * SAFETY.minSpacingMs);
  const after8 = t0 + SAFETY.maxPerMinute * SAFETY.minSpacingMs;
  assert.ok(b.waitMs(after8) > 0); // 8 in rolling minute: must pause
  assert.equal(b.waitMs(t0 + SAFETY.windowMs + SAFETY.minSpacingMs), 0);
  b.lockForBlock(t0);
  assert.equal(b.waitMs(t0 + 1000), SAFETY.blockLockMs - 1000);
});

test("AC fare includes VAT like the site price", () => {
  const trains = parseSearchResponse({ data: { trains: [{
    trip_number: "RUPSHA EXPRESS (728)", train_model: "728",
    seat_types: [
      { type: "AC_S", fare: "985.00", vat_amount: "147.75",
        seat_counts: { online: 2, offline: 2 } },
      { type: "S_CHAIR", fare: "495.00", vat_amount: "0.00",
        seat_counts: { online: 0, offline: 0 } },
    ] }] } });
  assert.equal(trains[0].classes[0].fare, 1133);
  assert.equal(trains[0].classes[1].fare, 495);
});

test("unticked seat types never appear in options", () => {
  const legs = [{ fromIdx: 0, toIdx: 5, classes: [
    { type: "AC_S", fare: 1133, online: 2 },
    { type: "S_CHAIR", fare: 495, online: 3 },
  ] }];
  const opts = buildOptions({ legs, fromIdx: 0, toIdx: 5,
    seatPreference: ["S_CHAIR"] });
  assert.ok(opts.length >= 1);
  assert.ok(opts.every((o) => o.legs.every((l) => l.type === "S_CHAIR")));
  const none = buildOptions({ legs, fromIdx: 0, toIdx: 5,
    seatPreference: ["SNIGDHA"] });
  assert.equal(none.length, 0);
});

test("first 24 pairs cover split points across a long route", () => {
  const stops = Array.from({ length: 24 }, (_, i) => ({ city: "S" + i }));
  const pairs = candidatePairs({ stops, fromIdx: 5, toIdx: 23, nearby: 2 })
    .slice(0, 24);
  assert.deepEqual(pairs[0], { fromIdx: 5, toIdx: 23, phase: "quick" }); // direct first
  const starts = new Set(pairs.map((p) => p.fromIdx));
  const ends = new Set(pairs.map((p) => p.toIdx));
  // Split stations in the middle of the route are reachable both ways.
  for (const s of [10, 14, 18]) {
    assert.ok(ends.has(s), "leg ending at " + s);
    assert.ok(starts.has(s), "leg starting at " + s);
  }
});

test("candidate pairs respect max tickets, nearby, and gap settings", () => {
  const one = candidatePairs({ stops: simantaStops, fromIdx: 0, toIdx: 5,
    nearby: 0, maxGap: 0, maxTickets: 1 });
  assert.deepEqual(one, [{ fromIdx: 0, toIdx: 5, phase: "quick" }]);
  const noGap = candidatePairs({ stops: simantaStops, fromIdx: 0, toIdx: 5,
    nearby: 0, maxGap: 0, maxTickets: 3 });
  assert.ok(noGap.every((p) => p.fromIdx >= 0 && p.toIdx <= 5));
  assert.ok(noGap.some((p) => p.fromIdx === 0 && p.toIdx === 2 && p.phase === "quick"));
});

test("quick phase stops only with a useful full-journey choice", () => {
  assert.equal(shouldStopQuickPhase([]), false);
  assert.equal(shouldStopQuickPhase([{ gap: 1, tickets: 2 }]), false);
  assert.equal(shouldStopQuickPhase([{ gap: 0, tickets: 1 }]), true);
  assert.equal(shouldStopQuickPhase([
    { gap: 0, tickets: 2 }, { gap: 0, tickets: 2 }, { gap: 1, tickets: 2 },
  ]), true);
});

test("search signature changes with journey", () => {
  const a = { fromcity: "Khulna", tocity: "Parbatipur", doj: "23-Dec-2026", class: "S_CHAIR" };
  assert.notEqual(searchSignature(a), searchSignature({ ...a, doj: "24-Dec-2026" }));
  assert.equal(searchSignature(a), searchSignature({ ...a, fromcity: " khulna " }));
});

test("request budget remaining reflects rolling cap", () => {
  const b = new RequestBudget();
  const t0 = 2_000_000;
  assert.equal(b.remaining(t0), SAFETY.maxPerMinute);
  for (let i = 0; i < SAFETY.maxPerMinute; i++) b.record(t0 + i * SAFETY.minSpacingMs);
  assert.equal(b.remaining(t0 + SAFETY.maxPerMinute * SAFETY.minSpacingMs), 0);
  assert.ok(b.remaining(t0 + SAFETY.windowMs + 1) > 0);
});

test("pair checks stay responsive within the per-minute budget", () => {
  const b = new RequestBudget();
  let now = 3_000_000;
  let maxWait = 0;
  for (let i = 0; i < 25; i++) {
    const wait = b.waitMs(now);
    maxWait = Math.max(maxWait, wait);
    now += wait;
    b.record(now);
  }
  assert.ok(maxWait <= 25000, `max wait ${maxWait}ms`);
});

test("empty seat selection means no options, not all seat types", () => {
  const legs = [leg(0, 5, "S_CHAIR", 495, 3)];
  assert.equal(buildOptions({ legs, fromIdx: 0, toIdx: 5, seatPreference: [] }).length, 0);
});

test("invalid API payloads are errors, not no trains", () => {
  assert.throws(() => parseSearchResponse({ data: {} }), /search data unavailable/);
  assert.throws(() => parseRoutesResponse({ data: { routes: [] } }), /route data unavailable/);
});

test("batch pause counts pair checks and survives reconfigure", () => {
  const b = new RequestBudget({ ...SAFETY, batchSize: 8, batchPauseMs: 35000, maxPerMinute: 12 });
  const t0 = 4_000_000;
  b.record(t0, { batch: false }); // site/direct helper request
  b.record(t0 + 2500, { batch: false }); // train route
  for (let i = 0; i < 8; i++) b.record(t0 + 5000 + i * 2500, { batch: true });
  assert.ok(b.waitMs(t0 + 25000) >= 30000);
  b.configure({ batchSize: 8, batchPauseMs: 35000, maxPerMinute: 12 });
  assert.ok(b.waitMs(t0 + 25000) >= 30000);
});
