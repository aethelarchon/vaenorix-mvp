# Vaenorix

Save anything from the internet (notes, links, screenshots) and find it later. A small PWA built with plain HTML/JS, Firebase (Auth + Firestore) and Vercel serverless functions.

## Structure

| Path | What it is |
|---|---|
| `index.html`, `script.js`, `style.css` | The app |
| `account.js` | Remove shared links, delete account |
| `consent.js` | Cookie banner; loads Google Analytics only after "Accept" |
| `share.html` | Public page for a shared memory |
| `waitlist.html` | Waitlist form (Formspree) |
| `privacy.html`, `terms.html` | Legal pages |
| `api/_lib.js` | Shared security code: Firebase token check, SSRF-safe fetch, rate limit |
| `api/preview.js` | Link preview (login required) |
| `api/upload.js` | Screenshot upload to ImgBB (login required) |
| `api/summary.js` | AI summary (login required, not used by the app yet) |
| `vercel.json` | Security headers (CSP etc.) |
| `sw.js` | Service worker (currently switched off, see LAUNCH-CHECKLIST.md) |

## Vercel environment variables

- `IMGBB_API_KEY` (required for uploads)
- `HUGGINGFACE_TOKEN` (only if you turn on AI summary)
- `FIREBASE_PROJECT_ID` (optional, defaults to `veanorix`)

## Firebase

Security rules live in the Firebase Console (Firestore Database -> Rules). Keep a copy of `firestore.rules` in this repo for reference.

## Local checks

```
node --check script.js
```
