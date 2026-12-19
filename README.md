# Rail Split Finder

**No direct ticket? Find split tickets in one check — without searching again and again.**

Free browser extension for [Bangladesh Railway e-ticket](https://eticket.railway.gov.bd). Chrome + Firefox, computer browsers.

## Download
Get the latest zip for your browser from [Releases](https://github.com/thisisazmain/RailSplitFinder/releases).

## Install (1 minute)

### Chrome
1. Download `RailSplitFinder-chrome-....zip` from [Releases](https://github.com/thisisazmain/RailSplitFinder/releases) and unzip it. Keep the unzipped folder — do not delete it after installing.

![Step 1: download the Chrome zip](docs/install-1-download.png)

2. Open `chrome://extensions` in Chrome.
3. Turn ON **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.

![Step 2: Developer mode and Load unpacked](docs/install-2-extensions.png)

5. Search your journey on the railway site — the panel appears on the right.

To update later: download the new zip, unzip over the same folder, then click the reload icon on the extension card in `chrome://extensions`.

### Firefox
Unzip the Firefox zip → `about:debugging` → This Firefox → **Load Temporary Add-on** → select `manifest.json`. (Firefox Add-ons store version coming after Mozilla review.)

## How to use
1. Search your journey normally on the railway site and log in.
2. The Rail Split Finder panel appears on the right of the results page.
3. Choose your train (or All trains), seat type, persons → **Find tickets**.
4. Best split options appear first: legs, dates, times, seats left, total price including charges.
5. Press **BOOK** on each leg and buy on the official site — scarcest leg first.

## What it finds
- Up to **3 tickets** on the same train covering your journey
- Start/end up to **2 stations** before or after yours
- Small gaps (max 2 stations) clearly warned in red: **NO TICKET** for that stretch
- Correct dates even when the train crosses midnight
- Only online-bookable seats counted

## Safe for your railway ID
- You press Find yourself — nothing runs automatically
- One request at a time, slow spacing, max 8 requests per minute
- Visible protective pauses; stops immediately if the site says slow down
- No auto-booking, no seat holding, no CAPTCHA/OTP/payment handling
- Your login stays in your browser; nothing is sent anywhere except the railway site

## Good to know
- Seats are **not held** until you book — buy the scarcest leg first
- A full check takes about 2–3 minutes because of the careful timing
- Phone Chrome does not support extensions; use a computer browser

## Build from source
```bash
npm test
python3 tools/make-icon.py
node build.mjs   # dist/chrome + dist/firefox
```

## Found a bug? Need help?
Open an issue: https://github.com/thisisazmain/RailSplitFinder/issues
Please add a screenshot (hide your name/phone) and the version shown in the panel.

Made by **Azmain**. MIT License. Not affiliated with Bangladesh Railway.
