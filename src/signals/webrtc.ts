import type { WebRTCSignal } from "../types";

const GATHERING_LIMIT_MS = 1200;

export async function collectWebRTC(): Promise<WebRTCSignal | null> {
  if (typeof RTCPeerConnection === "undefined") return null;
  const connection = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
  const candidates: string[] = [];
  try {
    connection.createDataChannel("");
    const gathered = new Promise<void>((resolve) => {
      setTimeout(resolve, GATHERING_LIMIT_MS);
      connection.onicecandidate = ({ candidate }) => {
        if (candidate) candidates.push(candidate.candidate);
        else resolve();
      };
    });
    await connection.setLocalDescription(await connection.createOffer());
    await gathered;
  } finally {
    connection.close();
  }
  // "candidate:1 1 udp 1677729535 203.0.113.7 50000 typ srflx ..."
  const fields = candidates.filter(Boolean).map((candidate) => candidate.split(" "));
  return {
    candidateCount: candidates.length,
    candidateTypes: [...new Set(fields.map((field) => field[7]!))],
    publicAddresses: [...new Set(fields.filter((field) => field[7] === "srflx").map((field) => field[4]!))],
  };
}
