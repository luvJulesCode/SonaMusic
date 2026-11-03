import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../server/app.js";

const tracks = Array.from({ length: 8 }, (_, i) => ({
  id: `track-${i}`,
  title: `Song ${i}`,
  artist: `Artist ${i}`,
  album: `Album ${i}`,
  genre: "Electronic",
  duration: 60,
  cover: `/art/track-${i}.svg`,
  src: `/audio/track-${i}.wav`,
  color: "#b5d69c",
}));
function setup(t, options = {}) {
  const app = createApp({ dbPath: ":memory:", tracks, ...options });
  t.after(() => app.locals.db.close());
  return { app, agent: request.agent(app) };
}
async function bootstrap(agent) {
  return (await agent.get("/api/bootstrap").expect(200)).body;
}

test("bootstrap creates an isolated demo session and returns a usable catalog", async (t) => {
  const { app, agent } = setup(t);
  const result = await agent.get("/api/bootstrap").expect(200);
  assert.match(result.headers["set-cookie"][0], /HttpOnly/);
  assert.match(result.headers["set-cookie"][0], /SameSite=Lax/);
  assert.match(result.headers["cache-control"], /no-store/);
  assert.equal(result.body.tracks.length, 8);
  assert.equal(result.body.user.isDemo, true);
  assert.equal(result.body.playlists.length, 3);
  assert.equal(result.body.likedTrackIds.length, 3);
  assert.equal(result.body.posts.length, 4);
  assert.equal(result.body.people.length, 4);
  assert.equal(result.body.user.password_hash, undefined);
  assert.equal(result.body.user.email, undefined);
  assert.equal((await bootstrap(agent)).user.id, result.body.user.id);
  const other = await bootstrap(request.agent(app));
  assert.notEqual(other.user.id, result.body.user.id);
  assert.notEqual(other.playlists[0].id, result.body.playlists[0].id);
});

test("account registration preserves demo library and supports sign-out and password login", async (t) => {
  const { app, agent } = setup(t);
  const demo = await bootstrap(agent);
  await agent
    .post("/api/recognitions")
    .send({ trackId: "track-3", source: "upload" })
    .expect(201);
  const registration = await agent
    .post("/api/auth/register")
    .send({
      name: "Robin Stone",
      email: "ROBIN@example.com",
      password: "correct horse battery",
    })
    .expect(201);
  assert.equal(registration.body.user.name, "Robin Stone");
  assert.equal(registration.body.user.isDemo, false);
  assert.notEqual(registration.body.user.id, demo.user.id);
  const registered = await bootstrap(agent);
  assert.deepEqual(registered.likedTrackIds, demo.likedTrackIds);
  assert.deepEqual(
    registered.playlists.map((p) => p.id),
    demo.playlists.map((p) => p.id),
  );
  assert.equal(registered.recognitionHistory.length, 1);
  const stored = app.locals.db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(registered.user.id);
  assert.notEqual(stored.password_hash, "correct horse battery");
  assert.equal(stored.email, "robin@example.com");
  await agent.post("/api/auth/logout").expect(200);
  await agent.post("/api/playlists").send({ name: "Unauthorized" }).expect(401);
  await agent
    .post("/api/auth/login")
    .send({ email: "robin@example.com", password: "wrong password" })
    .expect(401);
  await agent
    .post("/api/auth/login")
    .send({ email: "robin@example.com", password: "correct horse battery" })
    .expect(200);
  assert.equal((await bootstrap(agent)).user.id, registered.user.id);
  await request(app)
    .post("/api/auth/register")
    .send({
      name: "Robin",
      email: "robin@example.com",
      password: "more than eight",
    })
    .expect(409);
});

