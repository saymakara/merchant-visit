<div align="center">

# Merchant Visit — Phnom Penh

**Launcher for the Merchant Visit app (Telegram Mini App)**

Merchant visits · POS Terminal and Sound Box work · KHQR onboarding · Credit Card delivery

</div>

---

## Live links

| | Website |
|---|---|
| **Merchant Visit app** (launcher) | **[saymakara.github.io/merchant-visit](https://saymakara.github.io/merchant-visit/)** |
| Phnom Penh portal | [saymakara.github.io/POS-and-SB-Stock-Inventory](https://saymakara.github.io/POS-and-SB-Stock-Inventory/) |
| Regional portal (separate) | [saymakara.github.io/Merchant-Visit-Regional](https://saymakara.github.io/Merchant-Visit-Regional/) |

> Internal application for Merchant Support staff. Records are sent to the Phnom Penh portal, where every rule is
> enforced by the database.

## What the launcher does

- Opens the Merchant Visit Apps Script form full screen, without Google's banner.
- Gives the phone a home-screen icon and a fast first open (cached by the service worker).
- Holds the KHQR reader used to scan merchant QR codes.

## Files

| File | Purpose |
|---|---|
| `index.html`, `launcher.css`, `launcher.js`, `boot.js` | Launcher page |
| `config.js` | **The only setting:** the Apps Script Web app link (ends with `/exec`) |
| `sw.js` | Service worker (offline cache) |
| `manifest.webmanifest`, `icons/` | Home-screen name and icons |
| `reader/` | KHQR reader (ZXing, WebAssembly) |
| `robots.txt`, `.nojekyll` | Keep the site out of search engines; publish files as they are |

## Updating

1. Change the file on GitHub.
2. Raise `VERSION` in `sw.js` by one, so every phone drops its old copy on its next open.

When a new Apps Script deployment is made, paste its link into `config.js` (step 1) and raise `VERSION` (step 2).

## Security

- Never put tokens, PINs, staff lists or merchant data in this public repository.
- The bot token and Supabase keys live only in the Apps Script project's Script Properties.

## License

Proprietary — Personal use. All rights reserved.
