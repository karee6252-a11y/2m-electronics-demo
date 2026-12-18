import "server-only";

/**
 * ملاحظات خفيفة لمعرفة أي مسار يستهلك قراءات أكثر.
 * لا تُسجّل بيانات عملاء أو رموز دخول.
 */

type EndpointStat = {
  hits: number;
  estimatedReads: number;
  quotaErrors: number;
  lastMs: number;
  maxMs: number;
};

const stats = new Map<string, EndpointStat>();

export function noteEndpoint(path: string, estimatedReads: number, durationMs: number, quota = false): void {
  const key = path.slice(0, 120);
  const current = stats.get(key) ?? { hits: 0, estimatedReads: 0, quotaErrors: 0, lastMs: 0, maxMs: 0 };
  current.hits += 1;
  current.estimatedReads += Math.max(0, estimatedReads);
  if (quota) current.quotaErrors += 1;
  current.lastMs = durationMs;
  current.maxMs = Math.max(current.maxMs, durationMs);
  stats.set(key, current);
}

export function snapshotEndpointStats(): Array<{ path: string } & EndpointStat> {
  return [...stats.entries()]
    .map(([path, value]) => ({ path, ...value }))
    .sort((a, b) => b.estimatedReads - a.estimatedReads)
    .slice(0, 40);
}

export function withReadEstimate<T>(
  path: string,
  estimatedReads: number,
  work: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  return work()
    .then((result) => {
      noteEndpoint(path, estimatedReads, Date.now() - started, false);
      return result;
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      const quota = /resource_exhausted|quota/i.test(message);
      noteEndpoint(path, estimatedReads, Date.now() - started, quota);
      throw error;
    });
}
