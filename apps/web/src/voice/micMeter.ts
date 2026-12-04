/** Live microphone RMS volume analyzer (0..1) using getUserMedia + AnalyserNode. */

export type MicMeterStatus =
  | "idle"
  | "requesting"
  | "active"
  | "denied"
  | "unavailable"
  | "stopped";

export function startMicIntensityMeter(
  onLevel: (level: number) => void,
  onStatus?: (status: MicMeterStatus) => void,
): () => void {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    onStatus?.("unavailable");
    return () => {};
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    onStatus?.("unavailable");
    return () => {};
  }

  let stopped = false;
  let rafId: number | null = null;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let smoothed = 0;
  let lastUpdateAt = 0;
  let lastReportedLevel = 0;

  onStatus?.("requesting");

  function cleanup() {
    if (stopped) {
      return;
    }
    stopped = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      stream = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    onLevel(0);
    onStatus?.("stopped");
  }

  void navigator.mediaDevices
    .getUserMedia({
      audio: true,
    })
    .then((mediaStream) => {
      if (stopped) {
        for (const track of mediaStream.getTracks()) {
          track.stop();
        }
        return;
      }

      stream = mediaStream;
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => {});
      }
      const source = audioCtx.createMediaStreamSource(mediaStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);

      onStatus?.("active");
      const data = new Uint8Array(analyser.fftSize);

      const sampleFrame = () => {
        if (stopped) {
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (let i = 0; i < data.length; i += 1) {
          const centered = (data[i] - 128) / 128;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / data.length);
        const now = performance.now();
        // Ignore room and device noise, and limit React updates to a calm 20 Hz.
        const linear = rms < 0.012 ? 0 : Math.min(1, (rms - 0.012) * 7.5);
        const boosted = linear > 0 ? Math.pow(linear, 0.75) : 0;
        const alpha = boosted > smoothed ? 0.22 : 0.08;
        smoothed = smoothed + (boosted - smoothed) * alpha;
        if (now - lastUpdateAt >= 50) {
          lastUpdateAt = now;
          const level = smoothed < 0.035 ? 0 : smoothed;
          if (
            Math.abs(level - lastReportedLevel) >= 0.018 ||
            (level === 0 && lastReportedLevel > 0)
          ) {
            lastReportedLevel = level;
            onLevel(level);
          }
        }
        rafId = window.requestAnimationFrame(sampleFrame);
      };

      rafId = window.requestAnimationFrame(sampleFrame);
    })
    .catch((err: unknown) => {
      if (stopped) {
        return;
      }
      const errName =
        err && typeof err === "object" && "name" in err
          ? String((err as { name: unknown }).name)
          : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        onStatus?.("denied");
      } else {
        onStatus?.("unavailable");
      }
    });

  return cleanup;
}
