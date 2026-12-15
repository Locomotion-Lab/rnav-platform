import { Router, type RequestHandler } from "express";
import { ZodError, z } from "zod";
import { requireLogin } from "../middleware/auth.js";
import { requirePasswordChanged } from "../middleware/requirePasswordChanged.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { createRequireSameOrigin } from "../middleware/requireSameOrigin.js";
import { SettingsError, type SettingsService } from "../services/settings/settingsService.js";

const body = z.object({ value: z.unknown(), version: z.number().int().positive() }).strict();
export function createSettingsRouter({ authMiddleware, service, trustProxy }: {
  authMiddleware: RequestHandler;
  service: SettingsService;
  trustProxy: boolean;
}) {
  const router = Router();
  const sameOrigin = createRequireSameOrigin({ trustProxy });
  router.use("/api/settings", authMiddleware, requireLogin, requirePasswordChanged, requirePermission("system.settings.write"));

  const handle = (error: unknown, response: any, next: any) => {
    if (error instanceof ZodError) response.status(400).json({ code: "VALIDATION_ERROR", error: "Validation failed", issues: error.issues });
    else if (error instanceof SettingsError) response.status(error.status).json({ code: error.code, error: error.message });
    else next(error);
  };

  router.get("/api/settings", async (_request, response, next) => {
    try { response.json({ settings: await service.getAll() }); } catch (error) { handle(error, response, next); }
  });
  router.put("/api/settings/:key", sameOrigin, async (request, response, next) => {
    try {
      const parsed = body.parse(request.body);
      const key = Array.isArray(request.params.key) ? request.params.key[0] : request.params.key;
      response.json(await service.update(key, parsed.value, parsed.version, request.authUser!.id));
    } catch (error) { handle(error, response, next); }
  });
  return router;
}
