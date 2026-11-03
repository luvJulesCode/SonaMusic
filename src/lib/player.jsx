import { createContext, useContext, useEffect, useRef, useState } from "react";
const PlayerContext = createContext(null);
export const usePlayer = () => useContext(PlayerContext);

export function PlayerProvider({ tracks, notify, children }) {
  const audioRef = useRef(null);
  const [currentTrack, setCurrentTrack] = useState(tracks[0]);
  const [queue, setQueue] = useState(tracks);
  const [queueIndex, setQueueIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(tracks[0]?.duration || 0);
  const [volume, setVolume] = useState(() => {
    const saved = Number(localStorage.getItem("sona-volume") ?? 0.7);
    return Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : 0.7;
  });
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState("off");
  const previousVolume = useRef(volume || 0.7);
  const latest = useRef({});

  function play(track, list, index) {
    if (!track) return;
    if (list?.length) {
      setQueue(list);
      setQueueIndex(list.findIndex((item) => item.id === track.id));
    } else if (!queue.some((item) => item.id === track.id)) {
      setQueue([track, ...queue]);
      setQueueIndex(0);
    } else
      setQueueIndex(index ?? queue.findIndex((item) => item.id === track.id));
    if (
      currentTrack?.id === track.id &&
      (audioRef.current?.ended || index != null)
    )
      audioRef.current.currentTime = 0;
    setCurrentTrack(track);
    setIsPlaying(true);
  }
  function next(ended = false) {
    const state = latest.current;
    const index = state.queueIndex;
    if (ended && state.repeat === "one") {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => setIsPlaying(false));
      return;
    }
    if (
      ended &&
      index === state.queue.length - 1 &&
      state.repeat === "off" &&
      !state.shuffle
    ) {
      setIsPlaying(false);
      return;
    }
    let nextIndex = (index + 1) % state.queue.length;
    if (state.shuffle && state.queue.length > 1) {
      const options = state.queue.map((_, i) => i).filter((i) => i !== index);
      nextIndex = options[Math.floor(Math.random() * options.length)];
    }
    if (state.queue[nextIndex].id === state.currentTrack?.id)
      audioRef.current.currentTime = 0;
    setQueueIndex(nextIndex);
    setCurrentTrack(state.queue[nextIndex]);
    setCurrentTime(0);
    setIsPlaying(true);
  }
  function previous() {
    if (audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const index = (queueIndex - 1 + queue.length) % queue.length;
    if (queue[index].id === currentTrack?.id) audioRef.current.currentTime = 0;
    setQueueIndex(index);
    setCurrentTrack(queue[index]);
    setCurrentTime(0);
    setIsPlaying(true);
  }
  function seek(seconds) {
    if (!audioRef.current || !Number.isFinite(seconds)) return;
    audioRef.current.currentTime = seconds;
    setCurrentTime(seconds);
  }
  function addToQueue(track) {
    setQueue((items) => [...items, track]);
    notify(`“${track.title}” added to the queue`);
  }
  function toggleMute() {
    if (volume > 0) {
      previousVolume.current = volume;
      setVolume(0);
    } else setVolume(previousVolume.current);
  }
  latest.current = { queue, queueIndex, currentTrack, repeat, shuffle };

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = volume;
    localStorage.setItem("sona-volume", String(volume));
  }, [volume]);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying)
      audio.play().catch((error) => {
        if (error.name !== "AbortError") {
          setIsPlaying(false);
          notify("Playback could not start. Press play to try again.");
        }
      });
    else audio.pause();
  }, [isPlaying, currentTrack?.id]);

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        queue,
        queueIndex,
        isPlaying,
        currentTime,
        duration,
        volume,
        shuffle,
        repeat,
        play,
        next,
        previous,
        seek,
        addToQueue,
        setVolume,
        toggleMute,
        setShuffle,
        setRepeat,
        toggle: () => setIsPlaying((value) => !value),
        pause: () => setIsPlaying(false),
      }}
    >
      {children}
      <audio
        ref={audioRef}
        src={currentTrack?.src}
        preload="metadata"
        onTimeUpdate={(event) =>
          setCurrentTime(event.currentTarget.currentTime)
        }
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration);
          setCurrentTime(0);
        }}
        onEnded={() => next(true)}
        onError={() => {
          setIsPlaying(false);
          if (currentTrack)
            notify("This track could not be loaded. Try another song.");
        }}
      />
    </PlayerContext.Provider>
  );
}
