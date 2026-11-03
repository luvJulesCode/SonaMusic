import { test, expect } from "@playwright/test";

const runtimeErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  runtimeErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page), "browser JavaScript errors").toEqual([]);
});

async function ready(page) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Find your frequency." }),
  ).toBeVisible();
}

async function navigate(page, name) {
  const button = page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true });
  const opener = page.getByRole("button", {
    name: "Open navigation",
    exact: true,
  });
  if (await opener.isVisible()) await opener.click();
  await button.click();
}

async function openRecognition(page) {
  await page
    .getByRole("button", { name: "Identify a song", exact: true })
    .click();
  return page.getByRole("dialog", { name: "A name for that feeling" });
}

function unrelatedWave() {
  // A valid audible 440 Hz test tone, deliberately absent from the Sona catalog.
  const rate = 22050,
    seconds = 4,
    length = rate * seconds;
  const wav = Buffer.alloc(44 + length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++)
    wav.writeInt16LE(
      Math.round(Math.sin((i * Math.PI * 2 * 440) / rate) * 13000),
      44 + i * 2,
    );
  return wav;
}

test("plays actual audio, pauses, seeks, advances the queue, and controls sound", async ({
  page,
}) => {
  await ready(page);
  const player = page.getByRole("contentinfo", { name: "Music player" });
  const audio = page.locator("audio");
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => audio.evaluate((node) => node.paused)).toBe(false);
  await expect
    .poll(() => audio.evaluate((node) => node.currentTime))
    .toBeGreaterThan(0.2);
  await expect
    .poll(() => audio.evaluate((node) => node.readyState))
    .toBeGreaterThan(1);
  await player.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => audio.evaluate((node) => node.paused)).toBe(true);
  const seek = player.getByRole("slider", { name: "Seek", exact: true });
  const bounds = await seek.boundingBox();
  await seek.click({
    position: { x: bounds.width * 0.45, y: bounds.height / 2 },
  });
  await expect
    .poll(() => audio.evaluate((node) => node.currentTime))
    .toBeGreaterThan(8);
  await player.getByRole("button", { name: "Next song", exact: true }).click();
  await expect(player.locator(".now-playing strong")).toHaveText("Golden Hour");
  await expect
    .poll(() => audio.evaluate((node) => node.currentSrc))
    .toContain("golden-hour.wav");
  await expect.poll(() => audio.evaluate((node) => node.paused)).toBe(false);
  await player.getByRole("button", { name: "Mute", exact: true }).click();
  await expect.poll(() => audio.evaluate((node) => node.volume)).toBe(0);
  await player.getByRole("button", { name: "Unmute", exact: true }).click();
  await expect
    .poll(() => audio.evaluate((node) => node.volume))
    .toBeGreaterThan(0);
  await player
    .getByRole("button", { name: "Turn shuffle on", exact: true })
    .click();
  await expect(
    player.getByRole("button", { name: "Turn shuffle off", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await player
    .getByRole("button", { name: "Repeat: off", exact: true })
    .click();
  await expect(
    player.getByRole("button", { name: "Repeat: all", exact: true }),
  ).toBeVisible();
});

test("searches artists and songs, filters genres, and saves liked music across reload", async ({
  page,
}) => {
  await ready(page);
  const search = page.getByRole("textbox", {
    name: "Search songs, artists, or albums",
  });
  await search.fill("Kairo");
  await expect(page.locator(".track-row")).toHaveCount(2);
  await expect(page.locator(".track-row").first()).toContainText("Night Drive");
  await expect(page.locator(".track-row").last()).toContainText("Neon Rain");
  await search.fill("Velvet Skies");
  await expect(page.locator(".track-row")).toHaveCount(1);
  const like = page
    .locator(".track-row")
    .getByRole("button", { name: "Like Velvet Skies", exact: true });
  await like.click();
  await expect(page.getByRole("status")).toContainText(
    "Added to your liked songs",
  );
  await page.reload();
  await page
    .getByRole("textbox", { name: "Search songs, artists, or albums" })
    .fill("Velvet Skies");
  await expect(
    page
      .locator(".track-row")
      .getByRole("button", { name: "Unlike Velvet Skies", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Search songs, artists, or albums" })
    .fill("this-track-does-not-exist");
  await expect(
    page.getByRole("heading", { name: "No sounds found. Yet." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Explore all music", exact: true })
    .click();
  await expect(page.locator(".track-row")).toHaveCount(12);
  await page
    .locator(".genre-filters")
    .getByRole("button", { name: "Jazz", exact: true })
    .click();
  await expect(page.locator(".track-row")).toHaveCount(1);
});

test("creates a playlist, adds a song from track options, then removes and deletes it", async ({
  page,
}) => {
  await ready(page);
  await page
    .getByRole("button", { name: "Create playlist", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Playlist name" })
    .fill("A test-day soundtrack");
  await dialog
    .getByRole("textbox", { name: /A few words about it/ })
    .fill("Songs for a real browser journey.");
  await dialog
    .getByRole("button", { name: "Create playlist", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "A test-day soundtrack", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Every great playlist starts with one song",
      exact: true,
    }),
  ).toBeVisible();
  await navigate(page, "Search");
  await page
    .getByRole("button", { name: "More options for Golden Hour", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "A test-day soundtrack", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .locator(".playlist-nav")
    .getByRole("button", { name: /A test-day soundtrack/ })
    .click();
  await expect(page.locator(".track-row")).toHaveCount(1);
  await expect(page.locator(".track-row")).toContainText("Golden Hour");
  await page
    .getByRole("button", { name: "Remove Golden Hour", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Every great playlist starts with one song",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete playlist", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your library." }),
  ).toBeVisible();
  await expect(page.locator(".playlist-nav")).not.toContainText(
    "A test-day soundtrack",
  );
});

test("shares a track, likes and comments on the post, and follows another listener", async ({
  page,
}) => {
  await ready(page);
  await navigate(page, "Community");
  await expect(
    page.getByRole("heading", { name: "Good music. Great company." }),
  ).toBeVisible();
  const message = `A golden little moment ${Date.now()}`;
  await page
    .getByRole("textbox", { name: "Share a music moment" })
    .fill(message);
  await page.getByRole("button", { name: "Add a song", exact: true }).click();
  await page
    .getByLabel("Attach a song", { exact: true })
    .selectOption("golden-hour");
  await page
    .getByRole("button", { name: "Share a moment", exact: true })
    .click();
  const post = page.locator(".community-post").filter({
    has: page.locator(".community-post-text", { hasText: message }),
  });
  await expect(post).toBeVisible();
  await expect(post).toContainText("Golden Hour");
  await post
    .getByRole("button", { name: "Like post by Alex Morgan", exact: true })
    .click();
  await expect(
    post.getByRole("button", {
      name: "Unlike post by Alex Morgan",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await post.getByRole("button", { name: "Comment", exact: true }).click();
  await post
    .getByRole("textbox", { name: "Write a comment", exact: true })
    .fill("This belongs on repeat.");
  await post.getByRole("button", { name: "Send comment", exact: true }).click();
  await expect(post.locator(".community-comment")).toContainText(
    "This belongs on repeat.",
  );
  const follow = page
    .locator(".community-aside")
    .getByRole("button", { name: /^Follow / })
    .first();
  const label = await follow.getAttribute("aria-label");
  await follow.click();
  await expect(
    page.getByRole("button", {
      name: label.replace("Follow ", "Unfollow "),
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: /^Following/ }).click();
  await expect(post).toBeVisible();
  await page.reload();
  const restoredPost = page
    .locator(".community-post")
    .filter({ hasText: message });
  await restoredPost
    .getByRole("button", { name: "1 comment", exact: true })
    .click();
  await expect(restoredPost.locator(".community-comment")).toContainText(
    "This belongs on repeat.",
  );
});

test("registers an account, signs out, and signs back in with saved collection", async ({
  page,
}) => {
  await ready(page);
  const email = `listener-${Date.now()}@example.com`;
  const password = "Sona-test-password-42";
  await page
    .getByRole("textbox", { name: "Search songs, artists, or albums" })
    .fill("Velvet Skies");
  await page
    .locator(".track-row")
    .getByRole("button", { name: "Like Velvet Skies", exact: true })
    .click();
  await expect(
    page
      .locator(".track-row")
      .getByRole("button", { name: "Unlike Velvet Skies", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page
    .getByRole("button", { name: "Account settings", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Your name", exact: true })
    .fill("Robin Browser");
  await dialog
    .getByRole("textbox", { name: "Email address", exact: true })
    .fill(email);
  await dialog.getByLabel("Password", { exact: true }).fill(password);
  await dialog
    .getByRole("button", { name: "Make yourself at home", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".sidebar-user")).toContainText("Robin Browser");
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.locator(".sidebar-user")).toContainText("Alex Morgan");
  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  await page
    .getByRole("button", { name: "Account settings", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await dialog
    .getByRole("textbox", { name: "Email address", exact: true })
    .fill(email);
  await dialog.getByLabel("Password", { exact: true }).fill(password);
  await dialog
    .getByRole("button", { name: "Sign in", exact: true })
    .last()
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".sidebar-user")).toContainText("Robin Browser");
  await expect(
    page
      .locator(".track-row")
      .getByRole("button", { name: "Unlike Velvet Skies", exact: true }),
  ).toBeVisible();
});

test("identifies real catalog audio and saves a playable discovery", async ({
  page,
}) => {
  await ready(page);
  const dialog = await openRecognition(page);
  await dialog
    .getByRole("button", { name: "Try a demo sample", exact: true })
    .click();
  await expect(
    dialog.getByText("FOUND YOUR FREQUENCY", { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    dialog.getByRole("heading", { name: "Night Drive", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: /Your discoveries/ }).click();
  await expect(dialog.locator(".recognition-history")).toContainText(
    "Night Drive",
  );
  await dialog
    .locator(".recognition-history")
    .getByRole("button", { name: /Night Drive/ })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect
    .poll(() => page.locator("audio").evaluate((node) => node.paused))
    .toBe(false);
});

test("rejects unrelated uploaded audio without inventing a recognition result", async ({
  page,
}) => {
  await ready(page);
  const dialog = await openRecognition(page);
  await dialog
    .getByLabel("Upload audio sample", { exact: true })
    .setInputFiles({
      name: "unrelated-tone.wav",
      mimeType: "audio/wav",
      buffer: unrelatedWave(),
    });
  await expect(
    dialog.getByRole("heading", { name: "No match this time", exact: true }),
  ).toBeVisible({ timeout: 20_000 });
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
});

test("supports mobile navigation and keeps pages and dialogs within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const noOverflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  await expect.poll(noOverflow).toBe(true);
  await navigate(page, "Community");
  await expect(
    page.getByRole("heading", { name: "Good music. Great company." }),
  ).toBeVisible();
  await expect.poll(noOverflow).toBe(true);
  await navigate(page, "Your library");
  await expect(
    page.getByRole("heading", { name: "Your library." }),
  ).toBeVisible();
  await expect.poll(noOverflow).toBe(true);
  const dialog = await openRecognition(page);
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("contentinfo", { name: "Music player" }),
  ).toBeVisible();
});

test("keeps duplicate queue entries in order when playing and advancing from the final entry", async ({
  page,
}) => {
  await ready(page);
  await navigate(page, "Search");
  for (let i = 0; i < 2; i++) {
    await page
      .getByRole("button", {
        name: "More options for Golden Hour",
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add to queue", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
  }
  const player = page.getByRole("contentinfo", { name: "Music player" });
  await player.getByRole("button", { name: "Open queue", exact: true }).click();
  const entries = page.locator(".queue-list > button");
  await expect(entries).toHaveCount(14);
  await expect(entries.last()).toContainText("Golden Hour");
  await entries.last().click();
  await expect(player.locator(".now-playing strong")).toHaveText("Golden Hour");
  await player.getByRole("button", { name: "Next song", exact: true }).click();
  await expect(player.locator(".now-playing strong")).toHaveText("Night Drive");
  await player
    .getByRole("button", { name: "Previous song", exact: true })
    .click();
  await expect(player.locator(".now-playing strong")).toHaveText("Golden Hour");
});
