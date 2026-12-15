import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express, { type RequestHandler } from "express";
import type { AuthenticatedUser } from "../middleware/auth.js";
import { createSettingsRouter } from "./settings.js";

const actor: AuthenticatedUser = { id: "00000000-0000-4000-8000-000000000001", username: "admin", displayName: "Admin", baseTier: "normal", permissions: ["system.settings.write"] };
function auth(user?: AuthenticatedUser): RequestHandler { return (request, _response, next) => { request.authUser = user; next(); }; }

async function invoke(method: string, path: string, options: { user?: AuthenticatedUser; origin?: "same" | "cross"; body?: unknown } = {}) {
  const calls: string[] = [];
  const app = express(); app.use(express.json());
  app.use(createSettingsRouter({ authMiddleware: auth(options.user), service: { getAll: async () => [], update: async () => ({}) } as never, trustProxy: false }));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); listener.once("error", reject); });
  try {
    const { port } = server.address() as AddressInfo; const base = `http://127.0.0.1:${port}`;
    const response = await fetch(`${base}${path}`, { method, headers: { ...(options.origin ? { origin: options.origin === "same" ? base : "https://evil.example" } : {}), ...(options.body === undefined ? {} : { "content-type": "application/json" }) }, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
    return { status: response.status, body: await response.json().catch(() => undefined), calls };
  } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test("settings require authorization and scholarly endpoints are retired", async () => {
  assert.equal((await invoke("GET", "/api/settings")).status, 401);
  assert.equal((await invoke("GET", "/api/settings", { user: actor })).status, 200);
  assert.equal((await invoke("GET", "/api/settings/scholarly-sync", { user: actor })).status, 404);
});
