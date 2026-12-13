import type { Logger } from "pino";

/**
 * Run `tick` forever with a delay chosen after each run. Errors are logged
 * and never kill the loop. Resolves when `signal` aborts.
 */
export async function runLoop(
  name: string,
  log: Logger,
  tick: () => Promise<void>,
  delayMs: () => number,
  signal: AbortSignal,
): Promise<void> {
  log.info({ loop: name }, "loop started");
  while (!signal.aborted) {
    const started = Date.now();
    try {
      await tick();
    } catch (err) {
      log.error({ loop: name, err }, "loop tick failed");
    }
    const wait = Math.max(0, delayMs() - (Date.now() - started));
    await sleep(wait, signal);
  }
  log.info({ loop: name }, "loop stopped");
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    }, { once: true });
  });
}

/** AbortController wired to SIGTERM/SIGINT (Render sends SIGTERM on deploy). */
export function shutdownSignal(log: Logger): AbortSignal {
  const ac = new AbortController();
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    process.once(sig, () => {
      log.info({ sig }, "shutting down");
      ac.abort();
    });
  }
  return ac.signal;
}
