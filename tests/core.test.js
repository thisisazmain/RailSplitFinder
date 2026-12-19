import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseApiDate, formatApiDate, parseTimeToMinutes, stationKey,
  displayStation, findStationIndex, parseRoutesResponse,
  stopDayOffsets, legDate, parseSearchResponse, candidatePairs,
  buildOptions, rankOptions, optionWarnings, bookUrl, RequestBudget,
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
  assert.deepEqual(pairs[0], { fromIdx: 0, toIdx: 5 });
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
  assert.equal(buildOptions({ legs, fromIdx: 0, toIdx: 5, persons: 3 }).length, 0);
});

test("gap options allowed up to maxGap total, warned in plain words", () => {
  const legs = [leg(0, 2, "S_CHAIR", 185, 5), leg(3, 5, "S_CHAIR", 300, 4)];
  const opts = buildOptions({ legs, fromIdx: 0, toIdx: 5, maxGap: 2 });
  assert.equal(opts.length, 1);
  assert.equal(opts[0].gap, 1);
  const warnings = optionWarnings(opts[0], { stops: simantaStops, fromIdx: 0, toIdx: 5 });
  assert.ok(warnings.some((w) => w.startsWith("NO TICKET")));
  assert.equal(buildOptions({ legs, fromIdx: 0, toIdx: 5, maxGap: 0 }).length, 0);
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
  assert.deepEqual(pairs[0], { fromIdx: 5, toIdx: 23 }); // direct first
  const starts = new Set(pairs.map((p) => p.fromIdx));
  const ends = new Set(pairs.map((p) => p.toIdx));
  // Split stations in the middle of the route are reachable both ways.
  for (const s of [10, 14, 18]) {
    assert.ok(ends.has(s), "leg ending at " + s);
    assert.ok(starts.has(s), "leg starting at " + s);
  }
});
