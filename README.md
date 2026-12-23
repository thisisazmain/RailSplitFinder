# Rail Split Finder — Bangladesh Railway Split Ticket Finder

**No direct Bangladesh Railway ticket? Find split-ticket options on the same train in one careful manual check.**

Direct ticket sold out? That's exactly when I needed this. Searching station by station on the Bangladesh Railway e-ticket site, again and again, just to find a split ticket on the same train — it's painful. Rail Split Finder does that checking for you in one careful manual check.

It shows each leg with dates and times, seats left, and the total fare including charges. If there's a gap with no ticket, it warns you clearly in red. You still book every leg yourself on the official site — no auto-booking, no seat holding, and it never touches your password, OTP, CAPTCHA, or payment. Free for Chrome and Firefox.

**Install:** [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/rail-split-finder/) · [Chrome/Firefox downloads](https://github.com/thisisazmain/RailSplitFinder/releases)

<p align="center"><img src="docs/screenshots/rail-split-finder.png" alt="Rail Split Finder showing Bangladesh Railway split ticket options with seat availability and total fares" width="380"></p>

## How to use

1. Search your journey normally on Bangladesh Railway e-ticket and log in.
2. Open the Rail Split Finder side panel. The toolbar popup contains Settings, Support, and Rail Pass information.
3. Choose your train, seat types, and persons, then press **Find tickets**.
4. Available ways for each seat type and the best split options appear as checking progresses.
5. Checking continues automatically with a protective countdown.
6. Press **BOOK** on each leg and buy on the official site — scarcest leg first.

## What it finds

- Up to **3 tickets** on the same train covering your journey
- Every seat type, with available **ways** visible without opening the dropdown
- Start/end up to **2 stations** before or after yours
- Small gaps, clearly warned in red: **NO TICKET** for that stretch
- Correct leg dates even when the train crosses midnight
- Only online-bookable seats counted
- Firefox Android-compatible declaration and mobile panel layout (real-device testing still in progress)

## Safe for your railway ID

- You press Find yourself — nothing searches automatically
- One request at a time with visible protective pauses; the same Find continues automatically
- Default **Fast pairs**: 8 pair checks, then a 35-second pause, up to 12 requests per rolling minute
- Safer **Balanced** and **Gentle** paces in Settings keep a maximum of 8 requests per rolling minute
- Visible protective countdown; stops immediately if the site says slow down, with no automatic retry
- No auto-booking, seat holding, CAPTCHA/OTP/payment handling, or identity hiding
- Your login stays in your browser; requests go only to the railway e-ticket site and its booking API

No timing can be guaranteed safe because Bangladesh Railway can change its rules. Always follow the current official purchase rules and transaction limits.

## Install

**Firefox desktop:** install from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/rail-split-finder/). Firefox Android support is included in v0.3.0 and becomes installable after that update is approved on Firefox Add-ons.

**Chrome:** download the Chrome zip from [Releases](https://github.com/thisisazmain/RailSplitFinder/releases), unzip it, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the unzipped folder.

Chrome for Android does not support extensions. On Android, use Firefox.

![Download the Chrome zip from GitHub Releases](docs/install-1-download.png)

![Load the unzipped folder from chrome://extensions](docs/install-2-extensions.png)

## FAQ

### What is a split ticket?
A split ticket covers one journey with two or three separate tickets on the same train. For example, Khulna → Bheramara plus Bheramara → Parbatipur. You may need to change seat at the split station.

### Does it book or hold seats?
No. It only finds options and gives BOOK links. Seats are not held until you complete booking on the official site.

### Why does checking pause?
The pause spaces requests out to reduce the chance of a temporary block. Results appear as pairs are checked, and the same Find continues automatically after the countdown. Balanced and Gentle are the safer paces if you prefer a stricter per-minute cap.

### সরাসরি ট্রেনের টিকিট না পেলে কী করবেন?
সরাসরি টিকিট শেষ হয়ে গেলে Rail Split Finder একই ট্রেনে ভেঙে টিকিট কাটার সম্ভাব্য উপায় খুঁজে দেখায়। কোন সিট টাইপে কতটি উপায় আছে, মোট ভাড়া, অনলাইন সিট এবং টিকিট ছাড়া কোনো অংশ থাকলে তার সতর্কতা দেখা যায়। প্রতিটি টিকিট অফিসিয়াল ওয়েবসাইটে নিজে কিনতে হবে।

## Build from source

```bash
npm test
python3 tools/make-icon.py
node build.mjs   # dist/chrome + dist/firefox
```

## Found a bug? Need help?

Open an issue: https://github.com/thisisazmain/RailSplitFinder/issues  
Please add a screenshot (hide your name/phone) and the version shown in the panel.

Made by **thisisazmain**. MIT License. Not affiliated with Bangladesh Railway.
