> Historical spec from the first build. Current behaviour is described in README.md and CHANGELOG.md; timing, popup, Android, and API details below may be superseded.

# Rail Split Finder: build spec

## Goal
A Chrome extension (Manifest V3) for eticket.railway.gov.bd. The user searches on the official website as usual. The extension reads From, To, date and class from that search and shows the best ticket options on the same page. The user books manually.

## User controls
- One train (choose it) or all trains.
- Seat type: dropdown with toggles (S_CHAIR, SNIGDHA, others on the train). The first choice is preferred.
- Persons: 1 to 4. Every ticket in an option needs at least that many seats.
- Stop button, "Check again" per result, "Watch this journey".

## Search rules
- At most 3 tickets per option (legs in journey order).
- Start and end may be 1 or 2 stations before or after the user's stations, combined with splits.
- A gap (stretch with no ticket) may total at most 2 stations, counting start, middle and end together.

## Ranking
1. Whole journey covered; among gap options, smallest gap first.
2. Fewest tickets.
3. Closest to the user's own stations.
4. Same seat or coach across legs.
5. Lowest total fare.

## Dates (current tools get this wrong)
`date_of_journey` for each leg is the date the train leaves THAT leg's boarding station. Walk the timetable, add a day each time the clock passes midnight, and offset from the date at the user's boarding station. Handle month and year changes.

Test case (from screenshots, 18 Dec 2026; live seat counts will differ): Simanta Express 747, S_CHAIR
- Khulna → Alamdanga, 19-Dec-2026, dep 9:15 PM, arr 12:16 AM, ৳185
- Alamdanga → Saidpur, 20-Dec-2026, dep 12:18 AM, ৳330

## Site API (unverified: taken from the open-source protwoy007/ticket_finder code; confirm in DevTools first)
Base: `https://railspaapi.shohoz.com/v1.0/web`
- `GET /bookings/search-trips-v2?from_city=&to_city=&date_of_journey=19-Dec-2026&seat_class=S_CHAIR` returns `data.trains[]` with `trip_number`, `seat_types[]` (`type`, `fare`, `seat_counts.online`, `seat_counts.offline`, `trip_id`, `trip_route_id`).
- `GET /trips/routes?trip_id=&trip_route_id=` returns the stop list with arrival and departure times.
- Headers reused from the site's own requests: `Authorization`, `X-Device-Id`, `X-Device-Key`. A content script in the MAIN world at `document_start` can capture them.
- Count only online seats as bookable.

## How the whole process works
No server or database of our own. Everything runs in the user's browser, using their logged-in session.

1. **Start.** The content script loads before the page and wraps `XMLHttpRequest` and `fetch`. When the site makes its own requests, it keeps the three headers in memory.
2. **Read the search.** Take `fromcity`, `tocity`, `doj` and `class` from the page URL (`/booking/train/search?...`). The API uses different names: `from_city`, `to_city`, `date_of_journey`, `seat_class`.
3. **Find trains.** Call `search-trips-v2` once for the user's From, To and date. Take the chosen train (or all) with its `trip_id` and `trip_route_id`.
4. **Get stops.** Call `trips/routes` for each train. Locate the user's From (position i) and To (position j).
5. **Choose pairs.** Candidate stations run from i-2 to j+2. Each pair (a before b) that overlaps the journey is one possible ticket.
6. **Set each date.** Use the date the train leaves station a.
7. **Check seats.** Call `search-trips-v2` for each pair, pick the same train, and read online seats and fare per class. Check the direct pair first, then pairs touching i or j, then the rest.
8. **Build options.** Chain pairs that have enough seats into at most 3 tickets. Allow jumps (gaps) only within the 2-station total.
9. **Rank and show.** Apply the ranking rules and update the panel after each response.
10. **Book.** Each leg is a link to the site's search page with that pair, date and class. The user selects seats and pays.

A route with n candidate stations needs up to n×(n-1)/2 requests per train and date, so caching and early results matter.

## UI (design approved by the owner)
Open `ui-mockup.html` in a browser to see it. It is a static mockup with sample data, 440 px wide.
- A panel docked at the side of the railway page, inside a shadow DOM so the site's CSS cannot affect it. It must not cover the site's search results.
- Match the Rail Sheba look: orange headings (#a8682f text, #c9915a accents), dark green buttons (#1e5c3a), cream background (#f6f3ee), red for NO TICKET (#b42318), pale red for gap options.
- Font: Poppins is a guess; the real site font is still to be confirmed. Keep colours and font in one place (CSS variables).
- Controls: train (this train or all), seat type (dropdown with tick boxes, first ticked is preferred), persons 1 to 4, max tickets, nearby stations (0 to 2), gap allowed (0 to 2), sort (best match, cheapest, fewest tickets), Watch toggle, Find and Stop.
- Results: best option first in a green box, then the others. Every leg shows stations, date, time, class, seats, fare and a BOOK link. Gaps in red. "Check again" on each option. Progress line while scanning.
- Computer Chrome only. Chrome on phones cannot run extensions.

## Behaviour
- One request at a time, Cache each (from, to, date, class) result during a scan.
- Check the most useful pairs first and show results as they arrive.
- With all trains, show train name, date and time on every result.
- Watch: recheck (interval to be decided), play a sound when an option appears.
- A failed request shows "couldn't check", never "no seat".

## Request limits and ban prevention
TO BE DECIDED. The owner will share earlier code for analysis first. Until then, do not set rate limits or retry rules, and do not build the request scheduler.

## Safety
- No auto-booking, seat locking, CAPTCHA or OTP handling, or payment.
- Never store or send passwords or tokens anywhere except the railway API.
- Show gaps in red and say a valid ticket is needed for that stretch.
- Show a message when persons or tickets exceed the website's limits.
- Check the railway's terms before sharing the extension publicly.

## Open questions to investigate
- Is there a request that gives seat and coach numbers without holding a seat? If not, skip ranking rule 4.
- What are the current per-booking and per-account ticket limits?

## Build order
1. Confirm the API. 2. Date and route logic with unit tests. 3. One train with splits. 4. Nearby stations and gaps. 5. Persons and seat types. 6. All trains, Check again, Watch.

## Confirmed in DevTools (2026-12-19) — corrections to the above
- Search: `search-trips-v2?from_city&to_city&date_of_journey` returns
  ALL trains and ALL seat classes in one request; `seat_counts`
  has `online`/`offline`/`is_divided`; fares include VAT amount.
- Routes: endpoint is `train-routes`, payload
  `{model, departure_date_time}`; returns `days` + `routes[]`
  (`city`, `arrival_time`, `departure_time`, `halt`, `duration`).
- Session: localStorage keys `token`, `uudid`, `ssdk` exist; read
  values in memory only, send only to the railway API.
- Site font: Roboto. Chosen panel design keeps its own typography.
- Browsers: Chrome + Firefox first, other computer browsers later.
- Timing: approved safer plan (see README). Personal use first.
