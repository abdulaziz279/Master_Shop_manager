# Master Shop Manager

Mobile-responsive shop management and POS web app with Firebase cloud sync, cashier accounts, Bluetooth thermal receipt printing, PDF receipt sharing, midnight balance resets, live team chat, and offline support.

## Deploying to GitHub Pages (Important)

This app is a **Vite + React** project and must be **built** before GitHub Pages can serve it. If GitHub Pages is set to deploy straight from the `main` branch root, the site will show a **blank page**.

Use GitHub Actions instead:

1. Open your repository on GitHub and go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions** (not *Deploy from a branch*).
3. Push to `main` (or `master`), or open the **Actions** tab and run **Deploy to GitHub Pages**.

## Firebase Authorized Domain (Google Sign-In)

After publishing, open **Firebase Console → Authentication → Settings → Authorized domains** and add your GitHub Pages domain (for example `yourusername.github.io`) so Google Sign-In works on the live link.

## Local Development

```bash
npm install
npm run dev
npm run build
```
