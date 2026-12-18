/** How long a request's answer is kept for a phone that sends it again (`X-Request-Id`): a tap retried after a line
 *  that died is never done twice (owner, 2026-12-18). */
const ANSWERED_KEEP_MS = 60_000;
const ANSWERED_MAX = 200;

const answered = new Map<string, Promise<unknown>>();

/** The same request sent twice (the phone retrying a tap whose answer never arrived) runs once: the second gets the
 *  first's answer, waiting for it if it is still running. */
export function answerOnce<T>(rawId: unknown, run: () => Promise<T>): Promise<T> {
  const id = typeof rawId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(rawId) ? rawId : null;
  if (id === null) return run();
  const known = answered.get(id);
  if (known) return known as Promise<T>;
  const answer = run();
  if (answered.size >= ANSWERED_MAX) {
    const oldest = answered.keys().next().value;
    if (oldest !== undefined) answered.delete(oldest);
  }
  answered.set(id, answer);
  setTimeout(() => {
    if (answered.get(id) === answer) answered.delete(id);
  }, ANSWERED_KEEP_MS).unref();
  return answer;
}
