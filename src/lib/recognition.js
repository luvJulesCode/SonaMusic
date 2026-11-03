/** Real, local audio recognition for Sona's original demonstration catalog.
 * The spectral fingerprints match short recordings against the actual audio.
 * No audio leaves the browser unless the caller explicitly uses its provider.
 */
const SAMPLE_RATE = 11025;
const FFT_SIZE = 2048;
const HOP = 1024;
const BANDS = 64;
const MIN_SECONDS = 2;
const MAX_QUERY_FRAMES = 92;
const window = Float64Array.from(
  { length: FFT_SIZE },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)),
);
const edges = Float64Array.from(
  { length: BANDS + 1 },
  (_, i) => 80 * (5000 / 80) ** (i / BANDS),
);
const bandMap = Int16Array.from({ length: FFT_SIZE / 2 + 1 }, (_, bin) => {
  const hz = (bin * SAMPLE_RATE) / FFT_SIZE;
  for (let band = 0; band < BANDS; band++)
    if (hz >= edges[band] && hz < edges[band + 1]) return band;
  return -1;
});
let referencePromise;
let decodedReferences;

function checkAbort(signal) {
  if (signal?.aborted)
    throw new DOMException("Recognition cancelled.", "AbortError");
}

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    const wr = Math.cos(angle),
      wi = Math.sin(angle);
    for (let at = 0; at < n; at += length) {
      let ur = 1,
        ui = 0;
      for (let j = 0; j < length / 2; j++) {
        const i = at + j,
          k = i + length / 2;
        const tr = real[k] * ur - imag[k] * ui;
        const ti = real[k] * ui + imag[k] * ur;
        real[k] = real[i] - tr;
        imag[k] = imag[i] - ti;
        real[i] += tr;
        imag[i] += ti;
        const next = ur * wr - ui * wi;
        ui = ur * wi + ui * wr;
        ur = next;
      }
    }
  }
}

/** Exported for deterministic audio tests and offline tooling. */
export function fingerprintAudio(samples, sampleRate = SAMPLE_RATE) {
  let pcm = samples;
  if (sampleRate !== SAMPLE_RATE) {
    const ratio = sampleRate / SAMPLE_RATE;
    pcm = new Float32Array(Math.floor(samples.length / ratio));
    for (let i = 0; i < pcm.length; i++) {
      const position = i * ratio,
        left = Math.floor(position),
        blend = position - left;
      pcm[i] =
        samples[left] * (1 - blend) +
        (samples[left + 1] ?? samples[left]) * blend;
    }
  }
  const frames = [],
    energies = [];
  for (let start = 0; start + FFT_SIZE <= pcm.length; start += HOP) {
    let energy = 0;
    for (let i = 0; i < FFT_SIZE; i++) energy += pcm[start + i] ** 2;
    const rms = Math.sqrt(energy / FFT_SIZE);
    energies.push(rms);
    const real = new Float64Array(FFT_SIZE),
      imag = new Float64Array(FFT_SIZE);
    const gain = 0.12 / Math.max(rms, 1e-8);
    for (let i = 0; i < FFT_SIZE; i++)
      real[i] = pcm[start + i] * window[i] * gain;
    fft(real, imag);
    const vector = new Float32Array(BANDS);
    for (let bin = 0; bin <= FFT_SIZE / 2; bin++) {
      const band = bandMap[bin];
      if (band >= 0) vector[band] += real[bin] ** 2 + imag[bin] ** 2;
    }
    let mean = 0;
    for (let band = 0; band < BANDS; band++)
      mean += vector[band] = Math.log1p(vector[band] * 10);
    mean /= BANDS;
    let norm = 0;
    for (let band = 0; band < BANDS; band++) {
      vector[band] -= mean;
      norm += vector[band] ** 2;
    }
    norm = Math.sqrt(norm) || 1;
    for (let band = 0; band < BANDS; band++) vector[band] /= norm;
    frames.push(vector);
  }
  return { frames, energies };
}

/** Decode a reference manifest, keeping this pure so tests can verify matching. */
export function decodeReferences(manifest) {
  if (
    manifest.version !== 1 ||
    manifest.bands !== BANDS ||
    manifest.hop !== HOP ||
    manifest.fftSize !== FFT_SIZE ||
    manifest.sampleRate !== SAMPLE_RATE
  ) {
    throw new Error(
      "The audio recognition catalog is incompatible. Please reload the app.",
    );
  }
  return manifest.tracks.map((track) => {
    const raw = Uint8Array.from(atob(track.data), (c) => c.charCodeAt(0));
    const signed = new Int8Array(raw.buffer);
    const frames = [];
    for (let i = 0; i < track.frames; i++) {
      const vector = Float32Array.from(
        signed.subarray(i * BANDS, (i + 1) * BANDS),
        (x) => x / 127,
      );
      const norm = Math.hypot(...vector) || 1;
      frames.push(vector.map((x) => x / norm));
    }
    return { id: track.id, frames };
  });
}

