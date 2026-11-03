import express from "express";
import multer from "multer";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SESSION_DAYS = 30;
const colors = ["#b5d69c", "#b5a0df", "#efb58d", "#8dc5d1", "#e7a5c4"];
const id = () => randomUUID();
const now = () => new Date().toISOString();
const tokenHash = (token) => createHash("sha256").update(token).digest("hex");
const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  handle: row.handle,
  avatar: row.avatar,
  isDemo: !!row.is_demo,
  bio: row.bio || "",
  currentTrackId: row.current_track_id || null,
});
const fail = (status, message) => Object.assign(new Error(message), { status });

function text(
  value,
  field,
  { min = 0, max = 500, optional = false, trim = true } = {},
) {
  if (value == null && optional) return "";
  if (typeof value !== "string") throw fail(400, `${field} must be text.`);
  const result = trim ? value.trim() : value;
  if (result.length < min || result.length > max)
    throw fail(
      400,
      `${field} must be ${min ? `${min}–` : "at most "}${max} characters.`,
    );
  return result;
}

export function createApp({
  dbPath = process.env.DATABASE_PATH || path.join(root, "data", "sona.sqlite"),
  tracks,
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");
  const catalogFile =
    tracks ??
    JSON.parse(readFileSync(path.join(root, "shared", "catalog.json"), "utf8"));
  const catalog = Array.isArray(catalogFile) ? catalogFile : catalogFile.tracks;
  if (!Array.isArray(catalog) || !catalog.length)
    throw new Error(
      "The music catalog is empty. Run npm run generate:media first.",
    );
  const trackById = new Map(catalog.map((track) => [track.id, track]));
  if (dbPath !== ":memory:")
    mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, handle TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE, password_hash TEXT, password_salt TEXT,
      avatar TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL DEFAULT '', current_track_id TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS likes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, track_id TEXT NOT NULL,
      PRIMARY KEY(user_id, track_id)
    );
    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', color TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL, position INTEGER NOT NULL,
      PRIMARY KEY(playlist_id, track_id)
    );
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL, track_id TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS post_likes (
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(post_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS follows (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(user_id, followed_id)
    );
    CREATE TABLE IF NOT EXISTS recognitions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track_id TEXT, title TEXT NOT NULL, artist TEXT NOT NULL,
      source TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS posts_created ON posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  `);

  const getUser = (userId) =>
    db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
  const assertTrack = (trackId) => {
    if (!trackById.has(trackId)) throw fail(404, "Track not found.");
    return trackById.get(trackId);
  };
  const playlistObject = (row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    trackIds: db
      .prepare(
        "SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position",
      )
      .all(row.id)
      .map((t) => t.track_id),
  });
  const ownedPlaylist = (playlistId, userId) => {
    const row = db
      .prepare("SELECT * FROM playlists WHERE id = ? AND user_id = ?")
      .get(playlistId, userId);
    if (!row) throw fail(404, "Playlist not found.");
    return row;
  };
  const getPost = (postId) => {
    const row = db.prepare("SELECT * FROM posts WHERE id = ?").get(postId);
    if (!row) throw fail(404, "Post not found.");
    return row;
  };
  const commentObject = (row) => ({
    id: row.id,
    user: publicUser(getUser(row.user_id)),
    text: row.text,
    createdAt: row.created_at,
  });
  const postObject = (row, userId) => ({
    id: row.id,
    user: publicUser(getUser(row.user_id)),
    text: row.text,
    trackId: row.track_id,
    createdAt: row.created_at,
    liked: !!db
      .prepare("SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?")
      .get(row.id, userId),
    likeCount: db
      .prepare("SELECT COUNT(*) AS count FROM post_likes WHERE post_id = ?")
      .get(row.id).count,
    comments: db
      .prepare("SELECT * FROM comments WHERE post_id = ? ORDER BY created_at")
      .all(row.id)
      .map(commentObject),
  });
  const recognitionObject = (row) => ({
    id: row.id,
    trackId: row.track_id,
    title: row.title,
    artist: row.artist,
    source: row.source,
    createdAt: row.created_at,
  });
  const addPlaylist = (
    userId,
    name,
    description = "",
    trackIds = [],
    color = colors[1],
  ) => {
    const playlistId = id();
    db.prepare(
      "INSERT INTO playlists (id,user_id,name,description,color,created_at) VALUES (?,?,?,?,?,?)",
    ).run(playlistId, userId, name, description, color, now());
    const insert = db.prepare(
      "INSERT OR IGNORE INTO playlist_tracks (playlist_id,track_id,position) VALUES (?,?,?)",
    );
    trackIds.forEach((trackId, position) => {
      if (trackById.has(trackId)) insert.run(playlistId, trackId, position);
    });
    return playlistObject(ownedPlaylist(playlistId, userId));
  };

  const fixtures = [
    {
      id: "maya",
      name: "Maya Chen",
      handle: "mayainmotion",
      avatar: "#c6acdf",
      bio: "Collecting little moments & very good songs.",
      track: 2,
    },
    {
      id: "leo",
      name: "Leo Williams",
      handle: "leowaves",
      avatar: "#e4b087",
      bio: "A little jazz. A lot of late nights.",
      track: 0,
    },
    {
      id: "jules",
      name: "Jules Rivera",
      handle: "jules.fm",
      avatar: "#9ebfa9",
      bio: "The friend who always has the aux.",
      track: 4,
    },
    {
      id: "nina",
      name: "Nina Park",
      handle: "ninapark",
      avatar: "#a1bdcf",
      bio: "Somewhere between indie & electronic.",
      track: 5,
    },
  ];
  fixtures.forEach((person) => {
    db.prepare(
      "INSERT OR IGNORE INTO users (id,name,handle,avatar,bio,current_track_id,created_at) VALUES (?,?,?,?,?,?,?)",
    ).run(
      person.id,
      person.name,
      person.handle,
      person.avatar,
      person.bio,
      catalog[person.track % catalog.length].id,
      now(),
    );
  });
  const seedPosts = [
    {
      user: "maya",
      text: "Some songs feel like the last light of summer. This is one of them. 🌅",
      track: 1,
      hours: 1,
    },
    {
      user: "leo",
      text: "Headphones on. World off. Found my soundtrack for the evening.",
      track: 0,
      hours: 3,
    },
    {
      user: "jules",
      text: "A little reminder to take the long way home. Your next favorite song might find you there.",
      track: 3,
      hours: 5,
    },
    {
      user: "nina",
      text: "That moment when the beat drops and everything else disappears. On repeat all morning ✨",
      track: 4,
      hours: 8,
    },
  ];
  seedPosts.forEach((post, i) => {
    const postId = `seed-post-${i}`;
    db.prepare(
      "INSERT OR IGNORE INTO posts (id,user_id,text,track_id,created_at) VALUES (?,?,?,?,?)",
    ).run(
      postId,
      post.user,
      post.text,
      catalog[post.track % catalog.length].id,
      new Date(Date.now() - post.hours * 3600000).toISOString(),
    );
    fixtures
      .filter((person) => person.id !== post.user)
      .forEach((person) =>
        db
          .prepare(
            "INSERT OR IGNORE INTO post_likes (post_id,user_id) VALUES (?,?)",
          )
          .run(postId, person.id),
      );
  });
  db.prepare(
    "INSERT OR IGNORE INTO comments (id,post_id,user_id,text,created_at) VALUES (?,?,?,?,?)",
  ).run(
    "seed-comment-1",
    "seed-post-0",
    "jules",
    "Adding this to my sunset playlist immediately.",
    now(),
  );

  const sessionCookie = (req, res, token, clear = false) =>
    res.cookie("sona_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure,
      path: "/",
      maxAge: clear ? 0 : SESSION_DAYS * 24 * 60 * 60 * 1000,
    });
  const getCookieToken = (req) => {
    const value = (req.headers.cookie || "")
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("sona_session="));
    return value?.slice("sona_session=".length) || "";
  };
  const startSession = (req, res, user) => {
    const existing = getCookieToken(req);
    if (existing)
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
        tokenHash(existing),
      );
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
    const token = randomBytes(32).toString("base64url");
    db.prepare(
      "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)",
    ).run(
      tokenHash(token),
      user.id,
      new Date(Date.now() + SESSION_DAYS * 86400000).toISOString(),
    );
    sessionCookie(req, res, token);
    req.user = user;
    return user;
  };
  const createDemo = (req, res) => {
    const userId = id();
    db.prepare(
      "INSERT INTO users (id,name,handle,avatar,is_demo,bio,created_at) VALUES (?,?,?,?,?,?,?)",
    ).run(
      userId,
      "Alex Morgan",
      `alex-${userId.slice(0, 8)}`,
      colors[0],
      1,
      "Finding my next favorite.",
      now(),
    );
    const likedInsert = db.prepare(
      "INSERT INTO likes (user_id,track_id) VALUES (?,?)",
    );
    [0, 2, 5].forEach((index) =>
      likedInsert.run(userId, catalog[index % catalog.length].id),
    );
    addPlaylist(
      userId,
      "Late night feelings",
      "For the moments after midnight.",
      catalog.slice(0, 5).map((track) => track.id),
      "#8a78ba",
    );
    addPlaylist(
      userId,
      "On repeat",
      "The ones you keep coming back to.",
      catalog.slice(3, 8).map((track) => track.id),
      "#ca986d",
    );
    addPlaylist(
      userId,
      "Sunday slowdowns",
      "A slower kind of soundtrack.",
      catalog.slice(6, 10).map((track) => track.id),
      "#89ac92",
    );
    ["maya", "leo"].forEach((followedId) =>
      db
        .prepare("INSERT INTO follows (user_id,followed_id) VALUES (?,?)")
        .run(userId, followedId),
    );
    return startSession(req, res, getUser(userId));
  };

  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.get("Sec-Fetch-Site") === "cross-site"
    )
      return next(fail(403, "Cross-site requests are not allowed."));
    next();
  });
  app.use(express.json({ limit: "24kb" }));
  app.use((req, res, next) => {
    if (
      req.body != null &&
      (typeof req.body !== "object" || Array.isArray(req.body))
    )
      return next(fail(400, "Request body must be a JSON object."));
    req.body ??= {};
    next();
  });
  app.use((req, res, next) => {
    const token = getCookieToken(req);
    if (token) {
      const session = db
        .prepare(
          "SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?",
        )
        .get(tokenHash(token), now());
      if (session) req.user = getUser(session.user_id);
    }
    next();
  });
  const requireUser = (req, res, next) =>
    req.user ? next() : next(fail(401, "Please sign in to continue."));
  const rateWindows = new Map();
  const authRateLimit = (req, res, next) => {
    const key = req.ip;
    const stamp = Date.now();
    let state = rateWindows.get(key);
    if (!state || state.until < stamp) {
      state = { count: 0, until: stamp + 60000 };
      rateWindows.set(key, state);
    }
    if (++state.count > 30)
      return next(
        fail(429, "Too many sign-in attempts. Try again in a minute."),
      );
    if (rateWindows.size > 10000)
      for (const [ip, window] of rateWindows)
        if (window.until < stamp) rateWindows.delete(ip);
    next();
  };

  app.get("/api/health", (req, res) =>
    res.json({ status: "ok", catalogSize: catalog.length }),
  );
  app.get("/api/bootstrap", (req, res) => {
    if (!req.user) createDemo(req, res);
    const userId = req.user.id;
    res.json({
      user: publicUser(req.user),
      tracks: catalog,
      playlists: db
        .prepare(
          "SELECT * FROM playlists WHERE user_id = ? ORDER BY created_at",
        )
        .all(userId)
        .map(playlistObject),
      likedTrackIds: db
        .prepare("SELECT track_id FROM likes WHERE user_id = ?")
        .all(userId)
        .map((row) => row.track_id),
      posts: db
        .prepare("SELECT * FROM posts ORDER BY created_at DESC LIMIT 100")
        .all()
        .map((row) => postObject(row, userId)),
      // Keep the curated community visible while making permanent accounts
      // discoverable. Temporary demo sessions are deliberately not a directory.
      people: db
        .prepare(
          `
        SELECT * FROM users
        WHERE id != ? AND is_demo = 0 AND (id IN (?,?,?,?) OR email IS NOT NULL)
        ORDER BY CASE WHEN id IN (?,?,?,?) THEN 0 ELSE 1 END, name COLLATE NOCASE, id
        LIMIT 50
      `,
        )
        .all(
          userId,
          ...fixtures.map((person) => person.id),
          ...fixtures.map((person) => person.id),
        )
        .map(publicUser),
      followingIds: db
        .prepare("SELECT followed_id FROM follows WHERE user_id = ?")
        .all(userId)
        .map((row) => row.followed_id),
      recognitionHistory: db
        .prepare(
          "SELECT * FROM recognitions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
        )
        .all(userId)
        .map(recognitionObject),
      recognitionProviderEnabled: !!process.env.AUDD_API_TOKEN,
    });
  });
  app.post("/api/auth/demo", authRateLimit, (req, res) =>
    res.json({ user: publicUser(createDemo(req, res)) }),
  );
  app.post("/api/auth/register", authRateLimit, (req, res) => {
    const name = text(req.body.name, "Name", { min: 2, max: 60 });
    const email = text(req.body.email, "Email", {
      min: 3,
      max: 254,
    }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw fail(400, "Please enter a valid email address.");
    const password = text(req.body.password, "Password", {
      min: 8,
      max: 128,
      trim: false,
    });
    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email))
      throw fail(409, "An account with this email already exists.");
    const userId = id();
    const salt = randomBytes(16).toString("hex");
    const passwordHash = scryptSync(password, salt, 64).toString("hex");
    const handle = `${
      name
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 20) || "listener"
    }-${userId.slice(0, 6)}`;
    db.prepare(
      "INSERT INTO users (id,name,handle,email,password_hash,password_salt,avatar,created_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run(userId, name, handle, email, passwordHash, salt, colors[0], now());
    // Keep the listener's demo collections when they make their account permanent.
    if (req.user?.is_demo) {
      db.prepare("UPDATE playlists SET user_id = ? WHERE user_id = ?").run(
        userId,
        req.user.id,
      );
      db.prepare(
        "INSERT OR IGNORE INTO likes (user_id,track_id) SELECT ?,track_id FROM likes WHERE user_id = ?",
      ).run(userId, req.user.id);
      db.prepare("UPDATE recognitions SET user_id = ? WHERE user_id = ?").run(
        userId,
        req.user.id,
      );
      db.prepare(
        "INSERT OR IGNORE INTO follows (user_id,followed_id) SELECT ?,followed_id FROM follows WHERE user_id = ?",
      ).run(userId, req.user.id);
      db.prepare("UPDATE posts SET user_id = ? WHERE user_id = ?").run(
        userId,
        req.user.id,
      );
      db.prepare("UPDATE comments SET user_id = ? WHERE user_id = ?").run(
        userId,
        req.user.id,
      );
      db.prepare(
        "INSERT OR IGNORE INTO post_likes (post_id,user_id) SELECT post_id,? FROM post_likes WHERE user_id = ?",
      ).run(userId, req.user.id);
      db.prepare("DELETE FROM users WHERE id = ?").run(req.user.id);
    }
    res
      .status(201)
      .json({ user: publicUser(startSession(req, res, getUser(userId))) });
  });
  app.post("/api/auth/login", authRateLimit, (req, res) => {
    const email = text(req.body.email, "Email", {
      min: 3,
      max: 254,
    }).toLowerCase();
    const password = text(req.body.password, "Password", {
      min: 1,
      max: 128,
      trim: false,
    });
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    // Always perform the password derivation, including unknown email addresses.
    const actual = scryptSync(
      password,
      user?.password_salt || "00000000000000000000000000000000",
      64,
    );
    const expected = user?.password_hash
      ? Buffer.from(user.password_hash, "hex")
      : Buffer.alloc(64);
    if (!user || !timingSafeEqual(actual, expected))
      throw fail(401, "Email or password is incorrect.");
    res.json({ user: publicUser(startSession(req, res, user)) });
  });
  app.post("/api/auth/logout", (req, res) => {
    const token = getCookieToken(req);
    if (token)
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
        tokenHash(token),
      );
    sessionCookie(req, res, "", true);
    res.json({ ok: true });
  });
  app.put("/api/me", requireUser, (req, res) => {
    const name = text(req.body.name, "Name", { min: 2, max: 60 });
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, req.user.id);
    res.json({ user: publicUser(getUser(req.user.id)) });
  });
  app.post("/api/likes/:trackId", requireUser, (req, res) => {
    assertTrack(req.params.trackId);
    const existing = db
      .prepare("SELECT 1 FROM likes WHERE user_id = ? AND track_id = ?")
      .get(req.user.id, req.params.trackId);
    if (existing)
      db.prepare("DELETE FROM likes WHERE user_id = ? AND track_id = ?").run(
        req.user.id,
        req.params.trackId,
      );
    else
      db.prepare("INSERT INTO likes (user_id,track_id) VALUES (?,?)").run(
        req.user.id,
        req.params.trackId,
      );
    res.json({ liked: !existing });
  });
  app.post("/api/playlists", requireUser, (req, res) => {
    const name = text(req.body.name, "Playlist name", { min: 1, max: 80 });
    const description = text(req.body.description, "Description", {
      max: 300,
      optional: true,
    });
    res
      .status(201)
      .json(
        addPlaylist(
          req.user.id,
          name,
          description,
          [],
          colors[Math.floor(Math.random() * colors.length)],
        ),
      );
  });
  app.patch("/api/playlists/:playlistId", requireUser, (req, res) => {
    const current = ownedPlaylist(req.params.playlistId, req.user.id);
    const name =
      req.body.name === undefined
        ? current.name
        : text(req.body.name, "Playlist name", { min: 1, max: 80 });
    const description =
      req.body.description === undefined
        ? current.description
        : text(req.body.description, "Description", { max: 300 });
    db.prepare(
      "UPDATE playlists SET name = ?, description = ? WHERE id = ?",
    ).run(name, description, current.id);
    res.json(playlistObject(ownedPlaylist(current.id, req.user.id)));
  });
  app.delete("/api/playlists/:playlistId", requireUser, (req, res) => {
    ownedPlaylist(req.params.playlistId, req.user.id);
    db.prepare("DELETE FROM playlists WHERE id = ?").run(req.params.playlistId);
    res.json({ ok: true });
  });
  app.post("/api/playlists/:playlistId/tracks", requireUser, (req, res) => {
    const playlist = ownedPlaylist(req.params.playlistId, req.user.id);
    assertTrack(req.body.trackId);
    const position = db
      .prepare(
        "SELECT COALESCE(MAX(position), -1) + 1 AS position FROM playlist_tracks WHERE playlist_id = ?",
      )
      .get(playlist.id).position;
    db.prepare(
      "INSERT OR IGNORE INTO playlist_tracks (playlist_id,track_id,position) VALUES (?,?,?)",
    ).run(playlist.id, req.body.trackId, position);
    res.json(playlistObject(playlist));
  });
  app.delete(
    "/api/playlists/:playlistId/tracks/:trackId",
    requireUser,
    (req, res) => {
      const playlist = ownedPlaylist(req.params.playlistId, req.user.id);
      db.prepare(
        "DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?",
      ).run(playlist.id, req.params.trackId);
      res.json(playlistObject(playlist));
    },
  );
  app.post("/api/posts", requireUser, (req, res) => {
    const message = text(req.body.text, "Post", { max: 1000, optional: true });
    const trackId = req.body.trackId || null;
    if (trackId) assertTrack(trackId);
    if (!message && !trackId)
      throw fail(400, "Add a thought or choose a song to share.");
    const postId = id();
    db.prepare(
      "INSERT INTO posts (id,user_id,text,track_id,created_at) VALUES (?,?,?,?,?)",
    ).run(postId, req.user.id, message, trackId, now());
    res.status(201).json(postObject(getPost(postId), req.user.id));
  });
  app.post("/api/posts/:postId/like", requireUser, (req, res) => {
    getPost(req.params.postId);
    const existing = db
      .prepare("SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?")
      .get(req.params.postId, req.user.id);
    if (existing)
      db.prepare(
        "DELETE FROM post_likes WHERE post_id = ? AND user_id = ?",
      ).run(req.params.postId, req.user.id);
    else
      db.prepare("INSERT INTO post_likes (post_id,user_id) VALUES (?,?)").run(
        req.params.postId,
        req.user.id,
      );
    res.json({
      liked: !existing,
      likeCount: db
        .prepare("SELECT COUNT(*) AS count FROM post_likes WHERE post_id = ?")
        .get(req.params.postId).count,
    });
  });
  app.post("/api/posts/:postId/comments", requireUser, (req, res) => {
    getPost(req.params.postId);
    const message = text(req.body.text, "Comment", { min: 1, max: 500 });
    const commentId = id();
    db.prepare(
      "INSERT INTO comments (id,post_id,user_id,text,created_at) VALUES (?,?,?,?,?)",
    ).run(commentId, req.params.postId, req.user.id, message, now());
    res
      .status(201)
      .json(
        commentObject(
          db.prepare("SELECT * FROM comments WHERE id = ?").get(commentId),
        ),
      );
  });
  app.post("/api/follow/:userId", requireUser, (req, res) => {
    if (req.params.userId === req.user.id)
      throw fail(400, "You cannot follow yourself.");
    if (!getUser(req.params.userId)) throw fail(404, "Listener not found.");
    const existing = db
      .prepare("SELECT 1 FROM follows WHERE user_id = ? AND followed_id = ?")
      .get(req.user.id, req.params.userId);
    if (existing)
      db.prepare(
        "DELETE FROM follows WHERE user_id = ? AND followed_id = ?",
      ).run(req.user.id, req.params.userId);
    else
      db.prepare("INSERT INTO follows (user_id,followed_id) VALUES (?,?)").run(
        req.user.id,
        req.params.userId,
      );
    res.json({ following: !existing });
  });
  app.post("/api/recognitions", requireUser, (req, res) => {
    const track = req.body.trackId ? assertTrack(req.body.trackId) : null;
    const title =
      track?.title || text(req.body.title, "Song title", { min: 1, max: 200 });
    const artist =
      track?.artist || text(req.body.artist, "Artist", { min: 1, max: 200 });
    const source = text(req.body.source || "catalog", "Source", {
      min: 1,
      max: 30,
    });
    if (!["catalog", "microphone", "upload", "demo", "audd"].includes(source))
      throw fail(400, "Unknown recognition source.");
    const recognitionId = id();
    db.prepare(
      "INSERT INTO recognitions (id,user_id,track_id,title,artist,source,created_at) VALUES (?,?,?,?,?,?,?)",
    ).run(
      recognitionId,
      req.user.id,
      track?.id || null,
      title,
      artist,
      source,
      now(),
    );
    res
      .status(201)
      .json(
        recognitionObject(
          db
            .prepare("SELECT * FROM recognitions WHERE id = ?")
            .get(recognitionId),
        ),
      );
  });
  app.delete("/api/recognitions", requireUser, (req, res) => {
    db.prepare("DELETE FROM recognitions WHERE user_id = ?").run(req.user.id);
    res.json({ ok: true });
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024, files: 1, fields: 0 },
  });
  app.post(
    "/api/recognize",
    requireUser,
    (req, res, next) => {
      if (!process.env.AUDD_API_TOKEN)
        return next(
          fail(
            503,
            "Global song recognition is not configured. You can still identify songs from the Sona demo catalog.",
          ),
        );
      next();
    },
    upload.single("audio"),
    async (req, res) => {
      if (!req.file) throw fail(400, "Please provide an audio recording.");
      if (
        !/^(audio\/|video\/webm|application\/octet-stream)/.test(
          req.file.mimetype,
        )
      )
        throw fail(400, "Please upload an audio file.");
      const form = new FormData();
      form.append("api_token", process.env.AUDD_API_TOKEN);
      form.append(
        "file",
        new Blob([req.file.buffer], { type: req.file.mimetype }),
        "recording.webm",
      );
      const upstream = await fetch("https://api.audd.io/", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok)
        throw fail(
          502,
          "The recognition service is unavailable. Please try again.",
        );
      const result = await upstream.json();
      if (result.status !== "success")
        throw fail(
          502,
          "The recognition service could not process this recording.",
        );
      if (!result.result) return res.json({ match: null });
      const song = result.result;
      res.json({
        match: {
          title: song.title,
          artist: song.artist,
          album: song.album || "",
          releaseDate: song.release_date || "",
          songLink: song.song_link || "",
          source: "audd",
        },
      });
    },
  );

  app.use("/api", (req, res, next) =>
    next(fail(404, "API endpoint not found.")),
  );
  app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError)
      return res.status(400).json({
        error:
          error.code === "LIMIT_FILE_SIZE"
            ? "Audio must be smaller than 12 MB."
            : "Invalid audio upload.",
      });
    if (error.type === "entity.too.large")
      return res.status(413).json({ error: "Request is too large." });
    if (error instanceof SyntaxError && "body" in error)
      return res.status(400).json({ error: "Invalid JSON request." });
    const status = error.status || 500;
    if (status >= 500 && !error.status)
      console.error("API error:", error.message);
    res.status(status).json({
      error:
        status >= 500 && !error.status
          ? "Something went wrong. Please try again."
          : error.message,
    });
  });
  app.locals.db = db;
  return app;
}
