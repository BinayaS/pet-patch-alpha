// Frame clock: even motion at 60 / 75 / 144 Hz (copied from Game Dev/tools/frame-pacing; keep the copies the same).
//
// Why: a game can draw a steady 60 fps and still judder. THREE.Clock.getDelta() and performance.now() measure when the
// JS callback HAPPENS to run, which wanders 1-3 ms from frame to frame (GC, compositor, other tabs), while the screen
// shows every frame exactly one refresh apart. Each frame then moves the world a different distance (measured in the
// PS1 house: 7% step spread, 43 of 239 frames more than 10% off), and the eye reads that as jitter.
// Fix: take dt from the requestAnimationFrame timestamp (the frame's own time) and snap it to whole display refreshes.
// The refresh is the mean of the last 32 intervals near their median (a mean, so rounded timestamps 16, 17, 17 ms still
// give 16.67 ms and game time keeps pace with real time). Real hitches pass through unchanged.
// dt 0 (first frame, hidden tab, first frame back, repeated timestamp) = do not simulate this frame.
export function createFrameClock({ maxDt = 1 / 20 } = {}) {
  const N = 32, buf = new Float64Array(N), sorted = new Float64Array(N);
  let i = 0, fill = 0, refresh = 1 / 60, last = -1;
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { last = -1; });
  return {
    /** Seconds per display refresh, as measured. */
    get refresh() { return refresh; },
    /** Call once per frame with the requestAnimationFrame timestamp (ms). Returns the dt to simulate, in seconds. */
    tick(tMs) {
      if (last < 0 || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) { last = tMs; return 0; }
      const raw = (tMs - last) / 1000;
      last = tMs;
      if (raw <= 0) return 0;
      if (raw < 0.05) { buf[i] = raw; i = (i + 1) % N; if (fill < N) fill++; }
      if (i === 0 && fill === N) {
        sorted.set(buf); sorted.sort();
        const med = sorted[N >> 1];
        let sum = 0, cnt = 0;
        for (let k = 0; k < N; k++) if (Math.abs(sorted[k] - med) < 0.25 * med) { sum += sorted[k]; cnt++; }
        refresh = sum / cnt;
      }
      const n = Math.max(1, Math.round(raw / refresh));
      const dt = n <= 8 && Math.abs(raw - n * refresh) < 0.25 * refresh ? n * refresh : raw;
      return Math.min(dt, maxDt);
    },
  };
}
