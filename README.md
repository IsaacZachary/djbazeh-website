# Bazeh Radio – djbazeh.com

Static site on Netlify. No build step.

- `assets/data.js` – the only file to edit week to week: mixes, radio schedule, live session, reels, lyric videos.
- `audio/` – mix audio streamed by the radio and the mix players (AAC 96 kbps, keep each file under 100 MB for GitHub).
- `assets/peaks/` – waveforms. After adding a mix: `python3 tools/peaks.py audio/<file>.m4a assets/peaks/<id>.json`
- `media/` – vertical reels, `media/posters/` their cover frames.

Add a mix: put the .m4a in `audio/`, make its waveform, add an entry to `mixes` in data.js, then add its id to any show in `shows` to put it on air.
