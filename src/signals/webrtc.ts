import type { WebRTCSignal } from "../types";

/** For the offer and the search together, and less than collect.ts gives a signal. On a busy computer the offer alone can take a second. */
const LIMIT_MS = 1200;

export async function collectWebRTC(): Promise<WebRTCSignal | null> {
  if (typeof RTCPeerConnection === "undefined") return null;
  const connection = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
  const candidates: string[] = [];
  let timedOut = false;
  try {
    connection.createDataChannel("");
    const gathered = new Promise<void>((resolve) => {
      connection.onicecandidate = ({ candidate }) => {
        if (candidate) candidates.push(candidate.candidate);
        else resolve();
      };
    });
    const search = connection.createOffer().then((offer) => connection.setLocalDescription(offer)).then(() => gathered);
    // A slow computer is not a browser without WebRTC, so then we report what came in so far, if only that it is there.
    await Promise.race([search, new Promise<void>((resolve) => setTimeout(() => { timedOut = true; resolve(); }, LIMIT_MS))]);
  } finally {
    connection.close();
  }
  // "candidate:1 1 udp 1677729535 203.0.113.7 50000 typ srflx ..."
  const fields = candidates.filter(Boolean).map((candidate) => candidate.split(" "));
  return {
    candidateCount: candidates.length,
    ...(timedOut ? { timedOut } : {}),
    candidateTypes: [...new Set(fields.map((field) => field[7]!))],
    publicAddresses: [...new Set(fields.filter((field) => field[7] === "srflx").map((field) => field[4]!))],
  };
}