test("likes toggle and playlist CRUD persist while respecting ownership", async (t) => {
  const { app, agent } = setup(t);
  await bootstrap(agent);
  assert.deepEqual((await agent.post("/api/likes/track-7").expect(200)).body, {
    liked: true,
  });
  assert.ok((await bootstrap(agent)).likedTrackIds.includes("track-7"));
  assert.deepEqual((await agent.post("/api/likes/track-7").expect(200)).body, {
    liked: false,
  });
  const created = (
    await agent
      .post("/api/playlists")
      .send({ name: "Weekend", description: "Our Saturday soundtrack" })
      .expect(201)
  ).body;
  assert.deepEqual(created.trackIds, []);
  const added = (
    await agent
      .post(`/api/playlists/${created.id}/tracks`)
      .send({ trackId: "track-1" })
      .expect(200)
  ).body;
  assert.deepEqual(added.trackIds, ["track-1"]);
  await agent
    .post(`/api/playlists/${created.id}/tracks`)
    .send({ trackId: "track-1" })
    .expect(200);
  assert.deepEqual(
    (await bootstrap(agent)).playlists.find((p) => p.id === created.id)
      .trackIds,
    ["track-1"],
  );
  const other = request.agent(app);
  await bootstrap(other);
  await other
    .patch(`/api/playlists/${created.id}`)
    .send({ name: "Stolen" })
    .expect(404);
  await other
    .post(`/api/playlists/${created.id}/tracks`)
    .send({ trackId: "track-2" })
    .expect(404);
  await other.delete(`/api/playlists/${created.id}`).expect(404);
  await agent
    .patch(`/api/playlists/${created.id}`)
    .send({ name: "Long weekend", description: "Even better" })
    .expect(200);
  assert.equal(
    (await bootstrap(agent)).playlists.find((p) => p.id === created.id).name,
    "Long weekend",
  );
  const removed = await agent
    .delete(`/api/playlists/${created.id}/tracks/track-1`)
    .expect(200);
  assert.deepEqual(removed.body.trackIds, []);
  await agent.delete(`/api/playlists/${created.id}`).expect(200);
  assert.equal(
    (await bootstrap(agent)).playlists.find((p) => p.id === created.id),
    undefined,
  );
});

test("posts, likes, comments, and follows are functional across listeners", async (t) => {
  const { app, agent } = setup(t);
  const user = (await bootstrap(agent)).user;
  const created = await agent
    .post("/api/posts")
    .send({ text: "A new favorite!", trackId: "track-5" })
    .expect(201);
  assert.equal(created.body.user.id, user.id);
  assert.equal(created.body.trackId, "track-5");
  const other = request.agent(app);
  await bootstrap(other);
  const liked = await other
    .post(`/api/posts/${created.body.id}/like`)
    .expect(200);
  assert.deepEqual(liked.body, { liked: true, likeCount: 1 });
  const comment = await other
    .post(`/api/posts/${created.body.id}/comments`)
    .send({ text: "I love this one too." })
    .expect(201);
  assert.equal(comment.body.text, "I love this one too.");
  const post = (await bootstrap(agent)).posts.find(
    (p) => p.id === created.body.id,
  );
  assert.equal(post.likeCount, 1);
  assert.equal(post.liked, false);
  assert.equal(post.comments.length, 1);
  assert.equal(post.comments[0].user.id, (await bootstrap(other)).user.id);
  const unliked = await other
    .post(`/api/posts/${created.body.id}/like`)
    .expect(200);
  assert.equal(unliked.body.likeCount, 0);
  assert.equal(
    (await agent.post("/api/follow/nina").expect(200)).body.following,
    true,
  );
  assert.ok((await bootstrap(agent)).followingIds.includes("nina"));
  assert.equal(
    (await agent.post("/api/follow/nina").expect(200)).body.following,
    false,
  );
  await agent.post(`/api/follow/${user.id}`).expect(400);
});

