import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { validateMcpUrl } from "@r2-t3/t3-adapter";

// T3 is the authorization server as well as the resource server. Never send a
// code or token to a different issuer, a redirect, or a caller-supplied endpoint.
const READ_SCOPE = "orchestration:read";

async function request(url: string, signal: AbortSignal, body?: object) {
  const form = body instanceof URLSearchParams;
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    redirect: "error",
    headers: { "content-type": form ? "application/x-www-form-urlencoded" : "application/json" },
    body: form ? body : JSON.stringify(body),
  });
  if (!response.ok) throw new Error("T3 authorization request failed");
  return response;
}

function answer(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
  });
  res.end(message);
}

export function warnRevocationFailed() {
  console.warn("Could not revoke the temporary R2-T3 session. Revoke it in T3 Code → Sharing & access.");
}

export interface ReadSession {
  token: string;
  revoke: () => Promise<void>;
}

/** An interactive, in-memory T3 OAuth session. Approval only happens in T3. */
export async function authorize(
  mcpUrl: string,
  visit: (url: string) => void,
  signal = AbortSignal.timeout(5 * 60_000),
): Promise<ReadSession> {
  const resource = validateMcpUrl(mcpUrl);
  const issuer = resource.origin;
  const base = issuer + "/oauth/mcp";
  const discovery = await request(issuer + "/.well-known/oauth-authorization-server", signal);
  const metadata = await discovery.json();
  if (metadata.issuer !== issuer || metadata.authorization_endpoint !== base + "/authorize" ||
      metadata.registration_endpoint !== base + "/register" || metadata.token_endpoint !== base + "/token" ||
      metadata.revocation_endpoint !== base + "/revoke" || !metadata.code_challenge_methods_supported?.includes("S256")) {
    throw new Error("Unexpected T3 authorization server");
  }

  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const server = createServer();
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening", { signal });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Cannot start a local callback");
    const local = `http://127.0.0.1:${address.port}`;
    const callback = local + "/callback";
    const registration = await request(base + "/register", signal, {
      client_name: "R2-T3",
      redirect_uris: [callback],
      grant_types: ["authorization_code"],
      token_endpoint_auth_method: "none",
    });
    const clientId = (await registration.json()).client_id;
    if (typeof clientId !== "string" || !clientId) throw new Error("T3 client registration failed");
    const params = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: callback,
      state,
      resource: resource.href,
      scope: READ_SCOPE,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });

    async function exchange(code: string): Promise<ReadSession> {
      // Once T3 receives the code it may issue a grant even if the terminal
      // closes. Finish this bounded exchange so we can revoke on cancellation.
      const response = await request(base + "/token", AbortSignal.timeout(10_000), new URLSearchParams({
        grant_type: "authorization_code", code, redirect_uri: callback, client_id: clientId,
        code_verifier: verifier, resource: resource.href,
      }));
      const grant = await response.json();
      const token = grant.access_token;
      if (typeof token !== "string" || !token) throw new Error("Missing MCP token");
      const revoke = async () => {
        const revoked = await request(base + "/revoke", AbortSignal.timeout(5_000), new URLSearchParams({ token }));
        await revoked.body?.cancel();
      };
      // T3's approval page lets the user choose an access mode. The scope
      // requested in the URL alone does not guarantee a read-only grant.
      if (grant.scope !== READ_SCOPE || String(grant.token_type).toLowerCase() !== "bearer") {
        await revoke().catch(warnRevocationFailed);
        throw new Error("Expected a read-only MCP grant");
      }
      if (signal.aborted) {
        await revoke().catch(warnRevocationFailed);
        signal.throwIfAborted();
      }
      return { token, revoke };
    }

    return await new Promise<ReadSession>((resolve, reject) => {
      let exchanging = false;
      signal.addEventListener("abort", () => {
        if (!exchanging) reject(new Error("Sign-in expired"));
      }, { once: true });
      signal.throwIfAborted();
      server.on("request", (req, res) => {
        if (req.method !== "GET" || req.headers.host !== new URL(local).host) {
          return answer(res, 403, "Invalid sign-in request.");
        }
        if (req.url === "/") {
          res.writeHead(302, { location: base + "/authorize?" + params, "cache-control": "no-store" });
          res.end();
          return;
        }
        if (!req.url?.startsWith("/callback?")) return answer(res, 404, "Unknown path.");
        const query = new URLSearchParams(req.url.slice("/callback?".length));
        if (exchanging || query.get("iss") !== issuer || query.get("state") !== state) {
          return answer(res, 400, "Invalid sign-in callback.");
        }
        const code = query.get("code");
        if (!code || query.has("error")) {
          answer(res, 403, "Sign-in cancelled. No session was started.");
          reject(new Error("T3 sign-in cancelled"));
          return;
        }
        exchanging = true;
        void exchange(code).then(
          (session) => {
            answer(res, 200, "R2-T3 connected with read-only access. Return to your terminal to open the lab.");
            resolve(session);
          },
          () => {
            answer(res, 403, "No session started. Run pnpm dev:t3 again and choose Read only in T3 Code.");
            reject(new Error("Read-only sign-in failed"));
          },
        );
      });
      visit(local + "/");
    });
  } finally {
    server.close();
  }
}
