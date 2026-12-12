<div align="center">

# Merchant Visit — Phnom Penh

Merchant Support field app and management portal for the Phnom Penh branches

<sub>Internal use only · Staff account required</sub>

</div>

<br>

<details>
<summary><b>Maintenance</b></summary>

<br>

- Site root: the staff Merchant Visit app. `portal/`: the In-Store Management Portal (React + Vite). Every push to `main` builds and publishes both (GitHub Pages, source: GitHub Actions).
- Settings › Secrets and variables › Actions: secrets `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key only).
- `config.js`: the Apps Script Web app link (ends with `/exec`). After any file change, raise `VERSION` in `sw.js` by one.
- `reader/`: KHQR scanner (ZXing, see its LICENSE.txt). Do not rename or edit.
- Never put tokens, PINs, staff lists or merchant data in this public repository.

</details>

<sub>Proprietary — Personal use. All rights reserved.</sub>
