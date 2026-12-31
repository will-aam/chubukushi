"use client";

import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import {
  ChevronDown, ChevronUp, Loader2, Moon, Pause, Play,
  RotateCcw, RotateCw, SkipBack, SkipForward, Volume2, VolumeX,
} from "lucide-react";
import type { Study } from "../lib/types";
import { resolveStudyCover } from "../lib/cover-options";
import { withPwaVersion } from "../lib/pwa";
import {
  clearAudioProgress,
  formatAudioTime,
  PLAYBACK_SPEEDS,
  readAudioProgress,
  readPlaybackSpeed,
  readPlaybackVolume,
  writeAudioProgress,
  writePlaybackSpeed,
  writePlaybackVolume,
} from "../lib/audio-progress";
import { Cover, studyLink } from "./cover";

export type PlayerHandle = {
  audio: RefObject<HTMLAudioElement | null>;
  playAudioPromise: () => Promise<void>;
  isPlaying: () => boolean;
};

type SleepMode = "off" | "15" | "30" | "45" | "end";
const SLEEP_MODES: readonly SleepMode[] = ["off", "15", "30", "45", "end"];

type MediaState = {
  key: string;
  currentTime: number;
  duration: number;
  buffered: number;
  buffering: boolean;
  playing: boolean;
};

function applyPlaybackRate(audio: HTMLAudioElement, rate: number) {
  audio.playbackRate = rate;
  audio.defaultPlaybackRate = rate;
}

function seekAudio(audio: HTMLAudioElement, time: number) {
  audio.currentTime = time;
}

function readBufferedEnd(audio: HTMLAudioElement): number {
  const { buffered, currentTime } = audio;
  if (!buffered || buffered.length === 0) return 0;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime && buffered.end(i) >= currentTime) {
      return buffered.end(i);
    }
  }
  return buffered.end(buffered.length - 1);
}

function syncPositionState(audio?: HTMLAudioElement | null) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !audio) return;
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  const position = Math.min(Math.max(0, Number.isFinite(audio.currentTime) ? audio.currentTime : 0), audio.duration);
  const playbackRate = Number.isFinite(audio.playbackRate) && audio.playbackRate > 0 ? audio.playbackRate : 1;
  try {
    navigator.mediaSession.setPositionState({
      duration: audio.duration,
      playbackRate,
      position,
    });
  } catch {
    // Some browsers throw if metadata/duration is not yet settled.
  }
}

