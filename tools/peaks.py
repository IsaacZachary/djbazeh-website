# Make a waveform file for a mix: python3 tools/peaks.py audio/x.m4a assets/peaks/x.json
import sys, subprocess, json, numpy as np
src, out = sys.argv[1], sys.argv[2]
raw = subprocess.run(["ffmpeg","-v","error","-i",src,"-ac","1","-ar","2000","-f","s16le","-"],capture_output=True).stdout
a = np.abs(np.frombuffer(raw, dtype=np.int16).astype(np.float32))
n = 600; chunks = np.array_split(a, n)
v = np.array([np.sqrt(np.mean(c**2)) if len(c) else 0 for c in chunks])
lo, hi = np.percentile(v, 2), np.percentile(v, 99.5)
v = np.clip((v - lo * 0.7) / ((hi - lo * 0.7) or 1), 0, 1)
json.dump([int(min(255, x * 235 + 12)) for x in v], open(out, "w"))
