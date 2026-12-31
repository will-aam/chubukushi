const PROGRESS_KEY = "chubukushi:audio-progress";
const LAST_TRACK_KEY = "chubukushi:last-track";
const SPEED_KEY = "chubukushi:audio-speed";
const VOLUME_KEY = "chubukushi:audio-volume";
const MAX_ENTRIES = 100;

export const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;

type ProgressEntry = {
  time: number;
  updatedAt: number;
};

type ProgressMap = Record<string, ProgressEntry>;

function readProgressMap(): ProgressMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const map: ProgressMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (
        value &&
        typeof value === "object" &&
        "time" in value &&
        typeof value.time === "number" &&
        Number.isFinite(value.time) &&
        value.time > 0
      ) {
        const updatedAt = "updatedAt" in value && typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt)
          ? value.updatedAt
          : 0;
        map[key] = { time: value.time, updatedAt };
      }
    }
    return map;
  } catch {
    return {};
  }
}

function writeProgressMap(map: ProgressMap): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map);
    if (entries.length > MAX_ENTRIES) {
      entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
      const trimmed: ProgressMap = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
      window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function readAudioProgress(studyId: string): number {
  const entry = readProgressMap()[studyId];
  return entry && Number.isFinite(entry.time) && entry.time > 0 ? entry.time : 0;
}

export function writeAudioProgress(studyId: string, time: number): void {
  if (!studyId) return;
  const map = readProgressMap();
  if (!Number.isFinite(time) || time <= 0) {
    if (studyId in map) {
      delete map[studyId];
      writeProgressMap(map);
    }
    return;
  }
  map[studyId] = { time, updatedAt: Date.now() };
  writeProgressMap(map);
}

export function clearAudioProgress(studyId: string): void {
  if (!studyId) return;
  const map = readProgressMap();
  if (!(studyId in map)) return;
  delete map[studyId];
  writeProgressMap(map);
}

export function readLastTrackId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(LAST_TRACK_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function writeLastTrackId(studyId: string | undefined): void {
  if (typeof window === "undefined") return;
  try {
    if (!studyId) window.localStorage.removeItem(LAST_TRACK_KEY);
    else window.localStorage.setItem(LAST_TRACK_KEY, studyId);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function readPlaybackSpeed(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(SPEED_KEY);
    if (!raw) return 1;
    const parsed = Number(raw);
    return (PLAYBACK_SPEEDS as readonly number[]).includes(parsed) ? parsed : 1;
  } catch {
    return 1;
  }
}

export function writePlaybackSpeed(rate: number): void {
  if (typeof window === "undefined") return;
  try {
    if ((PLAYBACK_SPEEDS as readonly number[]).includes(rate)) {
      window.localStorage.setItem(SPEED_KEY, String(rate));
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function readPlaybackVolume(): number {
  if (typeof window === "undefined") return 0.8;
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    if (raw === null) return 0.8;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0.8;
    return Math.min(1, Math.max(0, parsed));
  } catch {
    return 0.8;
  }
}

export function writePlaybackVolume(volume: number): void {
  if (typeof window === "undefined") return;
  try {
    if (!Number.isFinite(volume)) return;
    window.localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}
