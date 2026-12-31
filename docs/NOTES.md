# Notes: Decisions, Risks, Test Log

## Decisions
- Hosting: GitHub Pages, free, no backend.
- Networking: PeerJS (WebRTC) using the public PeerJS cloud for signaling.
- The host screen is the baseline; phone controllers are optional, and unclaimed characters remain playable from the host.
- Use URL query params (not path routes) because GitHub Pages has no server-side routing.
- Conservative Vite build target for older TV browsers.

## Known risks
1. PeerJS public cloud server is best-effort (no uptime guarantee). Test day before and day of.
2. WebRTC may fail across networks. Everyone must be on the same Wi-Fi (not a guest network).
3. Smart TV browser may be old/inconsistent. Fallback: laptop via HDMI as host.
4. Audio autoplay needs a user gesture; confirm a TV remote press counts.
5. Host is a single point of failure. Save state to localStorage so a refresh doesn't wipe it.

## Device test log
(Add entries as you test: date, device, browser, what worked / what broke)

| Date | Device | Browser | Result |
|------|--------|---------|--------|
|      |        |         |        |

## Ideas / backlog (post-MVP)
- 
