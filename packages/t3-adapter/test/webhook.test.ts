import { describe, expect, it } from "vitest";
import { mapOccurrence } from "../src/map.ts";
import { handleT3Webhook, signWebhook, verifyWebhookSignature } from "../src/webhook.ts";
import { request } from "./fixtures.ts";

const secret = "whsec_" + Buffer.alloc(24, 7).toString("base64");

function delivery(body: unknown, id = "msg_1", timestamp = String(Math.floor(Date.now() / 1000))) {
  const rawBody = JSON.stringify(body);
  return {
    rawBody,
    headers: {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": signWebhook(secret, id, timestamp, rawBody),
    },
    config: { secret },
  };
}

describe("signed T3 webhook deliveries", () => {
  it("echoes the challenge even on retries, including during secret rotation", () => {
    const input = delivery({ type: "verification", challenge: "nonce" });
    input.headers["webhook-signature"] = "v1,old " + input.headers["webhook-signature"];
    expect(handleT3Webhook(input)).toEqual({ status: 200, body: { challenge: "nonce" } });
    expect(handleT3Webhook(input)).toEqual({ status: 200, body: { challenge: "nonce" } });
  });

  it("maps a retried webhook to the same IDs as the poll, without acknowledging publication early", () => {
    const input = delivery({ ...request, eventId: "msg_1", cursor: "epoch.1" });
    expect(handleT3Webhook(input).events).toEqual(mapOccurrence(request));
    expect(handleT3Webhook(input).events).toEqual(mapOccurrence(request));
    const otherEnv = handleT3Webhook({ ...input, config: { secret, environmentId: "other" } });
    expect(otherEnv.events).not.toEqual(mapOccurrence(request));
  });

  it.each(["gap", "terminated"])("accepts %s as a control notice", (type) => {
    const result = handleT3Webhook(delivery({ type }));
    expect(result).toEqual({ status: 200, body: { ok: true, control: type } });
  });

  it("fails closed for missing, malformed and out-of-range secrets", () => {
    for (const invalid of [
      undefined, "bad", "whsec_", "whsec_" + "!".repeat(32), secret + "*",
      "whsec_" + Buffer.alloc(23).toString("base64"), "whsec_" + Buffer.alloc(65).toString("base64"),
    ]) {
      expect(handleT3Webhook({ ...delivery(request), config: { secret: invalid } }).status).toBe(401);
    }
  });

  it("checks the exact body, signature and timestamp before parsing", () => {
    const input = delivery(request);
    expect(handleT3Webhook({ ...input, rawBody: input.rawBody + " " }).status).toBe(401);
    const headers = { ...input.headers, "webhook-signature": "v1,bad" };
    expect(handleT3Webhook({ ...input, headers }).status).toBe(401);
    for (const ts of ["1699", "2301", "2e3", "2000.0"]) {
      const { headers, rawBody } = delivery(request, "msg_2", ts);
      expect(verifyWebhookSignature(secret, headers, rawBody, 2000)).toBe(false);
    }
    expect(handleT3Webhook(delivery({ ...request, name: "thread.run_settled" })).status).toBe(400);
  });
});
