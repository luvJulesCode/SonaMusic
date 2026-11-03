import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioLines,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  Fingerprint,
  Heart,
  Headphones,
  Library,
  ListMusic,
  LoaderCircle,
  Menu,
  Mic,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
  LogOut,
} from "lucide-react";
import { api, formatTime, initials } from "./lib/api";
import { PlayerProvider, usePlayer } from "./lib/player";
import { captureMicrophone, recognizeFile } from "./lib/recognition";
import Community from "./components/Community";

const moods = ["All music", "Chill", "Focus", "Energy", "Indie"];
const moodGenres = {
  Chill: ["Lo-fi", "R&B", "Jazz", "Ambient"],
  Focus: ["Ambient", "Lo-fi", "Electronic"],
  Energy: ["Electronic", "Indie"],
  Indie: ["Indie"],
};
function IconButton({ label, children, className = "", ...props }) {
  return (
    <button
      className={`icon-button ${className}`}
      type="button"
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </button>
  );
}
function Avatar({ user, size = "", ...props }) {
  return (
    <span
      className={`avatar ${size}`}
      style={{ "--avatar-color": user?.avatar || "#a7bfa0" }}
      {...props}
    >
      {initials(user?.name || "Sona")}
    </span>
  );
}
function Equalizer() {
  return (
    <span className="equalizer" aria-label="Playing">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const toastTimer = useRef();
  const notify = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4200);
  }, []);
  const refresh = useCallback(async () => {
    const next = await api("/api/bootstrap");
    setData(next);
    setError("");
    return next;
  }, []);
  useEffect(() => {
    refresh().catch((err) => setError(err.message));
    return () => clearTimeout(toastTimer.current);
  }, [refresh]);
  if (!data)
    return (
      <div className="loading-screen">
        <div className="loading-logo">
          <AudioLines size={34} />
          <span>
            sona<span className="brand-dot">.</span>
          </span>
        </div>
        {error ? (
          <>
            <p>{error}</p>
            <button
              className="button button-primary"
              onClick={() => refresh().catch((err) => setError(err.message))}
            >
              Try again
            </button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" size={22} />
            <p>Finding your frequency…</p>
          </>
        )}
      </div>
    );
  return (
    <PlayerProvider tracks={data.tracks} notify={notify}>
      <Sona data={data} refresh={refresh} notify={notify} />
      {toast && (
        <div role="status" className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
    </PlayerProvider>
  );
}

function Sona({ data, refresh, notify }) {
  const player = usePlayer();
  const [page, setPage] = useState(() => location.hash.slice(1) || "discover");
  const [search, setSearch] = useState("");
  const [mood, setMood] = useState("All music");
  const [modal, setModal] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const searchRef = useRef();
  const contentRef = useRef();
  function go(next) {
    location.hash = next;
    setPage(next);
    setSidebarOpen(false);
    setAccountOpen(false);
  }
  useEffect(() => {
    const onHash = () => {
      setPage(location.hash.slice(1) || "discover");
      contentRef.current?.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const keyboard = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (
        event.code === "Space" &&
        !["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(
          document.activeElement?.tagName,
        ) &&
        !modal
      ) {
        event.preventDefault();
        player.toggle();
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [player.toggle, modal]);
  const liked = (track) => data.likedTrackIds.includes(track.id);
  async function toggleLike(track) {
    try {
      const result = await api(`/api/likes/${track.id}`, { method: "POST" });
      await refresh();
      notify(
        result.liked
          ? "Added to your liked songs"
          : "Removed from your liked songs",
      );
    } catch (err) {
      notify(err.message);
    }
  }
  async function logout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
      await refresh();
      setAccountOpen(false);
      notify("Signed out. You’re now exploring a fresh demo.");
    } catch (err) {
      notify(err.message);
    }
  }
  const filtered =
    mood === "All music"
      ? data.tracks
      : data.tracks.filter((track) => moodGenres[mood]?.includes(track.genre));
  const selectedPlaylist = page.startsWith("playlist/")
    ? data.playlists.find((list) => list.id === page.split("/")[1])
    : null;
  const trackActions = {
    liked,
    toggleLike,
    openTrackMenu: (track) => setModal({ type: "track", track }),
    onPlay: player.play,
  };
  return (
    <div className={`app-shell ${sidebarOpen ? "sidebar-is-open" : ""}`}>
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className="sidebar">
        <button
          className="brand"
          onClick={() => go("discover")}
          aria-label="Sona home"
        >
          <AudioLines size={30} strokeWidth={2.4} />
          <span>
            sona<span className="brand-dot">.</span>
          </span>
        </button>
        <div className="sidebar-caption">YOUR SPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {[
            ["discover", Compass, "Discover"],
            ["search", Search, "Search"],
            ["library", Library, "Your library"],
            ["community", Users, "Community"],
          ].map(([id, Icon, name]) => (
            <button
              key={id}
              onClick={() => go(id)}
              className={page === id ? "active" : ""}
            >
              <Icon size={20} />
              <span>{name}</span>
              {id === "community" && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <button
          className="sidebar-identify"
          onClick={() => setModal({ type: "recognize" })}
        >
          <span className="identify-symbol">
            <Fingerprint size={25} />
          </span>
          <span>
            <strong>What’s that song?</strong>
            <small>Let’s find out together.</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
        <div className="library-heading">
          <span>YOUR COLLECTION</span>
          <IconButton
            label="Create playlist"
            onClick={() => setModal({ type: "createPlaylist" })}
          >
            <Plus size={17} />
          </IconButton>
        </div>
        <button
          className={`sidebar-liked ${page === "liked" ? "selected" : ""}`}
          onClick={() => go("liked")}
        >
          <span className="liked-tile">
            <Heart size={17} fill="currentColor" />
          </span>
          <span>
            Liked songs<small>{data.likedTrackIds.length} songs</small>
          </span>
        </button>
        <div className="playlist-nav">
          {data.playlists.map((list, index) => (
            <button
              key={list.id}
              className={page === `playlist/${list.id}` ? "selected" : ""}
              onClick={() => go(`playlist/${list.id}`)}
            >
              <span
                className="playlist-mini"
                style={{
                  background:
                    list.color || ["#9fa593", "#b9a0b2", "#b5a184"][index % 3],
                }}
              >
                <ListMusic size={16} />
              </span>
              <span>
                {list.name}
                <small>Playlist · {list.trackIds.length} songs</small>
              </span>
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="local-badge">
            <span />A world of sound. Your own space.
          </div>
          <button
            className="sidebar-user"
            onClick={() => setModal({ type: "account" })}
          >
            <Avatar user={data.user} />
            <span>
              <strong>{data.user.name}</strong>
              <small>
                {data.user.isDemo
                  ? "Exploring in demo mode"
                  : "Your Sona account"}
              </small>
            </span>
            <MoreHorizontal size={18} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="history-nav">
            <IconButton
              label="Open navigation"
              className="mobile-menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </IconButton>
            <IconButton label="Go back" onClick={() => history.back()}>
              <ChevronLeft size={19} />
            </IconButton>
            <IconButton label="Go forward" onClick={() => history.forward()}>
              <ChevronRight size={19} />
            </IconButton>
          </div>
          <div className="searchbox">
            <Search size={18} />
            <input
              ref={searchRef}
              aria-label="Search songs, artists, or albums"
              placeholder="Songs, artists, a new obsession…"
              value={search}
              onFocus={() => {
                if (search) go("search");
              }}
              onChange={(event) => {
                setSearch(event.target.value);
                go("search");
              }}
            />
            {search ? (
              <IconButton label="Clear search" onClick={() => setSearch("")}>
                <X size={15} />
              </IconButton>
            ) : (
              <kbd>⌘ K</kbd>
            )}
          </div>
          <div className="topbar-actions">
            <IconButton
              label="Show play queue"
              className="queue-top"
              onClick={() => setQueueOpen(!queueOpen)}
            >
              <ListMusic size={19} />
            </IconButton>
            <button
              className="identify-top"
              aria-label="Identify a song"
              onClick={() => setModal({ type: "recognize" })}
            >
              <Fingerprint size={19} />
              <span>Identify a song</span>
            </button>
            <span className="topbar-divider" />
            <div className="account-anchor">
              <button
                className="avatar-button"
                aria-label="Account menu"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen(!accountOpen)}
              >
                <Avatar user={data.user} size="small" />
              </button>
              {accountOpen && (
                <div className="account-dropdown">
                  <strong>{data.user.name}</strong>
                  <small>
                    {data.user.isDemo
                      ? "Demo account"
                      : "Music is better with you."}
                  </small>
                  <button
                    onClick={() => {
                      setModal({ type: "account" });
                      setAccountOpen(false);
                    }}
                  >
                    Account settings
                    <ArrowUpRight size={15} />
                  </button>
                  {!data.user.isDemo && (
                    <button onClick={logout}>
                      Sign out
                      <LogOut size={15} />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="content-layout">
          <main className="main-content" ref={contentRef} id="main-content">
            {page === "discover" && (
              <>
                <div className="page-intro">
                  <div>
                    <div className="eyebrow">A LITTLE MORE YOU, EVERY DAY</div>
                    <h1>
                      Find your frequency<span>.</span>
                    </h1>
                    <p>New favorites. Familiar feelings. All right here.</p>
                  </div>
                  <span className="daily-label">
                    <span />
                    Your daily soundtrack
                  </span>
                </div>
                <div className="mood-filters" aria-label="Filter music by mood">
                  {moods.map((item) => (
                    <button
                      key={item}
                      className={mood === item ? "active" : ""}
                      onClick={() => setMood(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <div className="feature-grid">
                  <section className="hero-card">
                    <img
                      src="/art/hero.svg"
                      alt="An orange sun over a dreamy violet landscape"
                    />
                    <div className="hero-shade" />
                    <div className="hero-copy">
                      <div className="hero-tag">
                        <AudioLines size={14} />
                        THE DAILY MIX
                      </div>
                      <h2>
                        Get lost in
                        <br />
                        the right sound.
                      </h2>
                      <p>
                        A little indie. A little electronic.
                        <br />A whole lot of your kind of music.
                      </p>
                      <button
                        className="button button-primary"
                        onClick={() => player.play(filtered[0], filtered)}
                      >
                        <Play size={16} fill="currentColor" />
                        Play the mix
                      </button>
                      <div className="hero-meta">
                        Handpicked sounds, open possibilities.
                      </div>
                    </div>
                    <div className="hero-art-label">
                      PRESS PLAY.
                      <br />
                      GO SOMEWHERE.
                    </div>
                  </section>
                  <button
                    className="recognition-card"
                    onClick={() => setModal({ type: "recognize" })}
                  >
                    <div className="recognition-topline">
                      <span>MEET YOUR MUSIC RADAR</span>
                      <ArrowUpRight size={19} />
                    </div>
                    <div className="recognition-orbit">
                      <Fingerprint size={61} strokeWidth={1.15} />
                    </div>
                    <h2>
                      Heard it.
                      <br /> Found it.
                    </h2>
                    <p>
                      That song stuck in your head?
                      <br /> Give it a name.
                    </p>
                    <span className="recognition-link">
                      Identify a song <ArrowRight size={17} />
                    </span>
                  </button>
                </div>
                <SectionHeading
                  title={
                    mood === "All music"
                      ? "Made for your kind of day"
                      : `${mood} sounds, good feelings`
                  }
                  subtitle="A few sounds we think you’ll settle into."
                  action="Explore all"
                  onAction={() => go("search")}
                />
                <div className="album-grid">
                  {filtered.slice(0, 6).map((track, index) => (
                    <AlbumCard
                      key={track.id}
                      track={track}
                      index={index}
                      onPlay={() => player.play(track, filtered)}
                      liked={liked(track)}
                      onLike={() => toggleLike(track)}
                      onMore={() => setModal({ type: "track", track })}
                    />
                  ))}
                </div>
                <SectionHeading
                  title="A good place to come back to"
                  subtitle="Put a familiar feeling on repeat."
                />
                <div className="rotation-grid">
                  {data.tracks.slice(6, 9).map((track) => (
                    <button
                      className="rotation-card"
                      key={track.id}
                      onClick={() => player.play(track, data.tracks)}
                    >
                      <img src={track.cover} alt="" />
                      <span>
                        <strong>{track.title}</strong>
                        <small>{track.artist}</small>
                      </span>
                      {player.currentTrack?.id === track.id &&
                      player.isPlaying ? (
                        <Equalizer />
                      ) : (
                        <span className="rotation-play">
                          <Play size={16} fill="currentColor" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="community-banner">
                  <span className="community-banner-icon">
                    <Users size={27} />
                  </span>
                  <div>
                    <h3>Good music travels between friends.</h3>
                    <p>Share a song. Find your people. Make a little noise.</p>
                  </div>
                  <button
                    className="button button-outline"
                    onClick={() => go("community")}
                  >
                    Find your people
                    <ArrowUpRight size={16} />
                  </button>
                </div>
                <div className="catalog-note">
                  <AudioLines size={13} />
                  An original demo catalog, made for exploring. Every track is
                  playable.
                </div>
              </>
            )}
            {page === "search" && (
              <SearchPage
                data={data}
                search={search}
                setSearch={setSearch}
                {...trackActions}
              />
            )}
            {page === "library" && (
              <>
                <div className="page-intro">
                  <div>
                    <div className="eyebrow">THE SOUNDS YOU KEEP CLOSE</div>
                    <h1>
                      Your library<span>.</span>
                    </h1>
                    <p>
                      A little collection of everything that feels like you.
                    </p>
                  </div>
                  <button
                    className="button button-primary"
                    onClick={() => setModal({ type: "createPlaylist" })}
                  >
                    <Plus size={17} />
                    New playlist
                  </button>
                </div>
                <div className="collection-grid">
                  <button
                    className="collection-card liked-collection"
                    onClick={() => go("liked")}
                  >
                    <span className="collection-art">
                      <Heart size={55} fill="currentColor" />
                    </span>
                    <h3>Liked songs</h3>
                    <p>{data.likedTrackIds.length} songs · Made by you</p>
                  </button>
                  {data.playlists.map((list) => (
                    <button
                      className="collection-card"
                      key={list.id}
                      onClick={() => go(`playlist/${list.id}`)}
                    >
                      <PlaylistArt list={list} tracks={data.tracks} />
                      <h3>{list.name}</h3>
                      <p>{list.trackIds.length} songs · Playlist</p>
                    </button>
                  ))}
                  <button
                    className="collection-card new-collection"
                    onClick={() => setModal({ type: "createPlaylist" })}
                  >
                    <span className="collection-art">
                      <Plus size={39} />
                    </span>
                    <h3>A new kind of mood</h3>
                    <p>Make your next playlist</p>
                  </button>
                </div>
              </>
            )}
            {page === "liked" && (
              <PlaylistPage
                isLiked
                tracks={data.tracks.filter((track) => liked(track))}
                data={data}
                {...trackActions}
                onEdit={() => {}}
                onDelete={() => {}}
              />
            )}
            {page.startsWith("playlist/") &&
              (selectedPlaylist ? (
                <PlaylistPage
                  playlist={selectedPlaylist}
                  tracks={selectedPlaylist.trackIds
                    .map((id) => data.tracks.find((track) => track.id === id))
                    .filter(Boolean)}
                  data={data}
                  {...trackActions}
                  onEdit={() =>
                    setModal({
                      type: "editPlaylist",
                      playlist: selectedPlaylist,
                    })
                  }
                  onDelete={() =>
                    setModal({
                      type: "deletePlaylist",
                      playlist: selectedPlaylist,
                    })
                  }
                  onRemove={async (track) => {
                    try {
                      await api(
                        `/api/playlists/${selectedPlaylist.id}/tracks/${track.id}`,
                        { method: "DELETE" },
                      );
                      await refresh();
                      notify("Song removed from playlist");
                    } catch (err) {
                      notify(err.message);
                    }
                  }}
                />
              ) : (
                <EmptyState
                  icon={ListMusic}
                  title="This playlist isn’t here"
                  description="It may have been removed. Find a new favorite in your library."
                  action="Your library"
                  onAction={() => go("library")}
                />
              ))}
            {page === "community" && (
              <Community
                data={data}
                onRefresh={refresh}
                onPlay={player.play}
                onNotify={notify}
                api={api}
              />
            )}
            {!["discover", "search", "library", "liked", "community"].includes(
              page,
            ) &&
              !page.startsWith("playlist/") && (
                <EmptyState
                  icon={Compass}
                  title="A new direction?"
                  description="Head back to discover and find your next favorite."
                  action="Discover music"
                  onAction={() => go("discover")}
                />
              )}
            <footer className="page-footer">
              <span className="footer-brand">sona.</span>
              <span>Made for the love of music.</span>
              <span>Listen. Discover. Connect.</span>
            </footer>
          </main>
          <aside className={`right-panel ${queueOpen ? "queue-is-open" : ""}`}>
            {queueOpen ? (
              <Queue onClose={() => setQueueOpen(false)} />
            ) : (
              <>
                <div className="right-heading">
                  <h3>Better together</h3>
                  <Users size={18} />
                </div>
                <p className="right-subtitle">
                  A little inspiration from your people.
                </p>
                <div className="friend-list">
                  {data.people.slice(0, 3).map((person) => {
                    const track =
                      data.tracks.find(
                        (item) => item.id === person.currentTrackId,
                      ) || data.tracks[0];
                    return (
                      <div className="friend-card" key={person.id}>
                        <div className="friend-heading">
                          <Avatar user={person} />
                          <span>
                            <strong>{person.name}</strong>
                            <small>From their rotation</small>
                          </span>
                          <Music2 size={14} />
                        </div>
                        <button
                          className="friend-song"
                          onClick={() => player.play(track, data.tracks)}
                        >
                          <img src={track.cover} alt="" />
                          <span>
                            <strong>{track.title}</strong>
                            <small>{track.artist}</small>
                          </span>
                          <Play size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button className="people-link" onClick={() => go("community")}>
                  Find your music people
                  <ArrowUpRight size={15} />
                </button>
                <div className="small-label">CURATED DEMO COMMUNITY</div>
                <div className="right-divider" />
                <div className="discovery-note">
                  <span className="note-icon">
                    <Sparkles size={22} />
                  </span>
                  <span className="eyebrow">A HAPPY ACCIDENT</span>
                  <h3>
                    Your next favorite
                    <br />
                    could be anywhere.
                  </h3>
                  <p>
                    In a café. In a film. On a friend’s story. Don’t let a good
                    song get away.
                  </p>
                  <button onClick={() => setModal({ type: "recognize" })}>
                    Let Sona find it
                    <Fingerprint size={18} />
                  </button>
                </div>
                <div className="right-bottom">
                  <Headphones size={18} />
                  <p>
                    Less scrolling.
                    <br />
                    <strong>More feeling.</strong>
                  </p>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
      <PlayerBar
        liked={liked(player.currentTrack)}
        onLike={() => toggleLike(player.currentTrack)}
        queueOpen={queueOpen}
        toggleQueue={() => setQueueOpen(!queueOpen)}
      />
      {modal?.type === "recognize" && (
        <RecognitionModal
          data={data}
          refresh={refresh}
          notify={notify}
          onClose={() => setModal(null)}
          onPlay={player.play}
          pause={player.pause}
        />
      )}
      {modal?.type === "account" && (
        <AccountModal
          data={data}
          refresh={refresh}
          notify={notify}
          onClose={() => setModal(null)}
        />
      )}
      {["createPlaylist", "editPlaylist"].includes(modal?.type) && (
        <PlaylistModal
          playlist={modal.playlist}
          onClose={() => setModal(null)}
          onSave={async (body) => {
            const result = await api(
              modal.playlist
                ? `/api/playlists/${modal.playlist.id}`
                : "/api/playlists",
              { method: modal.playlist ? "PATCH" : "POST", body },
            );
            await refresh();
            setModal(null);
            if (!modal.playlist) go(`playlist/${result.id}`);
            notify(
              modal.playlist
                ? "Playlist updated"
                : "Your new playlist is ready",
            );
          }}
        />
      )}
      {modal?.type === "track" && (
        <TrackModal
          track={modal.track}
          data={data}
          liked={liked(modal.track)}
          toggleLike={() => toggleLike(modal.track)}
          onClose={() => setModal(null)}
          refresh={refresh}
          notify={notify}
          onCreate={() => setModal({ type: "createPlaylist" })}
        />
      )}
      {modal?.type === "deletePlaylist" && (
        <Modal title="Let this playlist go?" onClose={() => setModal(null)}>
          <p className="modal-description">
            “{modal.playlist.name}” will be deleted. Your liked songs will stay
            in your library.
          </p>
          <div className="modal-actions">
            <button
              className="button button-ghost"
              onClick={() => setModal(null)}
            >
              Keep it
            </button>
            <button
              className="button button-danger"
              onClick={async () => {
                try {
                  await api(`/api/playlists/${modal.playlist.id}`, {
                    method: "DELETE",
                  });
                  await refresh();
                  setModal(null);
                  go("library");
                  notify("Playlist deleted");
                } catch (err) {
                  notify(err.message);
                }
              }}
            >
              Delete playlist
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SectionHeading({ title, subtitle, action, onAction }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action && (
        <button onClick={onAction}>
          {action}
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}
function AlbumCard({ track, index, onPlay, liked, onLike, onMore }) {
  const player = usePlayer();
  const active = player.currentTrack?.id === track.id && player.isPlaying;
  return (
    <article className="album-card">
      <div className="album-art">
        <button
          className="album-cover-button"
          onClick={onPlay}
          aria-label={`Play ${track.title}`}
        >
          <img
            src={track.cover}
            alt={`${track.album} artwork`}
            loading="lazy"
          />
        </button>
        <span className="album-tag">{track.genre}</span>
        <button
          className={`album-play ${active ? "is-playing" : ""}`}
          aria-label={active ? `Pause ${track.title}` : `Play ${track.title}`}
          onClick={active ? player.toggle : onPlay}
        >
          {active ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" />
          )}
        </button>
      </div>
      <div className="album-title-row">
        <button className="album-name" onClick={onPlay}>
          {track.title}
        </button>
        <IconButton label={`More options for ${track.title}`} onClick={onMore}>
          <MoreHorizontal size={16} />
        </IconButton>
      </div>
      <p>{track.artist}</p>
      <div className="album-bottom">
        <span>Original sounds · {String(index + 1).padStart(2, "0")}</span>
        <IconButton
          label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
          className={liked ? "is-liked" : ""}
          onClick={onLike}
        >
          <Heart size={14} fill={liked ? "currentColor" : "none"} />
        </IconButton>
      </div>
    </article>
  );
}
function EmptyState({ icon: Icon, title, description, action, onAction }) {
  return (
    <div className="empty-state">
      <span>
        <Icon size={35} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action && (
        <button className="button button-primary" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}
function SearchPage({
  data,
  search,
  setSearch,
  onPlay,
  liked,
  toggleLike,
  openTrackMenu,
}) {
  const [genre, setGenre] = useState("All");
  const genres = ["All", ...new Set(data.tracks.map((track) => track.genre))];
  const q = search.trim().toLowerCase();
  const results = data.tracks.filter(
    (track) =>
      (genre === "All" || track.genre === genre) &&
      `${track.title} ${track.artist} ${track.album} ${track.genre}`
        .toLowerCase()
        .includes(q),
  );
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">FOLLOW YOUR CURIOSITY</div>
          <h1>
            {q ? "Something sound familiar?" : "A world of sound"}
            <span>.</span>
          </h1>
          <p>
            {q
              ? `${results.length} ${results.length === 1 ? "song" : "songs"} for “${search}”`
              : "Your next favorite is a search away."}
          </p>
        </div>
        <Search size={38} className="heading-icon" />
      </div>
      <div className="genre-filters">
        {genres.map((item) => (
          <button
            key={item}
            className={genre === item ? "active" : ""}
            onClick={() => setGenre(item)}
          >
            {item}
          </button>
        ))}
      </div>
      {results.length ? (
        <>
          <SectionHeading
            title={q ? "Your search results" : "Explore the collection"}
            subtitle="Original tracks. Fresh perspectives."
          />
          <TrackList
            tracks={results}
            onPlay={onPlay}
            liked={liked}
            toggleLike={toggleLike}
            onMore={openTrackMenu}
          />
          {!q && (
            <>
              <SectionHeading title="Find a feeling" />
              <div className="genre-grid">
                {genres.slice(1).map((item, i) => (
                  <button
                    key={item}
                    className={`genre-tile genre-${i}`}
                    onClick={() => setGenre(item)}
                  >
                    <span>{item}</span>
                    <AudioLines size={52} />
                    <ArrowUpRight size={22} />
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <EmptyState
          icon={Search}
          title="No sounds found. Yet."
          description="Try a song name, artist, or a mood like Electronic or Jazz."
          action="Explore all music"
          onAction={() => {
            setSearch("");
            setGenre("All");
          }}
        />
      )}
    </>
  );
}
function TrackList({ tracks, onPlay, liked, toggleLike, onMore, onRemove }) {
  const player = usePlayer();
  return (
    <div className="track-list">
      <div className="track-list-header">
        <span>#</span>
        <span>TRACK / ARTIST</span>
        <span>ALBUM</span>
        <span />
        <span>
          <Clock3 size={14} />
        </span>
        <span />
      </div>
      {tracks.map((track, index) => {
        const current = player.currentTrack?.id === track.id;
        return (
          <div
            className={`track-row ${current ? "current-track" : ""}`}
            key={`${track.id}-${index}`}
          >
            <button
              className="track-number"
              onClick={() =>
                current ? player.toggle() : onPlay(track, tracks)
              }
              aria-label={`${current && player.isPlaying ? "Pause" : "Play"} ${track.title}`}
            >
              {current && player.isPlaying ? (
                <Equalizer />
              ) : (
                <>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <Play className="row-play" size={16} fill="currentColor" />
                </>
              )}
            </button>
            <button
              className="track-details"
              onClick={() => onPlay(track, tracks)}
            >
              <img src={track.cover} alt="" />
              <span>
                <strong>{track.title}</strong>
                <small>{track.artist}</small>
              </span>
            </button>
            <span className="track-album">{track.album}</span>
            <IconButton
              label={`${liked(track) ? "Unlike" : "Like"} ${track.title}`}
              className={liked(track) ? "is-liked" : ""}
              onClick={() => toggleLike(track)}
            >
              <Heart size={16} fill={liked(track) ? "currentColor" : "none"} />
            </IconButton>
            <span className="track-duration">{formatTime(track.duration)}</span>
            <IconButton
              label={`${onRemove ? "Remove" : "More options for"} ${track.title}`}
              onClick={() => (onRemove ? onRemove(track) : onMore(track))}
            >
              {onRemove ? <X size={16} /> : <MoreHorizontal size={18} />}
            </IconButton>
          </div>
        );
      })}
    </div>
  );
}
function PlaylistArt({ list, tracks }) {
  const covers = list.trackIds
    .slice(0, 4)
    .map((id) => tracks.find((track) => track.id === id))
    .filter(Boolean);
  return (
    <span
      className={`collection-art playlist-art ${covers.length >= 4 ? "four-covers" : ""}`}
      style={{ background: list.color || "#485442" }}
    >
      {covers.length ? (
        (covers.length >= 4 ? covers : covers.slice(0, 1)).map((track) => (
          <img key={track.id} src={track.cover} alt="" />
        ))
      ) : (
        <ListMusic size={50} />
      )}
    </span>
  );
}
function PlaylistPage({
  playlist,
  isLiked,
  tracks,
  data,
  onPlay,
  liked,
  toggleLike,
  openTrackMenu,
  onEdit,
  onDelete,
  onRemove,
}) {
  return (
    <>
      <div className={`playlist-hero ${isLiked ? "liked-hero" : ""}`}>
        {isLiked ? (
          <span className="playlist-hero-art">
            <Heart size={65} fill="currentColor" />
          </span>
        ) : (
          <PlaylistArt list={playlist} tracks={data.tracks} />
        )}
        <div>
          <div className="eyebrow">
            {isLiked ? "SAVED BY YOU" : "YOUR PERSONAL SOUNDTRACK"}
          </div>
          <h1>{isLiked ? "Liked songs" : playlist.name}</h1>
          <p>
            {isLiked
              ? "Every song that made you feel something."
              : playlist.description ||
                "A collection of your favorite feelings."}
          </p>
          <div className="playlist-meta">
            <Avatar user={data.user} size="tiny" />
            <strong>{data.user.name}</strong>
            <span>·</span>
            <span>{tracks.length} songs</span>
            {!!tracks.length && (
              <>
                <span>·</span>
                <span>
                  {formatTime(
                    tracks.reduce((sum, track) => sum + track.duration, 0),
                  )}{" "}
                  total
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="playlist-controls">
        <button
          className="big-play"
          aria-label={`Play ${isLiked ? "liked songs" : playlist.name}`}
          disabled={!tracks.length}
          onClick={() => onPlay(tracks[0], tracks)}
        >
          <Play size={24} fill="currentColor" />
        </button>
        <span>Play a little. Stay a while.</span>
        {!isLiked && (
          <div>
            <button className="button button-ghost" onClick={onEdit}>
              Edit playlist
            </button>
            <button className="button button-ghost muted" onClick={onDelete}>
              Delete
            </button>
          </div>
        )}
      </div>
      {tracks.length ? (
        <TrackList
          tracks={tracks}
          onPlay={onPlay}
          liked={liked}
          toggleLike={toggleLike}
          onMore={openTrackMenu}
          onRemove={onRemove}
        />
      ) : (
        <EmptyState
          icon={isLiked ? Heart : ListMusic}
          title={
            isLiked
              ? "A little love goes a long way"
              : "Every great playlist starts with one song"
          }
          description={
            isLiked
              ? "Tap the heart on a song to save it here."
              : "Find a song you love, open its options, and add it to this playlist."
          }
          action="Find some music"
          onAction={() => {
            location.hash = "search";
          }}
        />
      )}
    </>
  );
}
function PlayerBar({ liked, onLike, queueOpen, toggleQueue }) {
  const p = usePlayer();
  const track = p.currentTrack;
  return (
    <footer className="player-bar" aria-label="Music player">
      <div className="now-playing">
        <img src={track.cover} alt={`${track.album} artwork`} />
        <span>
          <strong>{track.title}</strong>
          <small>{track.artist}</small>
        </span>
        <IconButton
          label={liked ? "Unlike current song" : "Like current song"}
          className={liked ? "is-liked" : ""}
          onClick={onLike}
        >
          <Heart size={18} fill={liked ? "currentColor" : "none"} />
        </IconButton>
      </div>
      <div className="player-center">
        <div className="playback-controls">
          <IconButton
            label={p.shuffle ? "Turn shuffle off" : "Turn shuffle on"}
            className={p.shuffle ? "control-active" : ""}
            aria-pressed={p.shuffle}
            onClick={() => p.setShuffle(!p.shuffle)}
          >
            <Shuffle size={17} />
          </IconButton>
          <IconButton label="Previous song" onClick={p.previous}>
            <SkipBack size={20} fill="currentColor" />
          </IconButton>
          <button
            className="play-pause"
            aria-label={p.isPlaying ? "Pause" : "Play"}
            onClick={p.toggle}
          >
            {p.isPlaying ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" />
            )}
          </button>
          <IconButton label="Next song" onClick={() => p.next()}>
            <SkipForward size={20} fill="currentColor" />
          </IconButton>
          <IconButton
            label={`Repeat: ${p.repeat}`}
            className={p.repeat !== "off" ? "control-active" : ""}
            onClick={() =>
              p.setRepeat(
                p.repeat === "off" ? "all" : p.repeat === "all" ? "one" : "off",
              )
            }
          >
            {p.repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </IconButton>
        </div>
        <div className="progress-row">
          <span>{formatTime(p.currentTime)}</span>
          <input
            aria-label="Seek"
            type="range"
            min="0"
            max={p.duration || track.duration}
            step=".1"
            value={Math.min(p.currentTime, p.duration || track.duration)}
            onChange={(event) => p.seek(Number(event.target.value))}
            style={{
              "--range-progress": `${(p.currentTime / (p.duration || track.duration)) * 100}%`,
            }}
          />
          <span>{formatTime(p.duration || track.duration)}</span>
        </div>
      </div>
      <div className="player-right">
        <IconButton
          label={queueOpen ? "Close queue" : "Open queue"}
          className={queueOpen ? "control-active" : ""}
          onClick={toggleQueue}
        >
          <ListMusic size={20} />
        </IconButton>
        <span className="player-divider" />
        <IconButton
          label={p.volume === 0 ? "Unmute" : "Mute"}
          onClick={p.toggleMute}
        >
          {p.volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </IconButton>
        <input
          aria-label="Volume"
          type="range"
          min="0"
          max="1"
          step=".01"
          value={p.volume}
          onChange={(event) => p.setVolume(Number(event.target.value))}
          style={{ "--range-progress": `${p.volume * 100}%` }}
        />
        <span className="quality-label">
          ORIGINAL
          <br />
          <strong>AUDIO</strong>
        </span>
      </div>
    </footer>
  );
}
function Queue({ onClose }) {
  const p = usePlayer();
  return (
    <>
      <div className="right-heading">
        <h3>Your queue</h3>
        <IconButton label="Close queue panel" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <p className="right-subtitle">Let the good sounds keep coming.</p>
      <div className="queue-mobile-controls">
        <IconButton
          label="Shuffle queue"
          className={p.shuffle ? "control-active" : ""}
          aria-pressed={p.shuffle}
          onClick={() => p.setShuffle(!p.shuffle)}
        >
          <Shuffle size={17} />
        </IconButton>
        <IconButton
          label={`Queue repeat: ${p.repeat}`}
          className={p.repeat !== "off" ? "control-active" : ""}
          onClick={() =>
            p.setRepeat(
              p.repeat === "off" ? "all" : p.repeat === "all" ? "one" : "off",
            )
          }
        >
          <Repeat size={17} />
        </IconButton>
        <Volume2 size={17} />
        <input
          aria-label="Queue volume"
          type="range"
          min="0"
          max="1"
          step=".01"
          value={p.volume}
          onChange={(event) => p.setVolume(Number(event.target.value))}
          style={{ "--range-progress": `${p.volume * 100}%` }}
        />
      </div>
      <div className="queue-label">NOW PLAYING</div>
      <div className="queue-current">
        <img src={p.currentTrack.cover} alt="" />
        <h3>{p.currentTrack.title}</h3>
        <p>{p.currentTrack.artist}</p>
      </div>
      <div className="queue-label">IN THIS QUEUE · {p.queue.length}</div>
      <div className="queue-list">
        {p.queue.map((track, i) => (
          <button
            key={`${track.id}-${i}`}
            className={p.queueIndex === i ? "active" : ""}
            onClick={() => p.play(track, undefined, i)}
          >
            <img src={track.cover} alt="" />
            <span>
              <strong>{track.title}</strong>
              <small>{track.artist}</small>
            </span>
            <Play size={13} />
          </button>
        ))}
      </div>
    </>
  );
}

export function Modal({ title, onClose, children, className = "" }) {
  const ref = useRef();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    const key = (event) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key === "Tab") {
        const nodes = ref.current?.querySelectorAll(
          'button:not(:disabled),input:not(:disabled),textarea,select,a[href],[tabindex="0"]',
        );
        if (!nodes?.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`modal ${className}`}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2>{title}</h2>
          <IconButton label="Close dialog" onClick={onClose}>
            <X size={21} />
          </IconButton>
        </div>
        {children}
      </section>
    </div>
  );
}
function PlaylistModal({ playlist, onClose, onSave }) {
  const [name, setName] = useState(playlist?.name || "");
  const [description, setDescription] = useState(playlist?.description || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title={playlist ? "Give it a new feeling" : "Make room for a new mood"}
      onClose={onClose}
    >
      <p className="modal-description">
        A soundtrack for a moment, a person, or absolutely nothing.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await onSave({
              name: name.trim(),
              description: description.trim(),
            });
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        <label className="field-label">
          Playlist name
          <input
            required
            maxLength={80}
            placeholder="e.g. Windows down, volume up"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field-label">
          A few words about it <span>(optional)</span>
          <textarea
            maxLength={240}
            rows={3}
            placeholder="What does this playlist feel like?"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button
          className="button button-primary button-full"
          disabled={busy || !name.trim()}
        >
          {busy ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Plus size={17} />
          )}{" "}
          {playlist ? "Save changes" : "Create playlist"}
        </button>
      </form>
    </Modal>
  );
}
function TrackModal({
  track,
  data,
  liked,
  toggleLike,
  onClose,
  refresh,
  notify,
  onCreate,
}) {
  const p = usePlayer();
  const [busy, setBusy] = useState(false);
  async function add(list) {
    setBusy(true);
    try {
      await api(`/api/playlists/${list.id}/tracks`, {
        method: "POST",
        body: { trackId: track.id },
      });
      await refresh();
      notify(`Added to “${list.name}”`);
      onClose();
    } catch (err) {
      notify(err.message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Keep the good sounds close" onClose={onClose}>
      <div className="track-modal-song">
        <img src={track.cover} alt="" />
        <div>
          <h3>{track.title}</h3>
          <p>
            {track.artist} · {track.album}
          </p>
        </div>
      </div>
      <div className="track-modal-actions">
        <button
          onClick={() => {
            toggleLike();
          }}
        >
          <Heart
            size={19}
            fill={liked ? "currentColor" : "none"}
            className={liked ? "is-liked" : ""}
          />
          {liked ? "Remove from liked songs" : "Add to liked songs"}
        </button>
        <button
          onClick={() => {
            p.addToQueue(track);
            onClose();
          }}
        >
          <ListMusic size={19} />
          Add to queue
        </button>
      </div>
      <div className="modal-section-title">ADD TO A PLAYLIST</div>
      <div className="playlist-pick-list">
        {data.playlists.map((list) => (
          <button
            key={list.id}
            disabled={busy || list.trackIds.includes(track.id)}
            onClick={() => add(list)}
          >
            <ListMusic size={18} />
            <span>{list.name}</span>
            {list.trackIds.includes(track.id) ? (
              <Check size={17} />
            ) : (
              <Plus size={17} />
            )}
          </button>
        ))}
      </div>
      <button className="button button-ghost button-full" onClick={onCreate}>
        <Plus size={17} />
        Create a new playlist
      </button>
      <a
        className="download-sample"
        href={track.src}
        download={`${track.id}.wav`}
      >
        Download this original demo track
        <ArrowUpRight size={14} />
      </a>
    </Modal>
  );
}
function AccountModal({ data, refresh, notify, onClose }) {
  const [mode, setMode] = useState("register");
  const [name, setName] = useState(data.user.isDemo ? "" : data.user.name);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data.user.isDemo)
    return (
      <Modal title="Your little corner of Sona" onClose={onClose}>
        <div className="account-profile">
          <Avatar user={data.user} />
          <h3>{data.user.name}</h3>
          <p>@{data.user.handle}</p>
        </div>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            try {
              await api("/api/me", {
                method: "PUT",
                body: { name: name.trim() },
              });
              await refresh();
              notify("Profile updated");
              onClose();
            } catch (err) {
              setError(err.message);
              setBusy(false);
            }
          }}
        >
          <label className="field-label">
            Display name
            <input
              required
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button
            className="button button-primary button-full"
            disabled={busy || !name.trim()}
          >
            Save profile
          </button>
        </form>
        <button
          className="button button-ghost button-full"
          onClick={async () => {
            try {
              await api("/api/auth/logout", { method: "POST" });
              await refresh();
              onClose();
              notify("Signed out");
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          Sign out
          <LogOut size={16} />
        </button>
      </Modal>
    );
  return (
    <Modal
      title={
        mode === "register"
          ? "Find your people. Keep your sounds."
          : "Welcome back to your frequency."
      }
      onClose={onClose}
    >
      <p className="modal-description">
        Create a local Sona account to keep a personal collection. Your current
        demo collection stays with you when you sign up.
      </p>
      <div className="auth-tabs">
        <button
          className={mode === "register" ? "active" : ""}
          onClick={() => {
            setMode("register");
            setError("");
          }}
        >
          Create account
        </button>
        <button
          className={mode === "login" ? "active" : ""}
          onClick={() => {
            setMode("login");
            setError("");
          }}
        >
          Sign in
        </button>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          setBusy(true);
          try {
            await api(`/api/auth/${mode}`, {
              method: "POST",
              body: { name, email, password },
            });
            await refresh();
            notify(
              mode === "register"
                ? "Welcome to Sona. Make yourself at home."
                : "Good to have you back.",
            );
            onClose();
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        {mode === "register" && (
          <label className="field-label">
            Your name
            <input
              required
              maxLength={60}
              placeholder="What should we call you?"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        )}
        <label className="field-label">
          Email address
          <input
            required
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="field-label">
          Password
          <input
            required
            type="password"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            minLength={8}
            maxLength={128}
            placeholder="At least 8 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button className="button button-primary button-full" disabled={busy}>
          {busy ? <LoaderCircle className="spin" size={17} /> : null}
          {mode === "register" ? "Make yourself at home" : "Sign in"}
        </button>
      </form>
      <p className="privacy-note">
        This self-hosted app stores your account on this server. No paid
        subscription required.
      </p>
    </Modal>
  );
}

function RecognitionModal({ data, refresh, notify, onClose, onPlay, pause }) {
  const [phase, setPhase] = useState("ready");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const controller = useRef();
  const fileInput = useRef();
  useEffect(() => () => controller.current?.abort(), []);
  const close = () => {
    controller.current?.abort();
    onClose();
  };
  async function identify(file, microphone = false) {
    controller.current?.abort();
    controller.current = new AbortController();
    const { signal } = controller.current;
    setError("");
    setResult(null);
    setProgress(0);
    try {
      let sample = file;
      if (microphone) {
        pause();
        setPhase("listening");
        sample = await captureMicrophone({
          signal,
          durationMs: 7000,
          onProgress: setProgress,
        });
      }
      setProgress(0);
      setPhase("matching");
      const match = await recognizeFile(sample, data.tracks, {
        signal,
        onProgress: setProgress,
      });
      if (signal.aborted) return;
      if (match) {
        setResult({ ...match, source: "catalog" });
        await api("/api/recognitions", {
          method: "POST",
          body: { trackId: match.track.id, source: "catalog" },
        });
        await refresh();
        setPhase("found");
        return;
      }
      if (data.recognitionProviderEnabled) {
        setPhase("provider");
        const body = new FormData();
        body.append("audio", sample, "sample.wav");
        const response = await fetch("/api/recognize", {
          method: "POST",
          body,
          signal,
        });
        const json = await response.json();
        if (!response.ok)
          throw new Error(
            json.error || "The recognition service is unavailable.",
          );
        const item = json.match;
        if (item?.title) {
          const found = {
            track: {
              title: item.title,
              artist: item.artist,
              cover: item.cover || "/art/hero.svg",
            },
            source: "provider",
            confidence: null,
          };
          setResult(found);
          await api("/api/recognitions", {
            method: "POST",
            body: { title: item.title, artist: item.artist, source: "audd" },
          });
          await refresh();
          setPhase("found");
          return;
        }
      }
      setPhase("notfound");
    } catch (err) {
      if (err.name === "AbortError" || signal.aborted) return;
      setPhase("ready");
      setError(
        err.name === "NotAllowedError"
          ? "Microphone access was denied. Allow it in your browser settings, or upload an audio sample."
          : err.name === "NotFoundError"
            ? "No microphone was found. Try uploading an audio sample instead."
            : err.message ||
              "We couldn’t listen to that sample. Try a different audio file.",
      );
    }
  }
  async function demo() {
    try {
      setPhase("matching");
      const response = await fetch(data.tracks[0].src);
      if (!response.ok) throw new Error("Demo audio could not be loaded.");
      const blob = await response.blob();
      await identify(blob);
    } catch (err) {
      setPhase("ready");
      setError(err.message);
    }
  }
  const busy = ["listening", "matching", "provider"].includes(phase);
  return (
    <Modal
      title="A name for that feeling"
      onClose={close}
      className="recognition-modal"
    >
      <div className="recognition-modal-tabs">
        <button
          className={!historyOpen ? "active" : ""}
          onClick={() => setHistoryOpen(false)}
        >
          <Fingerprint size={16} />
          Identify
        </button>
        <button
          className={historyOpen ? "active" : ""}
          onClick={() => setHistoryOpen(true)}
        >
          <Clock3 size={15} />
          Your discoveries <span>{data.recognitionHistory.length}</span>
        </button>
      </div>
      {historyOpen ? (
        <div className="recognition-history">
          {data.recognitionHistory.length ? (
            <>
              {data.recognitionHistory.map((item) => {
                const track = data.tracks.find(
                  (track) => track.id === item.trackId,
                );
                return (
                  <button
                    key={item.id}
                    disabled={!track}
                    onClick={() => {
                      onPlay(track);
                      close();
                    }}
                  >
                    <img src={track?.cover || "/art/hero.svg"} alt="" />
                    <span>
                      <strong>{track?.title || item.title}</strong>
                      <small>{track?.artist || item.artist}</small>
                    </span>
                    <span className="history-date">
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                    {track && <Play size={16} />}
                  </button>
                );
              })}
              <button
                className="button button-ghost button-full"
                onClick={async () => {
                  try {
                    await api("/api/recognitions", { method: "DELETE" });
                    await refresh();
                    notify("Discovery history cleared");
                  } catch (err) {
                    setError(err.message);
                  }
                }}
              >
                Clear history
              </button>
            </>
          ) : (
            <EmptyState
              icon={Fingerprint}
              title="Every discovery starts somewhere"
              description="Songs you identify will find a home right here."
            />
          )}
        </div>
      ) : (
        <>
          {phase === "found" && result ? (
            <div className="recognition-result">
              <span className="match-label">
                <Check size={16} />
                FOUND YOUR FREQUENCY
              </span>
              <img src={result.track.cover} alt="Matched song artwork" />
              <h3>{result.track.title}</h3>
              <p>{result.track.artist}</p>
              <span className="match-detail">
                {result.source === "catalog"
                  ? "Matched against the original Sona catalog"
                  : "Identified with AudD"}
              </span>
              {result.source === "catalog" && (
                <button
                  className="button button-primary button-full"
                  onClick={() => {
                    onPlay(result.track, data.tracks);
                    close();
                  }}
                >
                  <Play size={17} fill="currentColor" />
                  Play this discovery
                </button>
              )}
              <button
                className="button button-ghost button-full"
                onClick={() => setPhase("ready")}
              >
                Find another song
                <ArrowRight size={16} />
              </button>
            </div>
          ) : (
            <div className="listen-content">
              <p>
                {phase === "listening"
                  ? "A little closer to the music. We’re listening…"
                  : phase === "matching"
                    ? "Looking for a familiar sound in the Sona catalog…"
                    : phase === "provider"
                      ? "Checking the wider music world with AudD…"
                      : phase === "notfound"
                        ? "This one is still a mystery. Let’s give it another listen."
                        : "Heard something you love? Let’s put a name to it."}
              </p>
              <button
                className={`listen-orb ${busy ? "is-listening" : ""}`}
                aria-label={busy ? "Cancel recognition" : "Start listening"}
                onClick={() =>
                  busy
                    ? (controller.current?.abort(), setPhase("ready"))
                    : identify(null, true)
                }
              >
                <span className="listen-ring ring-one" />
                <span className="listen-ring ring-two" />
                <span className="listen-ring ring-three" />
                {phase === "listening" ? (
                  <AudioLines size={60} strokeWidth={1.5} />
                ) : phase === "matching" || phase === "provider" ? (
                  <LoaderCircle size={56} className="spin" strokeWidth={1.3} />
                ) : (
                  <Fingerprint size={69} strokeWidth={1.2} />
                )}
              </button>
              <h3>
                {phase === "listening"
                  ? "Listening for your next favorite"
                  : phase === "matching"
                    ? "Connecting the sounds"
                    : phase === "provider"
                      ? "Searching beyond Sona"
                      : phase === "notfound"
                        ? "No match this time"
                        : "Tap to discover"}
              </h3>
              {busy ? (
                <>
                  <div className="recognition-progress">
                    <span
                      style={{ width: `${Math.max(3, progress * 100)}%` }}
                    />
                  </div>
                  <button
                    className="button button-ghost"
                    onClick={() => {
                      controller.current?.abort();
                      setPhase("ready");
                    }}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <p className="listen-hint">
                    {phase === "notfound"
                      ? data.recognitionProviderEnabled
                        ? "Try a clearer 7–15 second sample."
                        : "Local recognition identifies the 12 Sona demo tracks. A wider catalog needs an AudD provider key."
                      : "Let the song play nearby, or upload an audio sample."}
                  </p>
                  <div className="listen-actions">
                    <button
                      className="button button-outline"
                      onClick={() => fileInput.current?.click()}
                    >
                      <Upload size={16} />
                      Upload audio
                    </button>
                    <button className="button button-ghost" onClick={demo}>
                      Try a demo sample
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                </>
              )}
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
            </div>
          )}
          <div className="recognition-privacy">
            <Mic size={15} />
            <p>
              {data.recognitionProviderEnabled
                ? "Microphone audio is checked locally first, then sent to AudD if needed."
                : "Microphone audio is processed on your device. Local recognition covers the Sona demo catalog."}
            </p>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
            className="visually-hidden"
            aria-label="Upload audio sample"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                if (file.size > 12 * 1024 * 1024) {
                  setError("Please choose an audio sample smaller than 12 MB.");
                  return;
                }
                identify(file);
              }
              event.target.value = "";
            }}
          />
        </>
      )}
    </Modal>
  );
}
