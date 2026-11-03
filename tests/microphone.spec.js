import { test, expect, chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const captureFile = fileURLToPath(
  new URL("../public/audio/night-drive.wav", import.meta.url),
);
let browser;

test.beforeAll(async () => {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    args: [
      "--no-sandbox",
      "--autoplay-policy=no-user-gesture-required",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${captureFile}`,
    ],
  });
});

test.afterAll(async () => {
  await browser?.close();
});

async function listeningPage() {
  const context = await browser.newContext({
    baseURL: "http://127.0.0.1:3002",
    viewport: { width: 1440, height: 1000 },
    permissions: ["microphone"],
  });
  // Observe native streams while preserving real getUserMedia and MediaRecorder.
  await context.addInitScript(() => {
    window.__sonaCapturedStreams = [];
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      window.__sonaCapturedStreams.push(stream);
      return stream;
    };
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Find your frequency." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Identify a song", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return { page, context, dialog };
}

async function tracksStopped(page) {
  return page.evaluate(() => {
    const streams = window.__sonaCapturedStreams;
    return (
      streams.length > 0 &&
      streams.every((stream) =>
        stream.getTracks().every((track) => track.readyState === "ended"),
      )
    );
  });
}

test("recognizes actual microphone audio after native MediaRecorder encoding, then releases the microphone", async () => {
  const { page, context, dialog } = await listeningPage();
  try {
    await dialog
      .getByRole("button", { name: "Start listening", exact: true })
      .click();
    await expect(
      dialog.getByRole("heading", {
        name: "Listening for your next favorite",
        exact: true,
      }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__sonaCapturedStreams.length))
      .toBe(1);
    await expect(
      dialog.getByText("FOUND YOUR FREQUENCY", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      dialog.getByRole("heading", { name: "Night Drive", exact: true }),
    ).toBeVisible();
    await expect(dialog.getByText("Kairo", { exact: true })).toBeVisible();
    await expect.poll(() => tracksStopped(page)).toBe(true);
    await dialog.getByRole("button", { name: /Your discoveries/ }).click();
    await expect(dialog.locator(".recognition-history")).toContainText(
      "Night Drive",
    );
  } finally {
    await context.close();
  }
});

test("cancelling a live microphone capture releases every native audio track without saving a discovery", async () => {
  const { page, context, dialog } = await listeningPage();
  try {
    await dialog
      .getByRole("button", { name: "Start listening", exact: true })
      .click();
    await expect
      .poll(() => page.evaluate(() => window.__sonaCapturedStreams.length))
      .toBe(1);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(
      dialog.getByRole("heading", { name: "Tap to discover", exact: true }),
    ).toBeVisible();
    await expect.poll(() => tracksStopped(page)).toBe(true);
    await expect(
      dialog.getByText("FOUND YOUR FREQUENCY", { exact: true }),
    ).not.toBeVisible();
    await dialog.getByRole("button", { name: /Your discoveries/ }).click();
    await expect(
      dialog.getByRole("heading", {
        name: "Every discovery starts somewhere",
        exact: true,
      }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
