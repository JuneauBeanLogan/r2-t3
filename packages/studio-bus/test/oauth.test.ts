import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { authorize } from "../src/oauth.ts";

// Act as the public T3 OAuth issuer. Only the local consent redirect is
// simulated. The real callback server, PKCE exchange and revocation run here.
async function issuer(scope = "orchestration:read", failRevoke = false, cancelDuringExchange = false) {
  const requests: string[] = [];
  let verifier = "";
  let resource = "";
  const authority = createServer(async (req, res) => {
    const route = req.url!;
    requests.push(route);
    let body = "";
    for await (const chunk of req.setEncoding("utf8")) body += chunk;
    const form = new URLSearchParams(body);
    res.setHeader("content-type", "application/json");
    if (route === "/.well-known/oauth-authorization-server") {
      res.end(JSON.stringify({
        issuer: origin,
        authorization_endpoint: origin + "/oauth/mcp/authorize",
        registration_endpoint: origin + "/oauth/mcp/register",
        token_endpoint: origin + "/oauth/mcp/token",
        revocation_endpoint: origin + "/oauth/mcp/revoke",
        code_challenge_methods_supported: ["S256"],
      }));
    } else if (route === "/oauth/mcp/register") {
      res.end(JSON.stringify({ client_id: "lab" }));
    } else if (route === "/oauth/mcp/token" && form.get("code") === "approved") {
      verifier = form.get("code_verifier")!;
      resource = form.get("resource")!;
      if (cancelDuringExchange) controller.abort();
      res.end(JSON.stringify({ access_token: "temporary-test-token", token_type: "Bearer", scope }));
    } else if (route === "/oauth/mcp/revoke" && form.get("token") === "temporary-test-token" && !failRevoke) {
      res.end();
    } else res.writeHead(400).end();
  });
  authority.listen(0, "127.0.0.1");
  await once(authority, "listening");
  const origin = `http://127.0.0.1:${(authority.address() as AddressInfo).port}`;
  const controller = new AbortController();
  onTestFinished(() => {
    controller.abort();
    authority.close();
    authority.closeAllConnections();
    vi.restoreAllMocks();
  });
  let open!: (url: string) => void;
  const url = new Promise<string>((resolve) => { open = resolve; });
  const session = authorize(origin + "/mcp", open, controller.signal);
  const entry = await Promise.race([url, session.then(() => { throw new Error("No sign-in URL"); })]);
  const start = await fetch(entry, { redirect: "manual" });
  const redirect = new URL(start.headers.get("location")!);
  expect(redirect.origin + redirect.pathname).toBe(origin + "/oauth/mcp/authorize");
  const params = redirect.searchParams;
  expect(params.get("scope")).toBe("orchestration:read");
  expect(params.get("code_challenge_method")).toBe("S256");
  const respond = async (overrides = {}) => {
    const query = new URLSearchParams({ iss: origin, state: params.get("state")!, code: "approved", ...overrides });
    const response = await fetch(params.get("redirect_uri") + "?" + query);
    expect(await response.text()).not.toContain("temporary-test-token");
    return response.status;
  };
  return { requests, session, respond, checkExchange() {
    expect(resource).toBe(origin + "/mcp");
    expect(createHash("sha256").update(verifier).digest("base64url")).toBe(params.get("code_challenge"));
  } };
}

describe("interactive T3 sign-in", () => {
  it("checks issuer and state before exchanging the code and revokes only the temporary grant", async () => {
    const fixture = await issuer();
    expect(await fixture.respond({ state: "other-session" })).toBe(400);
    expect(await fixture.respond({ iss: "https://other.invalid" })).toBe(400);
    expect(fixture.requests).not.toContain("/oauth/mcp/token");
    expect(await fixture.respond()).toBe(200);
    fixture.checkExchange();
    const session = await fixture.session;
    expect(session.token).toBe("temporary-test-token");
    await session.revoke();
    expect(fixture.requests.at(-1)).toBe("/oauth/mcp/revoke");
  });

  it.each([false, true])("rejects excess permissions and reports failed cleanup (revoke failure %s)", async (failure) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fixture = await issuer("orchestration:read orchestration:operate", failure);
    const failed = expect(fixture.session).rejects.toThrow("Read-only");
    expect(await fixture.respond()).toBe(403);
    await failed;
    expect(fixture.requests.at(-1)).toBe("/oauth/mcp/revoke");
    expect(warn).toHaveBeenCalledTimes(failure ? 1 : 0);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("temporary-test-token");
  });

  it("handles a declined sign-in without exchanging a code", async () => {
    const fixture = await issuer();
    const failed = expect(fixture.session).rejects.toThrow("cancelled");
    expect(await fixture.respond({ error: "access_denied", code: "" })).toBe(403);
    await failed;
    expect(fixture.requests).not.toContain("/oauth/mcp/token");
  });

  it("revokes a grant issued while the terminal is closing", async () => {
    const fixture = await issuer("orchestration:read", false, true);
    const failed = expect(fixture.session).rejects.toThrow("Read-only");
    expect(await fixture.respond()).toBe(403);
    await failed;
    expect(fixture.requests.slice(-2)).toEqual(["/oauth/mcp/token", "/oauth/mcp/revoke"]);
  });
});
