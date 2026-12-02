import { randomBytes } from 'node:crypto';
import { AgentSessionCreateError, createAgentSessionFactory, registerBuiltinLocales, startServer } from '@tansr/serve';
import type { ServeAuthorizeTurnHook } from '@tansr/serve';
import { bearerOf, verifyToken } from './auth.js';
import { isLocalServiceRequest } from './local-request.js';
import type { StarterConfiguration } from './configuration.js';

export interface PlatformServeOptions {
  /**
   * Optional per-turn authorization hook (TUC, @tansr/serve >= 0.19.0).
   * When provided, control-plane bootstrap (/t1/config, /t1/heartbeat) continues
   * using the session token while every turn obtains a dedicated single-turn short
   * token via this hook; rejecting with TurnAuthorizationDeniedError halts the turn
   * before model execution and exposes pendingReplay for explicit replay/discard.
   */
  authorizeTurn?: ServeAuthorizeTurnHook;
}

/**
 * Diskless Serve starter (@tansr/serve >= 0.16.0 retired local directory session stores).
 * Sessions live in memory by default; attach an explicit terminal or cloud transactional
 * persistence backend (e.g. createPlatformServeArchiveHost) before promising cross-restart
 * recovery (including durable meta.pendingReplay hydration).
 */
export async function startPlatformServe(config: StarterConfiguration, options: PlatformServeOptions = {}) {
  registerBuiltinLocales();
  const build = config.status.configured ? createAgentSessionFactory({
    platform: {
      apiBaseUrl: config.apiBaseUrl,
      appId: config.appId,
      appKey: config.appKey,
      ttlSeconds: 3600,
      ...(options.authorizeTurn ? { authorizeTurn: options.authorizeTurn } : {}),
    },
    cwd: config.cwd,
  }) : undefined;
  return startServer({
    host: config.host, port: config.port, token: randomBytes(32).toString('hex'),
    version: 'tansr-serve-starter/0.2.0',
    createSession: { create() { throw new Error('Only the authenticated multi-session API is enabled.'); } },
    observability: { readinessProbes: [() => config.status.configured ? true : {
      ready: false, reason: `configuration_not_ready: ${config.status.missingConfig.join(', ')}`,
    }] },
    v2: {
      authenticate(req) {
        if (!isLocalServiceRequest(req)) return null;
        const token = bearerOf(req.headers.authorization);
        const endUserId = token ? verifyToken(config.secret, token) : null;
        return endUserId ? { endUserId } : null;
      },
      createSession: build?.factory ?? { create() {
        throw new AgentSessionCreateError('upstream_unavailable', `configuration_not_ready: ${config.status.missingConfig.join(', ')}`);
      } },
      ...(build?.storeReader ? { store: build.storeReader } : {}),
    },
  });
}
