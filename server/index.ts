import "dotenv/config";
import { createServer } from "node:http";
import pg from "pg";
import { createAuthMiddleware, createPostgresAuthRepository } from "./middleware/auth.js";
import { createContractRouter } from "./routes/contract.js";
import { createAssistantRouter } from "./routes/assistant.js";
import { createAssistantService } from "./services/assistant/assistantService.js";
import { createLlmClient } from "./services/assistant/llmClient.js";
import { createYuqueClient } from "./services/assistant/yuqueClient.js";
import { createPublisherService } from "./services/public-site/publisher-service.js";
import { createPublicationsRouter } from "./routes/publications.js";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createAuthRouter } from "./routes/auth.js";
import { createConsoleRouter } from "./routes/console.js";
import { createConsoleDashboardService } from "./services/console-dashboard/consoleDashboardService.js";
import { createLabAssetsRouter } from "./routes/labAssets.js";
import { createPublicRouter } from "./routes/public.js";
import { createSiteAdminRouter } from "./routes/site-admin.js";
import { createLabAssetsService } from "./services/lab-assets/labAssetsService.js";
import { createPostgresPublicSiteRepository } from "./services/public-site/postgres-repository.js";
import { createPublicSiteService } from "./services/public-site/service.js";
import { createPostgresSiteAdminRepository } from "./services/site-admin/postgres-repository.js";
import { createSiteAdminService } from "./services/site-admin/service.js";
import { createAccountService } from "./services/account/accountService.js";
import { createProfileService } from "./services/account/profileService.js";
import { createProfileRouter } from "./routes/profile.js";
import { createUsersRouter } from "./routes/users.js";
import { createUserAdminService } from "./services/user-admin/userAdminService.js";
import { createStorage } from "./services/storage/provider.js";
import { createMediaService } from "./services/media/mediaService.js";
import { createMediaRouter } from "./routes/media.js";
import { createSettingsService } from "./services/settings/settingsService.js";
import { createSettingsRouter } from "./routes/settings.js";
import { createNotificationService } from "./services/notifications/notificationService.js";
import { createNotificationsRouter } from "./routes/notifications.js";

const env = loadEnv();
const pool = new pg.Pool({ connectionString: env.databaseUrl });
const authRepository = createPostgresAuthRepository(pool); const authMiddleware = createAuthMiddleware(authRepository);

const publicService = createPublicSiteService(createPostgresPublicSiteRepository(pool));
const siteAdminService = createSiteAdminService(createPostgresSiteAdminRepository(pool));
const profileService = createProfileService(pool);
const labAssets = createLabAssetsService(pool);
const assistantService = createAssistantService({
  assets: labAssets,
  publicSite: publicService,
  yuque: createYuqueClient({
    apiBaseUrl: env.yuqueApiBaseUrl,
    webBaseUrl: env.yuqueWebBaseUrl,
    token: env.yuqueToken,
    excludedPathPrefixes: env.yuqueExcludedPathPrefixes,
  }),
  llm: createLlmClient({
    provider: env.llmProvider,
    openAiCompatible: {
      baseUrl: env.llmBaseUrl,
      apiKey: env.llmApiKey,
      model: env.llmModel,
    },
    googleAiStudio: {
      apiKey: env.geminiApiKey,
      model: env.geminiModel,
    },
    vertexAi: {
      credentialsFile: env.vertexAiCredentialsFile,
      credentialsJson: env.vertexAiCredentialsJson,
      projectId: env.vertexAiProjectId,
      location: env.vertexAiLocation,
      model: env.vertexAiModel,
    },
  }),
  pool,
});
const app = createApp({
  gatewayToken: env.gatewayToken, writeEnabled:env.writeEnabled,
  health: { database: async () => { await pool.query("SELECT 1"); return true; } },
  routers: [
    createContractRouter(),
    createAssistantRouter(authMiddleware, labAssets, { assistant: assistantService, trustProxy: true }),
    createPublicationsRouter({authMiddleware,service:createPublisherService(pool,createStorage(env),{root:env.publicationRoot,signingKey:env.publicationSigningKey})}),
    createAuthRouter({ repository: authRepository, authMiddleware, cookieSecure: env.cookieSecure, accountService: createAccountService(pool), trustProxy: true }),
    createProfileRouter({ authMiddleware, service: profileService, trustProxy: true }),
    createUsersRouter({ authMiddleware, service: createUserAdminService(pool), profileService, trustProxy: true }),
    createMediaRouter({ authMiddleware, service: createMediaService(pool, createStorage(env)), trustProxy: true, maxBytes: env.mediaMaxUploadBytes, publicBaseUrl: env.cosPublicBaseUrl ?? `${env.publicBaseUrl}/media`, pathPrefix: env.cosPathPrefix }),
    createSettingsRouter({ authMiddleware, service: createSettingsService(pool), trustProxy: true }),
    createNotificationsRouter({ authMiddleware, service: createNotificationService(pool), trustProxy: true }),
    createConsoleRouter({ authMiddleware, dashboardService: createConsoleDashboardService(pool) }), createPublicRouter({ service: publicService }),
    createSiteAdminRouter({ authMiddleware, service: siteAdminService, trustProxy: true }),
    createLabAssetsRouter({ authMiddleware, service: labAssets, trustProxy: true }),
  ],
});
const server = createServer(app);
server.listen(env.port, env.host, () => console.log(`RNAV platform listening on http://${env.host}:${env.port}`));

async function shutdown() { server.close(); await pool.end(); process.exit(0); }
process.once("SIGINT", () => void shutdown()); process.once("SIGTERM", () => void shutdown());
