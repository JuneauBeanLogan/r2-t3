import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import type { StudioEvent } from "@r2-t3/shared";
import { mapOccurrence } from "./map.ts";
import { hasText, isOccurrence, isRecord } from "./types.ts";

export interface WebhookConfig {
  secret?: string;
  environmentId?: string;
}

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
  events?: StudioEvent[];
}

const MAX_SKEW_SEC = 5 * 60;

function header(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
}

// T3 accepts whsec_ followed by base64 of 24–64 bytes. Buffer.from alone
// silently accepts garbage or an empty key, so check the canonical encoding.
function decodeSecret(secret: string): Buffer | null {
  if (!secret.startsWith("whsec_")) return null;
  const encoded = secret.slice("whsec_".length);
  if (encoded.length < 32 || encoded.length > 88) return null;
  const key = Buffer.from(encoded, "base64");
  return key.length >= 24 && key.length <= 64 && key.toString("base64") === encoded ? key : null;
}

function signature(key: Buffer, id: string, timestamp: string, body: string): string {
  const mac = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return `v1,${mac}`;
}

export function signWebhook(secret: string, id: string, timestamp: string, body: string): string {
  const key = decodeSecret(secret);
  if (!key) throw new Error("invalid webhook secret");
  return signature(key, id, timestamp, body);
}

export function verifyWebhookSignature(
  secret: string,
  headers: IncomingHttpHeaders,
  rawBody: string,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  const key = decodeSecret(secret);
  const id = header(headers, "webhook-id");
  const timestamp = header(headers, "webhook-timestamp");
  const signed = header(headers, "webhook-signature");
  if (!key || !hasText(id) || !timestamp || !/^\d+$/.test(timestamp) || !signed) return false;
  const ts = Number(timestamp);
  if (!Number.isSafeInteger(ts) || !Number.isFinite(nowSec) || Math.abs(nowSec - ts) > MAX_SKEW_SEC) return false;
  const expected = Buffer.from(signature(key, id, timestamp, rawBody));
  // Rotation can send more than one v1 signature during the grace period.
  return signed.split(" ").some((candidate) => {
    const received = Buffer.from(candidate);
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

export function handleT3Webhook(input: {
  rawBody: string;
  headers: IncomingHttpHeaders;
  config: WebhookConfig;
}): WebhookResult {
  const { rawBody, headers, config } = input;
  if (!config.secret) return { status: 401, body: { error: "webhook secret is not configured" } };
  if (!verifyWebhookSignature(config.secret, headers, rawBody)) {
    return { status: 401, body: { error: "invalid webhook signature" } };
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody) as unknown;
  } catch {
    return { status: 400, body: { error: "invalid JSON" } };
  }

  if (isRecord(body)) {
    if (body.type === "verification" && hasText(body.challenge)) {
      return { status: 200, body: { challenge: body.challenge } };
    }
    if (body.type === "gap" || body.type === "terminated") {
      return { status: 200, body: { ok: true, control: body.type } };
    }
  }
  if (!isOccurrence(body)) return { status: 400, body: { error: "invalid T3 occurrence" } };

  // Only the bus knows whether publication succeeded. Its stable event IDs
  // deduplicate both a retry after a partial write and a matching poll result.
  const events = mapOccurrence(body, { environmentId: config.environmentId?.trim() || "local" });
  return { status: 200, body: { ok: true, mapped: events.length }, events };
}
