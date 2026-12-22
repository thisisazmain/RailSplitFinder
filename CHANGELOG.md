# Changelog

## v0.3.0 — visible availability, popup settings, mobile layout (2026-12-22)
- Seat availability ways are visible outside the dropdown, update during
  checking, and are clickable to show that seat type's options with no
  extra requests.
- One manual Find continues automatically through remaining station
  pairs after a visible protective countdown. Default Fast pairs pace:
  8 pair checks, then a 35-second pause, up to 12 requests/minute.
  Balanced and Gentle settings keep an 8-requests/minute cap.
- Toolbar popup with Settings, Support, and future Rail Pass information.
  Settings stores checking pace, panel/launcher behaviour, and Watch sound
  in this browser only.
- Launcher/panel detects in-page search navigation without reload and
  appears on the railway search page as a collapsed tab.
- Temporary/Bikolpo trains with longer codes, such as 20003, are shown.
- Firefox Android compatibility declaration and full-screen mobile panel
  layout; real-device testing is still in progress.
- Signature name links to the maker's GitHub profile; bug reports use
  GitHub Issues.
- Search/AI discoverability copy prepared in README and store listing.
  No ranking or AI recommendation is guaranteed.

## v0.2.8 — split coverage and ways per seat type (2026-12-19)
- Split legs are checked across the whole route, fresh seat data is used
  for every Find, ways per seat type replace dropdown prices, and train
  labels show name/code only.

## v0.2.7 — fare and seat-type fixes (2026-12-19)
- AC fares include VAT like the site, unticked seat types never appear,
  and seat counts are labelled online seats.

## v0.2.6 — instant refilter (2026-12-19)
- Seat type, persons, and sort changes refilter the last scan with no
  new requests.

## v0.2.5 — all seat types visible (2026-12-19)
- Common seat types are shown from the start, with the searched class
  preferred.

## v0.2.4 — first private launch (2026-12-19)
- Panel in the owner's chosen design: cream background, orange-brown
  headings, dark-green pill buttons, white rounded cards.
- Train-wise choices primary (trains by name), "All trains" as an option.
- Split options up to 3 tickets on one train, nearby stations ±2,
  total gap up to 2 stations with red NO TICKET warnings.
- Correct per-leg dates across midnight; total fare includes the
  Tk20 online charge per seat per leg; online seats only.
- Safer request timing: manual Find only, one request at a time,
  3s spacing, max 8 requests/minute, visible protective-pause
  countdown, 24 pair-check cap, 15s timeout, Stop cancels,
  block response stops everything with a 10-minute lock, no retry.
- Alignment polish: centered BOOK buttons, dropdown chevrons, chips.
- Proven live 2026-12-19: Khulna → Parbatipur scan completed 24/24
  pairs with correct options and midnight leg dates.
