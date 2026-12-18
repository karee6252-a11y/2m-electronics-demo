/** يحسب عداد الإشعارات غير المقروءة بدون السماح بالقيم السالبة. */
export function applyUnreadDelta(current: unknown, delta: unknown): number {
  const base = Number(current);
  const change = Number(delta);
  const safeBase = Number.isFinite(base) && base > 0 ? Math.round(base) : 0;
  const safeChange = Number.isFinite(change) ? Math.round(change) : 0;
  return Math.max(0, safeBase + safeChange);
}

export function unreadFromRecentDocs(readFlags: boolean[]): number {
  return readFlags.filter((isRead) => !isRead).length;
}
