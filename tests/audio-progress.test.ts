import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  clearAudioProgress,
  formatAudioTime,
  PLAYBACK_SPEEDS,
  readAudioProgress,
  readLastTrackId,
  readPlaybackSpeed,
  readPlaybackVolume,
  writeAudioProgress,
  writeLastTrackId,
  writePlaybackSpeed,
  writePlaybackVolume,
} from "../lib/audio-progress";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

describe("formatAudioTime", () => {
  it("formats seconds, minutes, hours, and invalid values cleanly", () => {
    assert.equal(formatAudioTime(0), "00:00");
    assert.equal(formatAudioTime(-12), "00:00");
    assert.equal(formatAudioTime(Number.NaN), "00:00");
    assert.equal(formatAudioTime(Number.POSITIVE_INFINITY), "00:00");
    assert.equal(formatAudioTime(45.9), "00:45");
    assert.equal(formatAudioTime(125), "02:05");
    assert.equal(formatAudioTime(3661), "1:01:01");
  });
});

describe("audio-progress storage", () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { localStorage },
    });
  });

  afterEach(() => {
    if (originalWindow) {
      Object.defineProperty(globalThis, "window", originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("persists and clears per-study playback progress and last track", () => {
    writeAudioProgress("study-1", 142.5);
    assert.equal(readAudioProgress("study-1"), 142.5);
    clearAudioProgress("study-1");
    assert.equal(readAudioProgress("study-1"), 0);

    writeLastTrackId("study-2");
    assert.equal(readLastTrackId(), "study-2");
    writeLastTrackId(undefined);
    assert.equal(readLastTrackId(), null);
  });

  it("persists valid playback speeds and clamps volume to [0, 1]", () => {
    assert.equal(readPlaybackSpeed(), 1);
    assert.ok((PLAYBACK_SPEEDS as readonly number[]).includes(1.75));
    writePlaybackSpeed(1.75);
    assert.equal(readPlaybackSpeed(), 1.75);
    writePlaybackSpeed(99);
    assert.equal(readPlaybackSpeed(), 1.75);

    assert.equal(readPlaybackVolume(), 0.8);
    writePlaybackVolume(0.35);
    assert.equal(readPlaybackVolume(), 0.35);
    writePlaybackVolume(5);
    assert.equal(readPlaybackVolume(), 1);
    writePlaybackVolume(-2);
    assert.equal(readPlaybackVolume(), 0);
  });
});
