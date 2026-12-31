"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import AudioPlayer, { RHAP_UI } from "react-h5-audio-player";
import { ChevronDown, ChevronUp, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import type { Study } from "../lib/types";
import { resolveStudyCover } from "../lib/cover-options";
import { withPwaVersion } from "../lib/pwa";
import { clearAudioProgress, readAudioProgress, writeAudioProgress } from "../lib/audio-progress";
import { Cover, studyLink } from "./cover";

const speeds = [1, 1.25, 1.5, 2, .75];

function applyPlaybackRate(audio: HTMLAudioElement, rate: number) {
  audio.playbackRate = rate;
  audio.defaultPlaybackRate = rate;
}

function seekAudio(audio: HTMLAudioElement, time: number) {
  audio.currentTime = time;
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
  player: RefObject<AudioPlayer | null>;
  track?: Study;
  queueSize: number;
  queueTitle?: string;
  onPlaying: (playing: boolean) => void;
  onStep: (direction: number, wrap?: boolean) => void;
  onError: () => void;
}) {
  const [speed, setSpeed] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const trackKey = `${track?.id ?? ""}:${track?.audio ?? ""}`;
  const [refreshState, setRefreshState] = useState({ key: "", revision: 0 });
  const audioRevision = refreshState.key === trackKey ? refreshState.revision : 0;
  const pendingSeekRef = useRef<number | null>(null);
  const resumeAfterRefreshRef = useRef(false);
  const retryCountRef = useRef(0);
  const failedAtRevisionRef = useRef<number | null>(null);
  const wasPlayingRef = useRef(false);
  const speedRef = useRef(speed);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const speedLabel = speed.toLocaleString("pt-BR") + "×";
  const audioSrc = track?.audio
    ? (audioRevision > 0 ? `${track.audio}${track.audio.includes("?") ? "&" : "?"}r=${audioRevision}` : track.audio)
    : undefined;

  const saveCurrentProgress = useCallback((audio?: HTMLAudioElement | null) => {
    const id = track?.id;
    const element = audio ?? player.current?.audio.current;
    if (!id || !element) return;
    if (Number.isFinite(element.duration) && element.duration > 2 && element.currentTime >= element.duration - 2) {
      clearAudioProgress(id);
    } else if (Number.isFinite(element.currentTime) && element.currentTime > 0) {
      writeAudioProgress(id, element.currentTime);
    }
  }, [player, track?.id]);

  // Reset refresh state and queue saved playback position whenever the track changes.
  useEffect(() => {
    retryCountRef.current = 0;
    failedAtRevisionRef.current = null;
    resumeAfterRefreshRef.current = false;
    wasPlayingRef.current = false;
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

  // Update OS / lock-screen Media Session metadata.
  const trackId = track?.id;
  const trackTitle = track?.title;
  const trackCategory = track?.category;
  const trackCover = track?.cover;
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    if (!trackId || !trackTitle) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      return;
    }
    const artwork: MediaImage[] = [];
    const cover = resolveStudyCover(trackCover).image;
    if (cover) {
      try {
        artwork.push({ src: new URL(cover, window.location.origin).href });
      } catch {}
    }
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

    register("play", () => {
      player.current?.playAudioPromise();
    });
    register("pause", () => {
      player.current?.audio.current?.pause();
    });
    register("previoustrack", queueSize > 1 ? () => onStep(-1) : null);
    register("nexttrack", queueSize > 1 ? () => onStep(1) : null);
    register("seekbackward", (details) => {
      const audio = player.current?.audio.current;
      if (!audio) return;
      const offset = details.seekOffset ?? 15;
      seekAudio(audio, Math.max(0, audio.currentTime - offset));
      syncPositionState(audio);
      saveCurrentProgress(audio);
    });
    register("seekforward", (details) => {
      const audio = player.current?.audio.current;
      if (!audio) return;
      const offset = details.seekOffset ?? 15;
      const limit = Number.isFinite(audio.duration) ? audio.duration : audio.currentTime + offset;
      seekAudio(audio, Math.min(limit, audio.currentTime + offset));
      syncPositionState(audio);
      saveCurrentProgress(audio);
    });
    register("seekto", (details) => {
      const audio = player.current?.audio.current;
      if (!audio || typeof details.seekTime !== "number" || !Number.isFinite(details.seekTime)) return;
      const limit = Number.isFinite(audio.duration) ? audio.duration : details.seekTime;
      seekAudio(audio, Math.min(Math.max(0, details.seekTime), limit));
      syncPositionState(audio);
      saveCurrentProgress(audio);
    });

    return () => {
      const actions: MediaSessionAction[] = ["play", "pause", "previoustrack", "nexttrack", "seekbackward", "seekforward", "seekto"];
      for (const action of actions) register(action, null);
    };
  }, [queueSize, onStep, player, saveCurrentProgress]);

  function changeSpeed() {
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    const audio = player.current?.audio.current;
    if (audio) {
      applyPlaybackRate(audio, next);
      syncPositionState(audio);
    }
  }

  function handleMediaFailure(err?: unknown, shouldResume = false) {
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "NotAllowedError")) {
      return;
    }
    if (!track?.audio) return;
    if (failedAtRevisionRef.current === audioRevision) return;

    if (track.audio.startsWith("/arquivos/") && retryCountRef.current < 1) {
      failedAtRevisionRef.current = audioRevision;
      retryCountRef.current += 1;
      const audio = player.current?.audio.current;
      const current = audio && Number.isFinite(audio.currentTime) && audio.currentTime > 0
        ? audio.currentTime
        : readAudioProgress(track.id);
      pendingSeekRef.current = current > 0 ? current : null;
      resumeAfterRefreshRef.current = shouldResume || wasPlayingRef.current;
      setRefreshState((prev) => ({ key: trackKey, revision: prev.key === trackKey ? prev.revision + 1 : 1 }));
      return;
    }

    wasPlayingRef.current = false;
    onPlaying(false);
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "paused";
    }
    onError();
  }

  return (
    <footer className={"player-bar" + (expanded ? " player-expanded" : "")} aria-label="Player de áudio">
      <div className="player-track flex min-w-0 items-center gap-3">
        <Link href={track ? studyLink(track) : "/#biblioteca"} className="now-cover" aria-label={track ? "Ler anotações de " + track.title : "Ir à biblioteca"}><Cover study={track} variant="thumb" /></Link>
        <div className="min-w-0">
          <Link href={track ? studyLink(track) : "/#biblioteca"} className="block truncate text-xs font-extrabold hover:underline">{track?.title || "Selecione um resumo"}</Link>
          <span className="block truncate text-[11px] text-muted">{queueTitle || track?.category || "Seu player de estudos"}</span>
        </div>
      </div>
      <button type="button" className="player-toggle icon-button" aria-expanded={expanded} aria-controls="audio-controls"
        aria-label={expanded ? "Recolher player" : "Expandir player"} onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown size={21} /> : <ChevronUp size={21} />}
      </button>
      <div className="player-controls" id="audio-controls">
        <AudioPlayer ref={player} src={audioSrc} preload="metadata" volume={0.8} listenInterval={2000}
          autoPlayAfterSrcChange={false} showJumpControls={false} showSkipControls={queueSize > 1}
          layout="stacked-reverse" customAdditionalControls={[]} showDownloadProgress={false}
          customVolumeControls={[
            <button type="button" key="speed" onClick={changeSpeed} className="speed" aria-label={"Velocidade de reprodução, " + speedLabel} title="Alterar velocidade">{speedLabel}</button>,
            RHAP_UI.VOLUME,
          ]}
          customIcons={{
            play: <Play size={17} fill="currentColor" />, pause: <Pause size={17} fill="currentColor" />,
            previous: <SkipBack size={17} fill="currentColor" />, next: <SkipForward size={17} fill="currentColor" />,
            volume: <Volume2 size={18} />, volumeMute: <VolumeX size={18} />,
          }}
          i18nAriaLabels={{ player: "Controles de áudio", progressControl: "Posição no áudio", volumeControl: "Volume",
            play: "Reproduzir", pause: "Pausar", previous: "Áudio anterior", next: "Próximo áudio", volume: "Silenciar", volumeMute: "Ativar som" }}
          onLoadedMetaData={() => {
            const audio = player.current?.audio.current;
            if (!audio) return;
            applyPlaybackRate(audio, speedRef.current);
            if (pendingSeekRef.current !== null && pendingSeekRef.current > 0) {
              const target = Number.isFinite(audio.duration) && audio.duration > 1
                ? Math.min(pendingSeekRef.current, audio.duration - 1)
                : pendingSeekRef.current;
              seekAudio(audio, Math.max(0, target));
              pendingSeekRef.current = null;
            }
            syncPositionState(audio);
            if (resumeAfterRefreshRef.current) {
              resumeAfterRefreshRef.current = false;
              player.current?.playAudioPromise();
            }
          }}
          onPlay={() => {
            onPlaying(true);
            syncPositionState(player.current?.audio.current);
            if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
              navigator.mediaSession.playbackState = "playing";
            }
          }}
          onPlaying={() => {
            wasPlayingRef.current = true;
            retryCountRef.current = 0;
            failedAtRevisionRef.current = null;
            onPlaying(true);
            if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
              navigator.mediaSession.playbackState = "playing";
            }
          }}
          onPause={() => {
            wasPlayingRef.current = false;
            onPlaying(false);
            const audio = player.current?.audio.current;
            saveCurrentProgress(audio);
            syncPositionState(audio);
            if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
              navigator.mediaSession.playbackState = "paused";
            }
          }}
          onListen={() => saveCurrentProgress()}
          onSeeked={() => {
            const audio = player.current?.audio.current;
            saveCurrentProgress(audio);
            syncPositionState(audio);
          }}
          onEnded={() => {
            wasPlayingRef.current = false;
            if (track?.id) clearAudioProgress(track.id);
            onPlaying(false);
            if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
              navigator.mediaSession.playbackState = "paused";
            }
            onStep(1, false);
          }}
          onClickPrevious={() => onStep(-1)} onClickNext={() => onStep(1)}
          onError={(event) => handleMediaFailure(event)}
          onPlayError={(err) => handleMediaFailure(err, true)}
        />
      </div>
    </footer>
  );
}