test("registered listeners discover and follow one another without exposing demo users or account secrets", async (t) => {
  const { app, agent } = setup(t);
  const firstDemo = await bootstrap(agent);
  const temporary = await bootstrap(request.agent(app));
  const firstRegistration = await agent
    .post("/api/auth/register")
    .send({
      name: "Casey North",
      email: "casey@example.com",
      password: "caseys strong password",
    })
    .expect(201);
  const second = request.agent(app);
  await bootstrap(second);
  const secondRegistration = await second
    .post("/api/auth/register")
    .send({
      name: "Drew West",
      email: "drew@example.com",
      password: "drews strong password",
    })
    .expect(201);
  const firstId = firstRegistration.body.user.id;
  const secondId = secondRegistration.body.user.id;
  const directory = (await bootstrap(agent)).people;
  assert.ok(directory.some((person) => person.id === secondId));
  assert.ok(!directory.some((person) => person.id === firstId));
  assert.ok(
    !directory.some(
      (person) =>
        person.id === firstDemo.user.id || person.id === temporary.user.id,
    ),
  );
  assert.deepEqual(
    directory
      .slice(0, 4)
      .map((person) => person.id)
      .sort(),
    ["jules", "leo", "maya", "nina"],
  );
  for (const person of directory) {
    assert.equal(person.isDemo, false);
    assert.equal(person.email, undefined);
    assert.equal(person.password_hash, undefined);
    assert.equal(person.password_salt, undefined);
    assert.equal(typeof person.name, "string");
    assert.equal(typeof person.handle, "string");
  }
  assert.ok(
    (await bootstrap(second)).people.some((person) => person.id === firstId),
  );
  assert.equal(
    (await agent.post(`/api/follow/${secondId}`).expect(200)).body.following,
    true,
  );
  const shared = await second
    .post("/api/posts")
    .send({ text: "Something for the weekend.", trackId: "track-6" })
    .expect(201);
  const feed = await bootstrap(agent);
  assert.ok(feed.followingIds.includes(secondId));
  const followingPosts = feed.posts.filter((post) =>
    feed.followingIds.includes(post.user.id),
  );
  assert.ok(
    followingPosts.some(
      (post) => post.id === shared.body.id && post.user.id === secondId,
    ),
  );
  await second.put("/api/me").send({ name: "Drew Newname" }).expect(200);
  assert.equal(
    (await bootstrap(agent)).people.find((person) => person.id === secondId)
      .name,
    "Drew Newname",
  );
  assert.equal(
    (await agent.post(`/api/follow/${secondId}`).expect(200)).body.following,
    false,
  );
  assert.ok(!(await bootstrap(agent)).followingIds.includes(secondId));
});

test("listener discovery is bounded to 50 entries and always preserves the curated community", async (t) => {
  const { app, agent } = setup(t);
  await bootstrap(agent);
  const insert = app.locals.db.prepare(
    "INSERT INTO users (id,name,handle,email,avatar,is_demo,created_at) VALUES (?,?,?,?,?,?,?)",
  );
  for (let i = 0; i < 60; i++)
    insert.run(
      `registered-${i}`,
      `Account ${i}`,
      `account-${i}`,
      `account${i}@example.com`,
      "#b5d69c",
      0,
      new Date().toISOString(),
    );
  for (let i = 0; i < 10; i++)
    insert.run(
      `temporary-${i}`,
      `Demo ${i}`,
      `demo-${i}`,
      null,
      "#b5d69c",
      1,
      new Date().toISOString(),
    );
  const directory = (await bootstrap(agent)).people;
  assert.equal(directory.length, 50);
  assert.deepEqual(
    directory
      .slice(0, 4)
      .map((person) => person.id)
      .sort(),
    ["jules", "leo", "maya", "nina"],
  );
  assert.equal(
    directory.filter((person) => person.id.startsWith("registered-")).length,
    46,
  );
  assert.ok(directory.every((person) => !person.isDemo));
});

test("recognition history is stored per listener and can be cleared", async (t) => {
  const { app, agent } = setup(t);
  await bootstrap(agent);
  const recognized = await agent
    .post("/api/recognitions")
    .send({ trackId: "track-2", source: "microphone" })
    .expect(201);
  assert.equal(recognized.body.title, "Song 2");
  assert.equal(recognized.body.artist, "Artist 2");
  const external = await agent
    .post("/api/recognitions")
    .send({ title: "External song", artist: "External artist", source: "audd" })
    .expect(201);
  assert.equal(external.body.trackId, null);
  assert.equal((await bootstrap(agent)).recognitionHistory.length, 2);
  assert.equal(
    (await bootstrap(request.agent(app))).recognitionHistory.length,
    0,
  );
  await agent.delete("/api/recognitions").expect(200);
  assert.equal((await bootstrap(agent)).recognitionHistory.length, 0);
});

test("validation rejects malformed, oversized, unauthenticated, and cross-site requests", async (t) => {
  const { app, agent } = setup(t);
  await request(app).post("/api/posts").send({ text: "Uninvited" }).expect(401);
  await bootstrap(agent);
  await agent.post("/api/playlists").send({ name: "" }).expect(400);
  await agent.post("/api/posts").send({}).expect(400);
  await agent
    .post("/api/posts")
    .send({ text: "x".repeat(1001) })
    .expect(400);
  await agent.post("/api/posts").send({ trackId: "not-a-song" }).expect(404);
  await agent.post("/api/likes/not-a-song").expect(404);
  await agent
    .post("/api/posts/no-post/comments")
    .send({ text: "Nope" })
    .expect(404);
  await agent
    .post("/api/recognitions")
    .send({ title: "Song", artist: "Artist", source: "made-up" })
    .expect(400);
  await agent
    .post("/api/posts")
    .set("Sec-Fetch-Site", "cross-site")
    .send({ text: "CSRF attempt" })
    .expect(403);
  await agent
    .post("/api/playlists")
    .set("Content-Type", "application/json")
    .send("{ broken")
    .expect(400);
  await agent
    .post("/api/playlists")
    .send({ name: "x".repeat(25000) })
    .expect(413);
  await agent
    .post("/api/auth/register")
    .send({ name: "Robin", email: "not-email", password: "password123" })
    .expect(400);
  await agent
    .post("/api/auth/register")
    .send({ name: "Robin", email: "robin@example.com", password: "short" })
    .expect(400);
  await agent.post("/api/auth/login").expect(400);
  await agent.get("/api/not-found").expect(404);
});

