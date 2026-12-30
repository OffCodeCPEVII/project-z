# PROJECT Z — TikTok LIVE bridge

This small Node.js service listens to the public LIVE room for `@offcode_rff` and relays chat/gift events to the game over Server-Sent Events (SSE).

## Run locally

Requires Node.js 20+.

```bash
cd live-server
npm install
TIKTOK_USERNAME=offcode_rff npm start
```

The bridge listens on `http://localhost:8787`:
- `GET /health` — connection status
- `GET /events` — live event stream

Set `TIKTOK_USERNAME` to another public creator handle if needed. Set `ALLOWED_ORIGIN` to the exact game origin when hosting publicly.

## Host it

Deploy this folder as a persistent Node.js web service (not a Vercel serverless function):
- Root directory: `live-server`
- Build command: `npm install`
- Start command: `npm start`
- Environment: `TIKTOK_USERNAME=offcode_rff`, `NODE_VERSION=20`
- Health check path: `/health`

Use the service's public HTTPS URL in the game's LIVE Bridge panel. The free hosting tier may sleep or restart; use an always-on service for an actual LIVE session.

## Gift mapping

The bridge forwards actual gift names, IDs, diamond values and final streak counts. The game decides which gift names trigger its existing effects. Unknown gifts are shown in the feed only.

## Important

This uses an unofficial community connector that reverse-engineers TikTok's Webcast stream; it is not a TikTok/ByteDance official API and may break when TikTok changes its protocol. Public LIVE access and signing-provider limits apply. Never put TikTok passwords or session cookies in this service.
