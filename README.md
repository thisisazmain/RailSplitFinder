# Rail Split Finder

Find split-ticket options on Bangladesh Railway e-ticket
(eticket.railway.gov.bd) **without repeated searching**.

You search on the official site as usual. The extension reads your
From, To, date and class, checks split tickets on your train (or all
trains on that route), and shows the best few options in a side panel:
legs, date/time, class, seats left, total price including the Tk20
online charge, and a BOOK button per leg — scarcest first. You book
each ticket yourself on the official site.

Primary goal: travel as comfortably as possible, purchase as quickly
as possible. No garbage values or information you don't need while
purchasing.

## Status
Personal use first. Chrome + Firefox (computer browsers), one codebase.
Core logic + tests done; panel UI next. See `docs/SPEC.md`.

## Safety / ban prevention
Manual Find only, one request at a time, at least 3s spacing, max 8
requests per rolling minute, first 8 most useful pairs then a visible
protective pause, cap 24 pair-checks per journey, Check again locked
2 minutes, Watch max 4 pairs every 5 minutes for max 30 minutes, any
block response stops everything with a 10-minute self-lock and no
retry. No auto-booking, seat locking, CAPTCHA/OTP or payment handling.
Tokens stay in memory and go only to the railway API.

## Develop
```bash
npm test
```

## Build extension packages
```bash
python3 tools/make-icon.py   # once
node build.mjs               # dist/chrome + dist/firefox
```
Chrome: chrome://extensions → Developer mode → Load unpacked → dist/chrome.
Firefox: about:debugging → This Firefox → Load Temporary Add-on →
dist/firefox/manifest.json (temporary until signed).

## Install (private launch v0.2.4)
Download the zip for your browser from the GitHub Release, unzip it,
and keep the folder somewhere permanent (not Downloads).

Chrome: `chrome://extensions` → Developer mode → Load unpacked →
select the unzipped folder. Then open a train search result on
eticket.railway.gov.bd and reload the page once; the panel appears
on the right with the version label in its header.

Firefox: `about:debugging` → This Firefox → Load Temporary Add-on →
select `manifest.json` in the unzipped folder (temporary until signed).

Update: replace the folder contents with the new zip, click the
reload arrow on the Extensions page, reload the railway tab, and
confirm the new version label in the panel header.
