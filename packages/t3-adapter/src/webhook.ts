import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import type { StudioEvent } from "@r2-t3/shared";
import { mapUnknownMilestone } from "./map.ts";

export interface WebhookConfig {
  secret?: string;
  environmentId?: string;
}

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
  events?: StudioEvent[];
}

const seen = new Set<string>();
const MAX_SKEW_SEC = 5 * 60;

function header(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function decodeSecret(secret: string): Buffer | null {
  if (!secret.startsWith("whsec_")) return null;
  try {
    return Buffer.from(secret.slice("whsec_".length), "base64");
  } catch {
    return null;
  }
}

export function signWebhook(secret: string, id: string, timestamp: string, body: string): string {
  const key = decodeSecret(secret);
  if (!key) throw new Error("invalid webhook secret");
  const mac = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return `v1,${mac}`;
}

export function verifyWebhookSignature(
  secret: string,
  headers: IncomingHttpHeaders,
  rawBody: string,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  const id = header(headers, "webhook-id");
  const timestamp = header(headers, "webhook-timestamp");
  const signature = header(headers, "webhook-signature");
  if (!id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > MAX_SKEW_SEC) return false;
  const expected = signWebhook(secret, id, timestamp, rawBody);
  const candidates = signature.split(" ");
  return candidates.some((candidate) => {
    const a = Buffer.from(candidate);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

export function handleT3Webhook(input: {
  rawBody: string;
  headers: IncomingHttpHeaders;
  config: WebhookConfig;
}): WebhookResult {
  const { rawBody, headers, config } = input;
  if (!config.secret) {
    return { status: 401, body: { error: "webhook secret is not configured" } };
  }
  if (!verifyWebhookSignature(config.secret, headers, rawBody)) {
    return { status: 401, body: { error: "invalid webhook signature" } };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    return { status: 400, body: { error: "invalid JSON" } };
  }

  if (!parsed || typeof parsed !== "object") {
    return { status: 400, body: { error: "invalid payload" } };
  }

  const body = parsed as Record<string, unknown>;
  const webhookId = header(headers, "webhook-id");
  if (webhookId) {
    if (seen.has(webhookId)) return { status: 200, body: { ok: true, duplicate: true } };
    seen.add(webhookId);
    if (seen.size > 2000) {
      const first = seen.values().next().value;
      if (first) seen.delete(first);
    }
  }

  if (body.type === "verification" && typeof body.challenge === "string") {
    return { status: 200, body: { challenge: body.challenge } };
  }

  if (body.type === "gap" || body.type === "terminated") {
    return { status: 200, body: { ok: true, control: body.type } };
  }

  const events = mapUnknownMilestone(body, { environmentId: config.environmentId ?? "local" });
  return { status: 200, body: { ok: true, mapped: events.length }, events };
}
