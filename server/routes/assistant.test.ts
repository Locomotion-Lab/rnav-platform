import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { assistantCapabilitiesSchema, assistantEquipmentSchema, createAssistantRouter } from "./assistant.js";

test("assistant data follows member permissions and omits private asset fields", async () => {
  const router = createAssistantRouter((request, _response, next) => {
    const role = request.get("x-fixture-role");
    if (role) request.authUser = {
      id: "fixture", username: "fixture", displayName: "Fixture",
      baseTier: role === "admin" ? "super" : "normal",
      permissions: role === "alumni" ? ["console.access"] : ["console.access", "lab_assets.read"],
    };
    next();
  }, {
    async getSnapshot(actor) {
      assert.equal(actor?.canManage, false);
      return { assets: [{ code: "E1", name: { zh: "设备", en: "Equipment" }, manufacturer: "", model: "",
        manualUrl: "https://example.org/manual", tutorialUrl: "https://www.yuque.com/lab/guide", storageLocation: "A03", condition: "normal", currentPlatformCode: null, vendorSerial: "secret", borrowerContact: "secret" }] };
    },
  });
  const app = createApp({ routers: [router], health: { database: async () => true } });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const call = (path: string, role?: string, method = "GET") =>
      fetch(`http://127.0.0.1:${address.port}/api/v1/assistant/${path}`, { method, headers: role ? { "x-fixture-role": role } : {} });
    assert.equal((await call("equipment")).status, 401);
    assert.equal((await call("equipment", "alumni")).status, 403);
    const read = await (await call("equipment", "member")).json();
    assert.equal(assistantEquipmentSchema.parse(read).items[0].tutorialUrl, "https://www.yuque.com/lab/guide");
    assert.equal(assistantEquipmentSchema.parse(read).items[0].storageLocation, "A03");
    assert.doesNotMatch(JSON.stringify(read), /secret/);
    assert.deepEqual(assistantEquipmentSchema.parse(read).items.map((item) => item.code), ["E1"]);
    for (const [role, canRequestChanges] of [["member", false], ["admin", true]] as const) {
      const capabilities = assistantCapabilitiesSchema.parse(await (await call("capabilities", role)).json());
      assert.equal(capabilities.canRequestChanges, canRequestChanges);
      assert.equal(capabilities.writeToolsEnabled, false);
      assert.equal((await call("equipment", role, "POST")).status, 404);
    }

    const base = `http://127.0.0.1:${address.port}`;
    const noOriginChat = await fetch(`${base}/api/v1/assistant/chat`, {
      method: "POST",
      headers: { "x-fixture-role": "member", "content-type": "application/json" },
      body: JSON.stringify({ message: "设备在哪" }),
    });
    assert.equal(noOriginChat.status, 403);

    const chatRes = await fetch(`${base}/api/v1/assistant/chat`, {
      method: "POST",
      headers: { "x-fixture-role": "member", origin: base, "content-type": "application/json" },
      body: JSON.stringify({ message: "设备 E1" }),
    });
    assert.equal(chatRes.status, 200);
    const chatPayload = await chatRes.json() as { mode: string; sources: Array<{ kind: string }> };
    assert.equal(chatPayload.mode, "retrieval-only");
    assert.equal(chatPayload.sources.some((s) => s.kind === "equipment"), true);

    const yuqueRes = await call("yuque/search?q=camera", "member");
    assert.equal(yuqueRes.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
