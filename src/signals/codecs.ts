import type { CodecSignal } from "../types";
import { sha256 } from "../hash";

/** Alphabetical, because the hash covers them in this order. */
const MIME_TYPES = [
  "audio/aac",
  "audio/flac",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  'video/mp4; codecs="avc1.42E01E"',
  'video/mp4; codecs="hev1.1.6.L93.B0"',
  "video/ogg",
  'video/webm; codecs="av01.0.05M.08"',
  'video/webm; codecs="vp8"',
  'video/webm; codecs="vp9"',
];

/**
 * Not in Chromium: asking whether it can record HEVC stops the page for up to
 * 100 ms, and the answers hardly differ between its visitors.
 */
export async function collectCodecs(): Promise<CodecSignal | null> {
  if (/Chrome\//.test(navigator.userAgent)) return null;
  const video = document.createElement("video");
  const support = MIME_TYPES.map((type) => [
    type,
    video.canPlayType(type),
    globalThis.MediaSource?.isTypeSupported(type) ?? false,
    globalThis.MediaRecorder?.isTypeSupported(type) ?? false,
  ].join(":"));
  return { hash: await sha256(support.join("|")) };
}
