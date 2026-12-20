import { Router, type RequestHandler } from "express";
import { z, ZodError } from "zod";
import { requireLogin } from "../middleware/auth.js";
import { requirePasswordChanged } from "../middleware/requirePasswordChanged.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { createRequireSameOrigin } from "../middleware/requireSameOrigin.js";
import { createAssistantService, type AssistantService } from "../services/assistant/assistantService.js";
import { createDeepSeekClient } from "../services/assistant/llmClient.js";
import { createYuqueClient } from "../services/assistant/yuqueClient.js";
import type { createLabAssetsService } from "../services/lab-assets/labAssetsService.js";
import { assetSchema } from "../services/lab-assets/schemas.js";

const equipmentItem = z.object(assetSchema.shape).pick({
  manualUrl: true, tutorialUrl: true, storageLocation: true,
  code: true, name: true, manufacturer: true, model: true, condition: true, currentPlatformCode: true,
});
export const assistantEquipmentSchema = z.object({ items: z.array(equipmentItem) });

export const assistantCapabilitiesSchema = z.object({
  sources: z.array(z.object({
    id: z.enum(["equipment", "yuque", "remote-use"]),
    status: z.enum(["available", "forbidden", "unconfigured"]),
    href: z.string().optional(),
  })),
  model: z.object({
    provider: z.literal("deepseek"),
    configured: z.boolean(),
    model: z.string(),
  }).optional(),
  canRequestChanges: z.boolean(),
  writeToolsEnabled: z.literal(false),
});

export const assistantChatRequestSchema = z.object({
  message: z.string().trim().min(1, "请输入问题").max(2_000),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(4_000),
  }).strict()).max(12).default([]),
}).strict();

const yuqueSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(15).default(6),
}).strict();

type RouterOptions = {
  assistant?: AssistantService;
  trustProxy?: boolean;
};

export function createAssistantRouter(
  auth: RequestHandler,
  assets: Pick<ReturnType<typeof createLabAssetsService>, "getSnapshot">,
  options: RouterOptions = {},
) {
  const router = Router();
  const sameOrigin = createRequireSameOrigin({ trustProxy: options.trustProxy ?? false });
  const assistant = options.assistant ?? createAssistantService({
    assets,
    yuque: createYuqueClient({ apiBaseUrl: "https://liesmars-motion.yuque.com/api/v2", webBaseUrl: "https://liesmars-motion.yuque.com" }),
    llm: createDeepSeekClient({}),
  });

  router.use("/api/assistant", auth, requireLogin, requirePasswordChanged, requirePermission("console.access"));

  router.get("/api/assistant/capabilities", (request, response) => {
    const user = request.authUser!;
    response.set("Cache-Control", "no-store").json(
      assistant.getCapabilities(user) satisfies z.infer<typeof assistantCapabilitiesSchema>,
    );
  });

  router.get("/api/assistant/equipment", async (request, response) => {
    const user = request.authUser!;
    if (!user.permissions.some((permission) => permission === "lab_assets.read" || permission === "lab_assets.write")) {
      response.status(403).json({ error: "Permission denied" });
      return;
    }
    const { assets: items } = await assets.getSnapshot({ id: user.id, canManage: false });
    response.set("Cache-Control", "no-store").json({
      items: items.map(({ manualUrl, tutorialUrl, storageLocation, code, name, manufacturer, model, condition, currentPlatformCode }: z.infer<typeof equipmentItem>) => ({
        manualUrl, tutorialUrl, storageLocation, code, name, manufacturer, model, condition, currentPlatformCode,
      })),
    });
  });

  router.get("/api/assistant/yuque/search", async (request, response, next) => {
    try {
      const query = yuqueSearchQuerySchema.parse(request.query);
      const result = await assistant.searchYuqueDocs(query.q, query.limit);
      response.set("Cache-Control", "no-store").json(result);
    } catch (error) {
      if (error instanceof ZodError) {
        response.status(400).json({ error: "Validation failed", issues: error.issues });
        return;
      }
      next(error);
    }
  });

  router.post("/api/assistant/chat", sameOrigin, async (request, response, next) => {
    try {
      const body = assistantChatRequestSchema.parse(request.body);
      const user = request.authUser!;
      const stream = request.get("accept") === "application/x-ndjson";
      const controller = new AbortController();
      response.on("close", () => controller.abort());
      if (stream) {
        response.set({ "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" });
        response.flushHeaders();
      }
      const result = await assistant.chat({
        signal: controller.signal,
        onToken: stream ? (token) => { response.write(JSON.stringify({ token }) + "\n"); } : undefined,
        message: body.message,
        history: body.history,
        actor: { id: user.id, displayName: user.displayName, permissions: user.permissions },
      });
      if (stream) response.end(JSON.stringify({ result }) + "\n");
      else response.set("Cache-Control", "no-store").json(result);
    } catch (error) {
      if (response.headersSent) { response.end(); return; }
      if (error instanceof ZodError) {
        response.status(400).json({ error: "Validation failed", issues: error.issues });
        return;
      }
      next(error);
    }
  });
  return router;
}
