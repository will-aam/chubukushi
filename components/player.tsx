"use client";

import { useState } from "react";
import type { RefObject } from "react";
import AudioPlayer, { RHAP_UI } from "react-h5-audio-player";
import { ChevronDown, ChevronUp, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import type { Study } from "../lib/types";
import { Cover, studyLink } from "./cover";

const speeds = [1, 1.25, 1.5, 2, .75];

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
  const speedLabel = speed.toLocaleString("pt-BR") + "×";
  function changeSpeed() {
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    const audio = player.current?.audio.current;
    if (audio) audio.playbackRate = audio.defaultPlaybackRate = next;
  }

  return (
    <footer className={"player-bar" + (expanded ? " player-expanded" : "")} aria-label="Player de áudio">
      <div className="player-track flex min-w-0 items-center gap-3">
        <a href={track ? studyLink(track) : "#biblioteca"} className="now-cover" aria-label={track ? "Ler anotações de " + track.title : "Ir à biblioteca"}><Cover study={track} /></a>
        <div className="min-w-0">
          <a href={track ? studyLink(track) : "#biblioteca"} className="block truncate text-xs font-extrabold hover:underline">{track?.title || "Selecione um resumo"}</a>
          <span className="block truncate text-[11px] text-muted">{queueTitle || track?.category || "Seu player de estudos"}</span>
        </div>
      </div>
      <button type="button" className="player-toggle icon-button" aria-expanded={expanded} aria-controls="audio-controls"
        aria-label={expanded ? "Recolher player" : "Expandir player"} onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown size={21} /> : <ChevronUp size={21} />}
      </button>
      <div className="player-controls" id="audio-controls">
        <AudioPlayer ref={player} src={track?.audio || undefined} preload="metadata" volume={0.8}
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
          onPlay={() => onPlaying(true)} onPause={() => onPlaying(false)}
          onEnded={() => { onPlaying(false); onStep(1, false); }}
          onClickPrevious={() => onStep(-1)} onClickNext={() => onStep(1)}
          onPlayError={onError}
        />
      </div>
    </footer>
  );
}