/** Returns a ranked match only when the signal and matching margin support it. */
export function matchFingerprints(query, references) {
  if (query.frames.length < (MIN_SECONDS * SAMPLE_RATE) / HOP) return null;
  const audible = query.energies.filter((value) => value > 0.001);
  if (audible.length < (MIN_SECONDS * SAMPLE_RATE) / HOP) return null;
  // A short representative excerpt keeps recognition responsive for full songs.
  let start = query.energies.findIndex((value) => value > 0.003);
  if (start < 0) start = 0;
  const frames = query.frames.slice(start, start + MAX_QUERY_FRAMES);
  if (frames.length < 18) return null;
  const ranking = [];
  for (const reference of references) {
    let best = -1;
    for (
      let offset = 0;
      offset + frames.length <= reference.frames.length;
      offset++
    ) {
      let score = 0,
        count = 0;
      for (let i = 0; i < frames.length; i += 2) {
        const a = frames[i],
          b = reference.frames[offset + i];
        let similarity = 0;
        for (let j = 0; j < BANDS; j++) similarity += a[j] * b[j];
        score += similarity;
        count++;
      }
      score /= count;
      if (score > best) best = score;
    }
    ranking.push({ id: reference.id, score: best });
  }
  ranking.sort((a, b) => b.score - a.score);
  const [best, second] = ranking;
  if (
    !best ||
    best.score < 0.78 ||
    (second && best.score - second.score < 0.035)
  )
    return null;
  return {
    id: best.id,
    confidence: Math.max(0, Math.min(1, best.score)),
    score: best.score,
  };
}

async function loadReferences(signal) {
  checkAbort(signal);
  if (decodedReferences) return decodedReferences;
  if (!referencePromise)
    referencePromise = fetch("/audio/fingerprints.json")
      .then((response) => {
        if (!response.ok)
          throw new Error(
            "The recognition catalog could not be loaded. Try again in a moment.",
          );
        return response.json();
      })
      .then((manifest) => (decodedReferences = decodeReferences(manifest)))
      .catch((error) => {
        referencePromise = undefined;
        throw error;
      });
  const refs = await referencePromise;
  checkAbort(signal);
  return refs;
}

/** Identify an uploaded audio file, or a Blob captured by captureMicrophone. */
export async function recognizeFile(file, tracks, { signal, onProgress } = {}) {
  checkAbort(signal);
  if (!file?.size) throw new Error("Choose an audio file to identify.");
  if (file.size > 25 * 1024 * 1024)
    throw new Error("Choose an audio sample smaller than 25 MB.");
  onProgress?.(0.05);
  const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioContext)
    throw new Error(
      "Audio recognition is not supported by this browser. Try Chrome, Edge, or Safari.",
    );
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  let decoded;
  try {
    const data = await file.arrayBuffer();
    checkAbort(signal);
    decoded = await context.decodeAudioData(data);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error(
      "This audio could not be read. Try a WAV, MP3, M4A, or WebM file.",
    );
  } finally {
    await context.close();
  }
  checkAbort(signal);
  if (decoded.duration < MIN_SECONDS)
    throw new Error("Use an audio sample at least 2 seconds long.");
  onProgress?.(0.3);
  // Bound analysis work even when the user uploads a full-length song.
  const mono = new Float32Array(
    Math.min(decoded.length, Math.ceil(decoded.sampleRate * 20)),
  );
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const pcm = decoded.getChannelData(channel);
    for (let i = 0; i < mono.length; i++)
      mono[i] += pcm[i] / decoded.numberOfChannels;
  }
  const refs = await loadReferences(signal);
  const query = fingerprintAudio(mono, decoded.sampleRate);
  onProgress?.(0.65);
  // Yield before matching so the listening UI can paint its progress.
  await new Promise((resolve) => setTimeout(resolve, 0));
  checkAbort(signal);
  const result = matchFingerprints(query, refs);
  onProgress?.(1);
  if (!result) return null;
  const track = tracks.find((track) => track.id === result.id);
  return track ? { track, confidence: result.confidence } : null;
}

/** Capture real microphone audio. Tracks always stop on success, error, or abort. */
export async function captureMicrophone({
  signal,
  durationMs = 7000,
  onProgress,
} = {}) {
  checkAbort(signal);
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
    throw new Error(
      "Microphone access needs a secure HTTPS connection or localhost. You can also upload an audio sample.",
    );
  }
  if (!globalThis.MediaRecorder)
    throw new Error(
      "Recording is not supported in this browser. Upload an audio sample instead.",
    );
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      },
    });
  } catch (error) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError")
      throw new Error(
        "Microphone permission was denied. Allow microphone access in your browser, or upload an audio sample.",
      );
    if (error.name === "NotFoundError")
      throw new Error(
        "No microphone was found. Connect a microphone or upload an audio sample.",
      );
    throw new Error(
      "The microphone is unavailable. Close other recording apps and try again.",
    );
  }
  try {
    checkAbort(signal);
    const preferred = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    const mimeType = preferred.find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    const recorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType } : undefined,
    );
    const blob = await new Promise((resolve, reject) => {
      const chunks = [];
      const start = Date.now();
      let timeout,
        interval,
        settled = false;
      const cleanup = () => {
        clearTimeout(timeout);
        clearInterval(interval);
        signal?.removeEventListener("abort", abort);
      };
      const fail = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };
      const abort = () => {
        fail(new DOMException("Recognition cancelled.", "AbortError"));
        if (recorder.state !== "inactive") recorder.stop();
      };
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () =>
        fail(
          new Error("Audio recording failed. Try uploading a sample instead."),
        );
      recorder.onstop = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
      };
      signal?.addEventListener("abort", abort, { once: true });
      recorder.start();
      onProgress?.(0);
      interval = setInterval(
        () => onProgress?.(Math.min(1, (Date.now() - start) / durationMs)),
        100,
      );
      timeout = setTimeout(() => {
        onProgress?.(1);
        if (recorder.state !== "inactive") recorder.stop();
      }, durationMs);
    });
    checkAbort(signal);
    return blob;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

export async function recognizeMicrophone(tracks, options = {}) {
  const blob = await captureMicrophone(options);
  return recognizeFile(blob, tracks, options);
}
