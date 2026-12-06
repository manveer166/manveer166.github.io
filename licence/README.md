# Payments switch

`config.json` turns payments on and off for each of M's apps, without app updates.

- `server`: the licence server's address (`npm run setup` in the licence server prints it). Empty means payments are off everywhere.
- `apps.<app>.paywall`: `true` switches that app's payments on. Apps read this within about an hour.
- `catalogue`: prices and plans, copied from the licence server's `catalogue.json`.

`mapps-pro.js` is the web library the web apps load. FoldHome has no internet access, so its switch is built into the app instead.