export function Player({ player, track, queueSize, queueTitle, onPlaying, onStep, onError }: {
  player: RefObject<PlayerHandle | null>;
  track?: Study;
  queueSize: number;
  queueTitle?: string;
  onPlaying: (playing: boolean) => void;
  onStep: (direction: number, wrap?: boolean) => void;
  onError: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [volume, setVolume] = useState<number>(0.8);
  const [muted, setMuted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);
  const [sleepMode, setSleepMode] = useState<SleepMode>("off");
  const [sleepMinutesLeft, setSleepMinutesLeft] = useState<number | null>(null);
  const [scrubValue, setScrubValue] = useState<number | null>(null);

  const trackId = track?.id;
  const trackAudio = track?.audio;
  const trackTitle = track?.title;
  const trackCategory = track?.category;
  const trackCover = track?.cover;
  const trackKey = `${trackId ?? ""}:${trackAudio ?? ""}`;
  const [refreshState, setRefreshState] = useState({ key: "", revision: 0 });
  const [mediaState, setMediaState] = useState<MediaState>({
    key: "",
    currentTime: 0,
    duration: 0,
    buffered: 0,
    buffering: false,
    playing: false,
  });

  const audioRevision = refreshState.key === trackKey ? refreshState.revision : 0;
  const activeMedia = mediaState.key === trackKey ? mediaState : {
    key: trackKey,
    currentTime: 0,
    duration: 0,
    buffered: 0,
    buffering: false,
    playing: false,
  };

  const pendingSeekRef = useRef<number | null>(null);
  const resumeAfterRefreshRef = useRef(false);
  const retryCountRef = useRef(0);
  const failedAtRevisionRef = useRef<number | null>(null);
  const wasPlayingRef = useRef(false);
  const speedRef = useRef(speed);
  const lastSavedAtRef = useRef(0);
  const lastVolumeRef = useRef(0.8);
  const sleepDeadlineRef = useRef<number | null>(null);
  const sleepModeRef = useRef<SleepMode>("off");
  const prefsHydratedRef = useRef(false);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    sleepModeRef.current = sleepMode;
  }, [sleepMode]);

  // Hydrate persisted playback preferences once on mount.
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const savedSpeed = readPlaybackSpeed();
      const savedVolume = readPlaybackVolume();
      setSpeed(savedSpeed);
      setVolume(savedVolume);
      lastVolumeRef.current = savedVolume > 0 ? savedVolume : 0.8;
      prefsHydratedRef.current = true;
      const audio = audioRef.current;
      if (audio) {
        applyPlaybackRate(audio, savedSpeed);
        audio.volume = savedVolume;
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = volume;
      audio.muted = muted;
    }
    if (prefsHydratedRef.current) {
      writePlaybackVolume(volume);
    }
  }, [volume, muted]);

  const speedLabel = speed.toLocaleString("pt-BR") + "×";
  const audioSrc = track?.audio
    ? (audioRevision > 0 ? `${track.audio}${track.audio.includes("?") ? "&" : "?"}r=${audioRevision}` : track.audio)
    : undefined;

  const updateMedia = useCallback((patch: Partial<Omit<MediaState, "key">>) => {
    setMediaState((prev) => {
      const base = prev.key === trackKey
        ? prev
        : { key: trackKey, currentTime: 0, duration: 0, buffered: 0, buffering: false, playing: false };
      return { ...base, ...patch };
    });
  }, [trackKey]);

  const saveCurrentProgress = useCallback((audio?: HTMLAudioElement | null) => {
    const element = audio ?? audioRef.current;
    if (!trackId || !element) return;
    if (Number.isFinite(element.duration) && element.duration > 2 && element.currentTime >= element.duration - 2) {
      clearAudioProgress(trackId);
    } else if (Number.isFinite(element.currentTime) && element.currentTime > 0) {
      writeAudioProgress(trackId, element.currentTime);
    }
  }, [trackId]);

  const handleMediaFailure = useCallback((err?: unknown, shouldResume = false) => {
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "NotAllowedError")) {
      updateMedia({ buffering: false });
      return;
    }
    if (!trackAudio || !trackId) return;
    if (failedAtRevisionRef.current === audioRevision) return;

    if (trackAudio.startsWith("/arquivos/") && retryCountRef.current < 1) {
      failedAtRevisionRef.current = audioRevision;
      retryCountRef.current += 1;
      const audio = audioRef.current;
      const current = audio && Number.isFinite(audio.currentTime) && audio.currentTime > 0
        ? audio.currentTime
        : readAudioProgress(trackId);
      pendingSeekRef.current = current > 0 ? current : null;
      resumeAfterRefreshRef.current = shouldResume || wasPlayingRef.current;
      updateMedia({ buffering: true });
      setRefreshState((prev) => ({ key: trackKey, revision: prev.key === trackKey ? prev.revision + 1 : 1 }));
      return;
    }

    wasPlayingRef.current = false;
    updateMedia({ playing: false, buffering: false });
    onPlaying(false);
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "paused";
    }
    onError();
  }, [audioRevision, onError, onPlaying, trackAudio, trackId, trackKey, updateMedia]);

  const playAudioPromise = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    try {
      await audio.play();
    } catch (err) {
      handleMediaFailure(err, true);
    }
  }, [audioSrc, handleMediaFailure]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    if (audio.paused) void playAudioPromise();
    else audio.pause();
  }, [audioSrc, playAudioPromise]);

  const seekBy = useCallback((delta: number) => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    const base = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const limit = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : base + Math.max(0, delta);
    const next = Math.min(Math.max(0, base + delta), limit);
    seekAudio(audio, next);
    updateMedia({ currentTime: next });
    syncPositionState(audio);
    saveCurrentProgress(audio);
  }, [audioSrc, saveCurrentProgress, updateMedia]);

  const toggleMute = useCallback(() => {
    if (muted || volume === 0) {
      const restored = lastVolumeRef.current > 0 ? lastVolumeRef.current : 0.8;
      setMuted(false);
      setVolume(restored);
    } else {
      lastVolumeRef.current = volume;
      setMuted(true);
    }
  }, [muted, volume]);

  useImperativeHandle(player, () => ({
    audio: audioRef,
    playAudioPromise,
    isPlaying: () => Boolean(audioRef.current && !audioRef.current.paused && !audioRef.current.ended),
  }), [playAudioPromise]);

  // Reset refresh state and queue saved playback position whenever the track changes.
  useEffect(() => {
    retryCountRef.current = 0;
    failedAtRevisionRef.current = null;
    resumeAfterRefreshRef.current = false;
    wasPlayingRef.current = false;
    lastSavedAtRef.current = 0;
    if (track?.id) {
      const saved = readAudioProgress(track.id);
      pendingSeekRef.current = saved > 0 ? saved : null;
    } else {
      pendingSeekRef.current = null;
    }
  }, [track?.id, track?.audio]);

  // Persist playback position before leaving or switching away from the track.
  useEffect(() => {
    const onPageHide = () => saveCurrentProgress();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      saveCurrentProgress();
    };
  }, [saveCurrentProgress]);

  // Sleep timer countdown.
  useEffect(() => {
    if (sleepMode === "off" || sleepMode === "end") {
      sleepDeadlineRef.current = null;
      return;
    }
    const interval = window.setInterval(() => {
      const deadline = sleepDeadlineRef.current;
      if (!deadline) return;
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        sleepDeadlineRef.current = null;
        audioRef.current?.pause();
        setSleepMode("off");
        setSleepMinutesLeft(null);
        return;
      }
      setSleepMinutesLeft(Math.max(1, Math.ceil(remainingMs / 60_000)));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [sleepMode]);

  // Desktop keyboard shortcuts (ignored when typing or inside an open dialog).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!audioSrc || event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;

      const key = event.key.toLowerCase();
      if (event.key === " " && !target?.closest("button, a, [role='button']")) {
        event.preventDefault();
        togglePlay();
      } else if (key === "k") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowLeft" || key === "j") {
        event.preventDefault();
        seekBy(-15);
      } else if (event.key === "ArrowRight" || key === "l") {
        event.preventDefault();
        seekBy(15);
      } else if (key === "m") {
        event.preventDefault();
        toggleMute();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [audioSrc, seekBy, toggleMute, togglePlay]);

  // Update OS / lock-screen Media Session metadata.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    if (!trackId || !trackTitle) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      return;
    }
    const artwork: MediaImage[] = [];
    const cover = resolveStudyCover(trackCover).image;
    try {
      artwork.push({ src: new URL(cover, window.location.origin).href });
    } catch {}
    artwork.push(
      { src: new URL(withPwaVersion("/android-chrome-192x192.png"), window.location.origin).href, sizes: "192x192", type: "image/png" },
      { src: new URL(withPwaVersion("/android-chrome-512x512.png"), window.location.origin).href, sizes: "512x512", type: "image/png" },
    );
    navigator.mediaSession.metadata = new MediaMetadata({
      title: trackTitle,
      artist: queueTitle || trackCategory || "Chubukushi",
      album: "Chubukushi",
      artwork,
    });
  }, [trackId, trackTitle, trackCategory, trackCover, queueTitle]);

  // Wire OS / lock-screen Media Session controls.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    const register = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions in older browsers.
      }
    };

    register("play", () => { void playAudioPromise(); });
    register("pause", () => { audioRef.current?.pause(); });
    register("previoustrack", queueSize > 1 ? () => onStep(-1) : null);
    register("nexttrack", queueSize > 1 ? () => onStep(1) : null);
    register("seekbackward", (details) => { seekBy(-(details.seekOffset ?? 15)); });
    register("seekforward", (details) => { seekBy(details.seekOffset ?? 15); });
    register("seekto", (details) => {
      const audio = audioRef.current;
      if (!audio || typeof details.seekTime !== "number" || !Number.isFinite(details.seekTime)) return;
      const limit = Number.isFinite(audio.duration) ? audio.duration : details.seekTime;
      const target = Math.min(Math.max(0, details.seekTime), limit);
      seekAudio(audio, target);
      updateMedia({ currentTime: target });
      syncPositionState(audio);
      saveCurrentProgress(audio);
    });

    return () => {
      const actions: MediaSessionAction[] = ["play", "pause", "previoustrack", "nexttrack", "seekbackward", "seekforward", "seekto"];
      for (const action of actions) register(action, null);
    };
  }, [onStep, playAudioPromise, queueSize, saveCurrentProgress, seekBy, updateMedia]);

  function changeSpeed() {
    const idx = (PLAYBACK_SPEEDS as readonly number[]).indexOf(speed);
    const next = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    setSpeed(next);
    writePlaybackSpeed(next);
    const audio = audioRef.current;
    if (audio) {
      applyPlaybackRate(audio, next);
      syncPositionState(audio);
    }
  }

  function cycleSleepTimer() {
    const next = SLEEP_MODES[(SLEEP_MODES.indexOf(sleepMode) + 1) % SLEEP_MODES.length];
    setSleepMode(next);
    if (next === "off" || next === "end") {
      sleepDeadlineRef.current = null;
      setSleepMinutesLeft(null);
    } else {
      const minutes = Number(next);
      sleepDeadlineRef.current = Date.now() + minutes * 60_000;
      setSleepMinutesLeft(minutes);
    }
  }

  function commitScrub(value: number) {
    const audio = audioRef.current;
    setScrubValue(null);
    if (!audio || !audioSrc) return;
    const limit = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : value;
    const next = Math.min(Math.max(0, value), limit);
    seekAudio(audio, next);
    updateMedia({ currentTime: next });
    syncPositionState(audio);
    saveCurrentProgress(audio);
  }

  const duration = activeMedia.duration;
  const displayTime = scrubValue ?? activeMedia.currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (displayTime / duration) * 100)) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, Math.max(progressPercent, (activeMedia.buffered / duration) * 100)) : 0;
  const volumeDisplay = muted ? 0 : volume;
  const volumePercent = Math.round(volumeDisplay * 100);
  const sleepLabel = sleepMode === "off"
    ? "Timer"
    : sleepMode === "end"
      ? "Fim"
      : `${sleepMinutesLeft ?? Number(sleepMode)}m`;

  const progressStyle = {
    "--slider-progress": `${progressPercent}%`,
    "--slider-buffered": `${bufferedPercent}%`,
  } as CSSProperties;

  const volumeStyle = {
    "--slider-progress": `${volumePercent}%`,
  } as CSSProperties;

  return (
    <footer className={"player-bar" + (expanded ? " player-expanded" : "")} aria-label="Player de áudio">
      <span className="player-mini-progress" style={{ width: `${progressPercent}%` }} aria-hidden />
      <audio
        ref={audioRef}
        src={audioSrc}
        preload="metadata"
        onLoadedMetadata={(event) => {
          const audio = event.currentTarget;
          applyPlaybackRate(audio, speedRef.current);
          audio.volume = volume;
          audio.muted = muted;
          if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
            const target = Number.isFinite(audio.duration) && audio.duration > 1
              ? Math.min(pendingSeekRef.current, audio.duration - 1)
              : pendingSeekRef.current;
            seekAudio(audio, Math.max(0, target));
            pendingSeekRef.current = null;
          }
          updateMedia({
            duration: Number.isFinite(audio.duration) ? audio.duration : 0,
            currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
            buffered: readBufferedEnd(audio),
            buffering: false,
          });
          syncPositionState(audio);
          if (resumeAfterRefreshRef.current) {
            resumeAfterRefreshRef.current = false;
            void playAudioPromise();
          }
        }}
        onDurationChange={(event) => {
          const audio = event.currentTarget;
          if (Number.isFinite(audio.duration)) updateMedia({ duration: audio.duration });
        }}
        onProgress={(event) => {
          updateMedia({ buffered: readBufferedEnd(event.currentTarget) });
        }}
        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          const now = Date.now();
          if (scrubValue === null) {
            updateMedia({
              currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
              buffered: readBufferedEnd(audio),
            });
          }
          if (now - lastSavedAtRef.current >= 2000) {
            lastSavedAtRef.current = now;
            saveCurrentProgress(audio);
          }
        }}
        onLoadStart={() => {
          if (wasPlayingRef.current) updateMedia({ buffering: true });
        }}
        onWaiting={() => updateMedia({ buffering: true })}
        onCanPlay={() => updateMedia({ buffering: false })}
        onPlay={() => {
          updateMedia({ playing: true });
          onPlaying(true);
          syncPositionState(audioRef.current);
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "playing";
          }
        }}
        onPlaying={() => {
          wasPlayingRef.current = true;
          retryCountRef.current = 0;
          failedAtRevisionRef.current = null;
          updateMedia({ playing: true, buffering: false });
          onPlaying(true);
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "playing";
          }
        }}
        onPause={(event) => {
          wasPlayingRef.current = false;
          updateMedia({ playing: false, buffering: false });
          onPlaying(false);
          saveCurrentProgress(event.currentTarget);
          syncPositionState(event.currentTarget);
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "paused";
          }
        }}
        onSeeked={(event) => {
          saveCurrentProgress(event.currentTarget);
          syncPositionState(event.currentTarget);
        }}
        onEnded={() => {
          wasPlayingRef.current = false;
          updateMedia({ playing: false, buffering: false });
          if (track?.id) clearAudioProgress(track.id);
          onPlaying(false);
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "paused";
          }
          if (sleepModeRef.current === "end") {
            setSleepMode("off");
            setSleepMinutesLeft(null);
            return;
          }
          onStep(1, false);
        }}
        onError={(event) => handleMediaFailure(event)}
      />

      <div className="player-track flex min-w-0 items-center gap-3">
        <Link href={track ? studyLink(track) : "/#biblioteca"} className="now-cover" aria-label={track ? "Ler anotações de " + track.title : "Ir à biblioteca"}>
          <Cover study={track} variant="thumb" />
        </Link>
        <div className="min-w-0">
          <Link href={track ? studyLink(track) : "/#biblioteca"} className="block truncate text-xs font-extrabold hover:underline">
            {track?.title || "Selecione um resumo"}
          </Link>
          <span className="block truncate text-[11px] text-muted">
            {queueTitle || track?.category || "Seu player de estudos"}
          </span>
        </div>
      </div>

      <button
        type="button"
        className="player-toggle icon-button"
        aria-expanded={expanded}
        aria-controls="audio-controls"
        aria-label={expanded ? "Recolher player" : "Expandir player"}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
      </button>

      <div className="player-controls" id="audio-controls">
        <div className="player-main-row">
          <div className="player-transport" role="group" aria-label="Controles de reprodução">
            {queueSize > 1 && (
              <button type="button" className="player-btn player-skip" aria-label="Áudio anterior" onClick={() => onStep(-1)}>
                <SkipBack size={16} fill="currentColor" aria-hidden />
              </button>
            )}
            <button type="button" className="player-btn player-jump" aria-label="Voltar 15 segundos" title="Voltar 15s (←)" onClick={() => seekBy(-15)} disabled={!audioSrc}>
              <RotateCcw size={17} aria-hidden />
              <span>15</span>
            </button>
            <button
              type="button"
              className="player-play-btn"
              aria-label={activeMedia.playing ? "Pausar" : "Reproduzir"}
              onClick={togglePlay}
              disabled={!audioSrc}
            >
              {activeMedia.buffering
                ? <Loader2 size={18} className="player-spinner" aria-hidden />
                : activeMedia.playing
                  ? <Pause size={17} fill="currentColor" aria-hidden />
                  : <Play size={17} fill="currentColor" aria-hidden />}
            </button>
            <button type="button" className="player-btn player-jump" aria-label="Avançar 15 segundos" title="Avançar 15s (→)" onClick={() => seekBy(15)} disabled={!audioSrc}>
              <RotateCw size={17} aria-hidden />
              <span>15</span>
            </button>
            {queueSize > 1 && (
              <button type="button" className="player-btn player-skip" aria-label="Próximo áudio" onClick={() => onStep(1)}>
                <SkipForward size={16} fill="currentColor" aria-hidden />
              </button>
            )}
          </div>

          <div className="player-extras">
            <button
              type="button"
              className={"player-pill-btn" + (speed !== 1 ? " is-active" : "")}
              onClick={changeSpeed}
              aria-label={`Velocidade de reprodução, ${speedLabel}`}
              title="Alterar velocidade"
            >
              {speedLabel}
            </button>
            <button
              type="button"
              className={"player-pill-btn player-sleep" + (sleepMode !== "off" ? " is-active" : "")}
              onClick={cycleSleepTimer}
              aria-label={sleepMode === "off" ? "Ativar temporizador de pausa" : `Temporizador ativo: ${sleepLabel}`}
              title="Temporizador de pausa"
            >
              <Moon size={13} aria-hidden />
              <span>{sleepLabel}</span>
            </button>
            <div className="player-volume">
              <button
                type="button"
                className="player-btn"
                aria-label={muted || volume === 0 ? "Ativar som" : "Silenciar"}
                title={muted || volume === 0 ? "Ativar som (M)" : "Silenciar (M)"}
                onClick={toggleMute}
              >
                {muted || volume === 0 ? <VolumeX size={17} aria-hidden /> : <Volume2 size={17} aria-hidden />}
              </button>
              <input
                type="range"
                className="player-slider player-volume-slider"
                min={0}
                max={1}
                step={0.05}
                value={volumeDisplay}
                style={volumeStyle}
                aria-label="Volume"
                aria-valuetext={`${volumePercent}%`}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setMuted(next === 0);
                  setVolume(next);
                  if (next > 0) lastVolumeRef.current = next;
                }}
              />
            </div>
          </div>
        </div>

        <div className="player-progress-row">
          <span className="player-time" aria-hidden>{formatAudioTime(displayTime)}</span>
          <input
            type="range"
            className="player-slider"
            min={0}
            max={duration > 0 ? duration : 1}
            step={0.5}
            value={duration > 0 ? Math.min(displayTime, duration) : 0}
            disabled={!audioSrc || duration <= 0}
            style={progressStyle}
            aria-label="Posição no áudio"
            aria-valuetext={`${formatAudioTime(displayTime)} de ${formatAudioTime(duration)}`}
            onChange={(event) => setScrubValue(Number(event.target.value))}
            onPointerUp={(event) => commitScrub(Number(event.currentTarget.value))}
            onKeyUp={(event) => {
              if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
                commitScrub(Number(event.currentTarget.value));
              }
            }}
          />
          <button
            type="button"
            className="player-time player-time-toggle"
            onClick={() => setShowRemaining((prev) => !prev)}
            title={showRemaining ? "Mostrar duração total" : "Mostrar tempo restante"}
            aria-label={showRemaining ? "Mostrar duração total" : "Mostrar tempo restante"}
          >
            {showRemaining && duration > 0 ? `-${formatAudioTime(Math.max(0, duration - displayTime))}` : formatAudioTime(duration)}
          </button>
        </div>
      </div>
    </footer>
  );
}
