// Token-server REST client (CLAUDE.md §7).

import type { ConnectionInfo } from "./types";

const BASE_URL: string =
  (import.meta.env.VITE_TOKEN_SERVER_URL as string | undefined) ?? "http://localhost:8080";

export type SendChatOk = { ok: true; request_id: string };
export type SendChatErr = { error: string; retry_after_ms?: number; message?: string };

export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(`api error ${status}`);
  }
}

export async function fetchToken(username: string): Promise<ConnectionInfo> {
  const url = `${BASE_URL}/api/token?username=${encodeURIComponent(username)}`;
  const res = await fetch(url);
  if (!res.ok) throw new ApiError(res.status, await safeJson(res));
  return (await res.json()) as ConnectionInfo;
}

export async function sendChat(text: string, room?: string): Promise<SendChatOk> {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(room ? { text, room } : { text }),
  });
  const body = (await safeJson(res)) as unknown;
  if (!res.ok) throw new ApiError(res.status, body);
  return body as SendChatOk;
}

export type Health = {
  ok: boolean;
  ollama: { reachable: boolean; model: string };
  livekit: { reachable: boolean; url: string };
  whisper: { loaded: boolean; model: string; device: string };
  tts_backend: string;
  uptime_s: number;
};

export async function fetchHealth(): Promise<Health> {
  const res = await fetch(`${BASE_URL}/api/health`);
  if (!res.ok) throw new ApiError(res.status, await safeJson(res));
  return (await res.json()) as Health;
}

async function safeJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}