test("profile updates validate the name and persist without modifying other fields", async (t) => {
  const { agent } = setup(t);
  const original = (await bootstrap(agent)).user;
  const updated = await agent
    .put("/api/me")
    .send({ name: "Avery Morgan", isDemo: false })
    .expect(200);
  assert.equal(updated.body.user.name, "Avery Morgan");
  assert.equal(updated.body.user.id, original.id);
  assert.equal(updated.body.user.isDemo, true);
  assert.equal((await bootstrap(agent)).user.name, "Avery Morgan");
  await agent.put("/api/me").send({ name: " " }).expect(400);
});

test("SQLite data and sessions survive reopening the application", async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "sona-api-test-"));
  const dbPath = path.join(directory, "test.sqlite");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  let app = createApp({ dbPath, tracks });
  const result = await request(app).get("/api/bootstrap").expect(200);
  const cookie = result.headers["set-cookie"][0].split(";")[0];
  const userId = result.body.user.id;
  await request(app)
    .post("/api/playlists")
    .set("Cookie", cookie)
    .send({ name: "Persistent favorites" })
    .expect(201);
  app.locals.db.close();
  app = createApp({ dbPath, tracks });
  t.after(() => app.locals.db.close());
  const restored = await request(app)
    .get("/api/bootstrap")
    .set("Cookie", cookie)
    .expect(200);
  assert.equal(restored.body.user.id, userId);
  assert.ok(
    restored.body.playlists.some((p) => p.name === "Persistent favorites"),
  );
});

test("global recognition reports an honest configuration requirement without a provider key", async (t) => {
  const previous = process.env.AUDD_API_TOKEN;
  delete process.env.AUDD_API_TOKEN;
  t.after(() => {
    if (previous === undefined) delete process.env.AUDD_API_TOKEN;
    else process.env.AUDD_API_TOKEN = previous;
  });
  const { agent } = setup(t);
  assert.equal((await bootstrap(agent)).recognitionProviderEnabled, false);
  const result = await agent.post("/api/recognize").expect(503);
  assert.match(result.body.error, /not configured/);
});

test("configured recognition sends audio server-side and returns only public song metadata", async (t) => {
  const previous = process.env.AUDD_API_TOKEN;
  process.env.AUDD_API_TOKEN = "unit-test-provider-binding";
  t.after(() => {
    if (previous === undefined) delete process.env.AUDD_API_TOKEN;
    else process.env.AUDD_API_TOKEN = previous;
  });
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.audd.io/");
    assert.equal(options.method, "POST");
    assert.equal(options.body.get("api_token"), "unit-test-provider-binding");
    assert.equal(options.body.get("file").size, 4);
    return {
      ok: true,
      json: async () => ({
        status: "success",
        result: {
          title: "Found Song",
          artist: "Found Artist",
          album: "Found Album",
          song_link: "https://song.link/example",
        },
      }),
    };
  });
  const { agent } = setup(t);
  assert.equal((await bootstrap(agent)).recognitionProviderEnabled, true);
  const result = await agent
    .post("/api/recognize")
    .attach("audio", Buffer.from("test"), {
      filename: "clip.webm",
      contentType: "audio/webm",
    })
    .expect(200);
  assert.equal(result.body.match.title, "Found Song");
  assert.equal(result.body.match.artist, "Found Artist");
  assert.equal(result.body.match.source, "audd");
  assert.equal(
    JSON.stringify(result.body).includes("unit-test-provider-binding"),
    false,
  );
  assert.equal(mock.mock.callCount(), 1);
  await agent
    .post("/api/recognize")
    .attach("audio", Buffer.from("test"), {
      filename: "bad.txt",
      contentType: "text/plain",
    })
    .expect(400);
});
