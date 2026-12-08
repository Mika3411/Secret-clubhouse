import { purgeExpiredData } from "./purge-expired-data.js";

export const DAILY_RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const RETENTION_STARTUP_DELAY_MS = 10 * 60 * 1000;

// La purge quotidienne tourne dans le service web lui-même : aucune ressource
// Cron séparée n'est nécessaire en production. Le verrou consultatif pris par
// purgeExpiredData empêche deux exécutions concurrentes, y compris si un Cron
// Render « secret-clubhouse-retention » est ajouté plus tard.
export function isInProcessRetentionEnabled(env = process.env) {
  const setting = String(env.RETENTION_IN_PROCESS ?? "").trim().toLowerCase();
  if (setting === "false" || setting === "0" || setting === "off") return false;
  if (setting === "true" || setting === "1" || setting === "on") return true;
  return env.NODE_ENV === "production";
}

export function startRetentionScheduler({
  pool,
  purge = purgeExpiredData,
  logger = console,
  intervalMs = DAILY_RETENTION_INTERVAL_MS,
  startupDelayMs = RETENTION_STARTUP_DELAY_MS,
  setTimer = setTimeout,
  setRepeat = setInterval,
  clearTimer = clearTimeout,
  clearRepeat = clearInterval,
  now = () => new Date(),
} = {}) {
  let running = null;

  const runOnce = () => {
    if (running) return running;
    running = (async () => {
      try {
        const result = await purge(pool, { now: now() });
        logger.log(JSON.stringify({ event: "retention.completed", source: "in-process", ...result }));
        if (result?.overduePrivacyRequests > 0) {
          logger.error(`${result.overduePrivacyRequests} demande(s) RGPD ont dépassé l’échéance d’un mois.`);
        }
        return result;
      } catch (error) {
        logger.error("La purge de conservation a échoué.", error);
        return null;
      }
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const startup = setTimer(runOnce, startupDelayMs);
  const daily = setRepeat(runOnce, intervalMs);
  startup?.unref?.();
  daily?.unref?.();

  return {
    runOnce,
    stop() {
      clearTimer(startup);
      clearRepeat(daily);
    },
  };
}
