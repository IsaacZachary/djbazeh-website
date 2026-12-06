# djbazeh.com

The DJ Bazeh website: reggae mixes, Lyrical Bazeh lyric videos and bookings.
Plain HTML, CSS and JavaScript, so there is no build step.

## Update the content
Everything that changes lives in `assets/data.js`:
- **New mix:** add a line at the top of `mixes` with the YouTube id, title, length and a sleeve image in `assets/img`.
- **New lyric video:** add a line at the top of `lyrics` with the YouTube id, artist and song.

Commit and push. Netlify redeploys in under a minute.

## Hosting
- Netlify, publish directory `.` (set in `netlify.toml`).
- Booking requests arrive in Netlify under **Forms → booking**. Turn on email notifications there.
- Domain: add `djbazeh.com` under **Domain management**, then point the DNS at Netlify.
