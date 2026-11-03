import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Heart,
  Headphones,
  MessageCircle,
  Music2,
  Play,
  Plus,
  Send,
  Users,
  X,
} from "lucide-react";
import "./Community.css";

function initials(name = "") {
  return (
    name
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "S"
  );
}

function Avatar({ user, small = false }) {
  const color = user?.avatar || "#68785b";
  return (
    <span
      className={`community-avatar${small ? " community-avatar-small" : ""}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {initials(user?.name)}
    </span>
  );
}

function timeAgo(value) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "Just now";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7
    ? `${days}d ago`
    : new Date(time).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
}

export default function Community({ data, onRefresh, onPlay, onNotify, api }) {
  const [tab, setTab] = useState("for-you");
  const [text, setText] = useState("");
  const [trackId, setTrackId] = useState("");
  const [showTrackPicker, setShowTrackPicker] = useState(false);
  const [posting, setPosting] = useState(false);
  const [pending, setPending] = useState({});
  const [expandedComments, setExpandedComments] = useState({});
  const [commentText, setCommentText] = useState({});
  const {
    user,
    tracks = [],
    posts = [],
    people = [],
    followingIds = [],
  } = data;
  const trackMap = new Map(tracks.map((track) => [track.id, track]));
  const selectedTrack = trackMap.get(trackId);
  const visiblePosts =
    tab === "following"
      ? posts.filter(
          (post) =>
            post.user.id === user.id || followingIds.includes(post.user.id),
        )
      : posts;
  const suggestedPeople = people.filter((person) => person.id !== user.id);

  async function mutate(key, path, body) {
    if (pending[key]) return false;
    setPending((current) => ({ ...current, [key]: true }));
    try {
      await api(path, { method: "POST", ...(body ? { body } : {}) });
      await onRefresh();
      return true;
    } catch (error) {
      onNotify(error.message || "Something went wrong. Please try again.");
      return false;
    } finally {
      setPending((current) => ({ ...current, [key]: false }));
    }
  }

  async function submitPost(event) {
    event.preventDefault();
    if (!text.trim() || posting) return;
    setPosting(true);
    try {
      await api("/api/posts", {
        method: "POST",
        body: { text: text.trim(), ...(trackId ? { trackId } : {}) },
      });
      setText("");
      setTrackId("");
      setShowTrackPicker(false);
      setTab("for-you");
      await onRefresh();
      onNotify("Your music moment is out there.");
    } catch (error) {
      onNotify(error.message || "Could not share your post. Please try again.");
    } finally {
      setPosting(false);
    }
  }

  async function submitComment(event, postId) {
    event.preventDefault();
    const value = commentText[postId]?.trim();
    if (!value) return;
    const succeeded = await mutate(
      `comment-${postId}`,
      `/api/posts/${postId}/comments`,
      { text: value },
    );
    if (succeeded) setCommentText((current) => ({ ...current, [postId]: "" }));
  }

  return (
    <section className="community-page">
      <header className="community-heading">
        <p className="community-eyebrow">
          <Users size={14} /> BETTER TOGETHER
        </p>
        <h1>
          Good music.
          <br className="community-heading-break" /> Great company.
        </h1>
        <p>
          A song feels different when you share it. Find your people, one track
          at a time.
        </p>
      </header>

      <div className="community-grid">
        <div className="community-feed">
          <form className="community-composer" onSubmit={submitPost}>
            <div className="community-composer-top">
              <Avatar user={user} />
              <label className="community-composer-field">
                <span className="community-sr-only">Share a music moment</span>
                <textarea
                  placeholder="What’s on your mind (or on repeat)?"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  maxLength={500}
                  rows={2}
                  required
                />
              </label>
            </div>
            {showTrackPicker && (
              <div className="community-track-picker">
                <label htmlFor="community-track">Attach a song</label>
                <select
                  id="community-track"
                  value={trackId}
                  onChange={(event) => setTrackId(event.target.value)}
                >
                  <option value="">Choose from the Sona catalog</option>
                  {tracks.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.title} — {track.artist}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {selectedTrack && (
              <div className="community-composer-track">
                <img src={selectedTrack.cover} alt="" />
                <div>
                  <strong>{selectedTrack.title}</strong>
                  <span>{selectedTrack.artist}</span>
                </div>
                <button
                  type="button"
                  className="community-icon-button"
                  onClick={() => setTrackId("")}
                  aria-label="Remove attached song"
                >
                  <X size={16} />
                </button>
              </div>
            )}
            <div className="community-composer-footer">
              <button
                type="button"
                className={`community-attach${showTrackPicker ? " is-active" : ""}`}
                onClick={() => setShowTrackPicker(!showTrackPicker)}
                aria-expanded={showTrackPicker}
              >
                <Music2 size={16} /> Add a song
              </button>
              <div className="community-composer-submit">
                <span className="community-character-count">
                  {text.length}/500
                </span>
                <button
                  type="submit"
                  className="community-share-button"
                  disabled={!text.trim() || posting}
                >
                  {posting ? "Sharing…" : "Share a moment"}
                  <ArrowUpRight size={16} />
                </button>
              </div>
            </div>
          </form>

          <div
            className="community-feed-tabs"
            role="tablist"
            aria-label="Community feed"
          >
            <button
              role="tab"
              aria-selected={tab === "for-you"}
              className={tab === "for-you" ? "is-active" : ""}
              onClick={() => setTab("for-you")}
            >
              For you
            </button>
            <button
              role="tab"
              aria-selected={tab === "following"}
              className={tab === "following" ? "is-active" : ""}
              onClick={() => setTab("following")}
            >
              Following <span>{followingIds.length}</span>
            </button>
          </div>

          <div
            className="community-posts"
            role="tabpanel"
            aria-label={tab === "for-you" ? "For you feed" : "Following feed"}
          >
            {visiblePosts.length === 0 && (
              <div className="community-empty">
                <span>
                  <Headphones size={28} />
                </span>
                <h3>Your circle starts here.</h3>
                <p>
                  Follow a few music lovers or share the track you can’t stop
                  playing.
                </p>
                <button
                  className="community-text-button"
                  onClick={() => setTab("for-you")}
                >
                  Explore the community <ArrowUpRight size={15} />
                </button>
              </div>
            )}
            {visiblePosts.map((post) => {
              const track = trackMap.get(post.trackId);
              const comments = post.comments || [];
              const commentsOpen = !!expandedComments[post.id];
              const ownPost = post.user.id === user.id;
              return (
                <article key={post.id} className="community-post">
                  <div className="community-post-header">
                    <Avatar user={post.user} />
                    <div className="community-post-author">
                      <strong>
                        {post.user.name}
                        {ownPost && <span className="community-you">you</span>}
                      </strong>
                      <span>
                        @{post.user.handle} <i>·</i> {timeAgo(post.createdAt)}
                      </span>
                    </div>
                    <span className="community-post-note">
                      <Music2 size={13} /> Music moment
                    </span>
                  </div>
                  <p className="community-post-text">{post.text}</p>
                  {track && (
                    <div className="community-song-card">
                      <img src={track.cover} alt={`${track.title} artwork`} />
                      <div className="community-song-info">
                        <span>ON REPEAT</span>
                        <strong>{track.title}</strong>
                        <p>
                          {track.artist} <i>·</i> {track.genre}
                        </p>
                      </div>
                      <button
                        className="community-song-play"
                        aria-label={`Play ${track.title}`}
                        onClick={() => onPlay(track, tracks)}
                      >
                        <Play size={17} fill="currentColor" />
                      </button>
                    </div>
                  )}
                  <div className="community-post-actions">
                    <button
                      className={`community-post-action${post.liked ? " is-liked" : ""}`}
                      aria-label={`${post.liked ? "Unlike" : "Like"} post by ${post.user.name}`}
                      aria-pressed={!!post.liked}
                      disabled={pending[`like-${post.id}`]}
                      onClick={() =>
                        mutate(`like-${post.id}`, `/api/posts/${post.id}/like`)
                      }
                    >
                      <Heart
                        size={17}
                        fill={post.liked ? "currentColor" : "none"}
                      />
                      <span>{post.likeCount || 0}</span>
                    </button>
                    <button
                      className={`community-post-action${commentsOpen ? " is-open" : ""}`}
                      aria-expanded={commentsOpen}
                      onClick={() =>
                        setExpandedComments((current) => ({
                          ...current,
                          [post.id]: !current[post.id],
                        }))
                      }
                    >
                      <MessageCircle size={17} />
                      <span>
                        {comments.length
                          ? `${comments.length} ${comments.length === 1 ? "comment" : "comments"}`
                          : "Comment"}
                      </span>
                    </button>
                  </div>
                  {commentsOpen && (
                    <div className="community-comments">
                      {comments.map((comment) => (
                        <div key={comment.id} className="community-comment">
                          <Avatar user={comment.user} small />
                          <div>
                            <strong>
                              {comment.user?.name || "Music lover"}
                              <span>{timeAgo(comment.createdAt)}</span>
                            </strong>
                            <p>{comment.text}</p>
                          </div>
                        </div>
                      ))}
                      <form
                        className="community-comment-form"
                        onSubmit={(event) => submitComment(event, post.id)}
                      >
                        <Avatar user={user} small />
                        <label>
                          <span className="community-sr-only">
                            Write a comment
                          </span>
                          <input
                            placeholder="Keep the conversation going…"
                            value={commentText[post.id] || ""}
                            onChange={(event) =>
                              setCommentText((current) => ({
                                ...current,
                                [post.id]: event.target.value,
                              }))
                            }
                            maxLength={500}
                            required
                          />
                        </label>
                        <button
                          type="submit"
                          className="community-comment-send"
                          aria-label="Send comment"
                          disabled={
                            !commentText[post.id]?.trim() ||
                            pending[`comment-${post.id}`]
                          }
                        >
                          <Send size={16} />
                        </button>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <p className="community-demo-note">
            A little inspiration from the Sona demo community. Your posts are
            saved to your account.
          </p>
        </div>

        <aside className="community-aside">
          <div className="community-people-panel">
            <div className="community-panel-heading">
              <h2>Find your people</h2>
              <Users size={17} />
            </div>
            <p>Different tastes. Same love for music.</p>
            <div className="community-people-list">
              {suggestedPeople.map((person) => {
                const following = followingIds.includes(person.id);
                const currentTrack = trackMap.get(person.currentTrackId);
                return (
                  <div className="community-person" key={person.id}>
                    <div className="community-person-main">
                      <Avatar user={person} />
                      <div>
                        <strong>{person.name}</strong>
                        <span>@{person.handle}</span>
                      </div>
                      <button
                        className={`community-follow${following ? " is-following" : ""}`}
                        aria-label={`${following ? "Unfollow" : "Follow"} ${person.name}`}
                        aria-pressed={following}
                        disabled={pending[`follow-${person.id}`]}
                        onClick={() =>
                          mutate(
                            `follow-${person.id}`,
                            `/api/follow/${person.id}`,
                          )
                        }
                      >
                        {following ? <Check size={16} /> : <Plus size={16} />}
                      </button>
                    </div>
                    {person.bio && <p>{person.bio}</p>}
                    {currentTrack && (
                      <span className="community-person-track">
                        <Headphones size={12} /> {currentTrack.title} ·{" "}
                        {currentTrack.artist}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="community-note-card">
            <span className="community-note-symbol">
              <Music2 size={24} />
            </span>
            <span className="community-eyebrow">A SHARED FREQUENCY</span>
            <h3>
              Someone out there
              <br />
              gets your music.
            </h3>
            <p>
              Start with a song. You never know where the conversation will go.
            </p>
            <span className="community-note-line" />
          </div>
        </aside>
      </div>
    </section>
  );
}
