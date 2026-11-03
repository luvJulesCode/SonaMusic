import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  captureMicrophone,
  decodeReferences,
  fingerprintAudio,
  matchFingerprints,
} from "../src/lib/recognition.js";

const media = new URL("../public/audio/", import.meta.url);
const manifest = JSON.parse(
  readFileSync(new URL("fingerprints.json", media), "utf8"),
);
const references = decodeReferences(manifest);
const catalog = JSON.parse(
  readFileSync(new URL("../shared/catalog.json", import.meta.url), "utf8"),
);

function audio(id) {
  const bytes = readFileSync(fileURLToPath(new URL(`${id}.wav`, media)));
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  const sampleRate = bytes.readUInt32LE(24);
  const pcm = new Float32Array((bytes.length - 44) / 2);
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = bytes.readInt16LE(44 + i * 2) / 32768;
  return { pcm, sampleRate };
}

test("every catalog recording is recognized from an arbitrary 6-second excerpt", () => {
  for (const track of catalog) {
    const { pcm, sampleRate } = audio(track.id);
    const from = Math.floor(7.317 * sampleRate);
    const query = fingerprintAudio(
      pcm.subarray(from, from + 6 * sampleRate),
      sampleRate,
    );
    const result = matchFingerprints(query, references);
    assert.equal(
      result?.id,
      track.id,
      `${track.title} should match its actual recording`,
    );
    assert.ok(result.confidence > 0.8);
  }
});

test("quiet, noisy audio still identifies the matching track", () => {
  const { pcm, sampleRate } = audio("night-drive");
  const clip = pcm.slice(
    Math.floor(11.19 * sampleRate),
    Math.floor(18.19 * sampleRate),
  );
  let state = 527;
  for (let i = 0; i < clip.length; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    clip[i] = clip[i] * 0.18 + (state / 2 ** 32 - 0.5) * 0.012;
  }
  assert.equal(
    matchFingerprints(fingerprintAudio(clip, sampleRate), references)?.id,
    "night-drive",
  );
});

test("silence and too-short recordings do not produce fabricated matches", () => {
  assert.equal(
    matchFingerprints(
      fingerprintAudio(new Float32Array(11025 * 6), 11025),
      references,
    ),
    null,
  );
  const { pcm, sampleRate } = audio("golden-hour");
  assert.equal(
    matchFingerprints(
      fingerprintAudio(pcm.subarray(0, sampleRate), sampleRate),
      references,
    ),
    null,
  );
});

test("unrelated pure tones and white noise do not match the catalog", () => {
  const pure = Float32Array.from(
    { length: 11025 * 6 },
    (_, i) => Math.sin((i * Math.PI * 2 * 440) / 11025) * 0.3,
  );
  assert.equal(
    matchFingerprints(fingerprintAudio(pure, 11025), references),
    null,
  );
  let seed = 77;
  const noise = Float32Array.from({ length: 11025 * 6 }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32 - 0.5;
  });
  assert.equal(
    matchFingerprints(fingerprintAudio(noise, 11025), references),
    null,
  );
});

test("recognition manifest version validation fails clearly", () => {
  assert.throws(
    () => decodeReferences({ ...manifest, version: 900 }),
    /incompatible/,
  );
});

test("microphone permission errors explain the upload alternative", async () => {
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldRecorder = globalThis.MediaRecorder;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => {
          throw new DOMException("Denied", "NotAllowedError");
        },
      },
    },
  });
  globalThis.MediaRecorder = class {};
  try {
    await assert.rejects(captureMicrophone(), /permission was denied/);
  } finally {
    if (oldNavigator)
      Object.defineProperty(globalThis, "navigator", oldNavigator);
    else delete globalThis.navigator;
    if (oldRecorder) globalThis.MediaRecorder = oldRecorder;
    else delete globalThis.MediaRecorder;
  }
});

test("microphone tracks stop if the request is cancelled while permission is pending", async () => {
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const oldRecorder = globalThis.MediaRecorder;
  let stops = 0;
  const controller = new AbortController();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => {
          controller.abort();
          return { getTracks: () => [{ stop: () => stops++ }] };
        },
      },
    },
  });
  globalThis.MediaRecorder = class {};
  try {
    await assert.rejects(captureMicrophone({ signal: controller.signal }), {
      name: "AbortError",
    });
    assert.equal(stops, 1);
  } finally {
    if (oldNavigator)
      Object.defineProperty(globalThis, "navigator", oldNavigator);
    else delete globalThis.navigator;
    if (oldRecorder) globalThis.MediaRecorder = oldRecorder;
    else delete globalThis.MediaRecorder;
  }
});
