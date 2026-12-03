# RKM Music

Mobile-first dark music-discovery prototype. Demo tracks remain available. Yandex Music is connected through its official share/embed workflow: search is performed on Yandex Music, and users can save official iframe embeds in this app.

## Run

Node.js 20+: `npm start`, then open `http://localhost:3000`.

## Using Yandex Music

1. Open Search in RKM Music and enter a track or artist.
2. Tap **Искать в Яндекс Музыке**. The query opens on the official Yandex Music website.
3. On Yandex Music, choose a track/album/playlist and use its Share/Embed option to copy the official iframe code.
4. Return to RKM Music, paste that iframe code, optionally add a label, and tap **Добавить в мою музыку**.
5. Play saved embeds in the Yandex widget. Favorites and recently opened embeds are saved locally in the browser.

This works without a Yandex API key and does not scrape the Yandex catalog or access account credentials. Search results cannot be listed directly inside RKM Music because there is no supported public catalog API for this use. Full-track availability and playback controls are determined by Yandex, the user's account/subscription, and region. The official widget is kept intact; the app does not extract audio, hide the player, or proxy streams.

Recommendations are a future enhancement dependent on catalog access. For now, the app keeps a local list of embeds and can link to Yandex search; it does not claim to receive personalized recommendations from Yandex.

## Deployment

Deploy the Node service from this repository with `npm start`. No Flask service or `FLASK_API_URL` is needed for the Yandex embed workflow. The `backend/` Flask service is retained only for optional YouTube metadata search and is not used by the current UI.

Data in favorites/history is saved to this browser's `localStorage`, not synchronized between devices.
