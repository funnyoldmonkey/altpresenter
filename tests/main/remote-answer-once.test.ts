/**
 * A phone retries a tap whose answer never arrived (v1.0.27): the PC runs it once, whichever copy arrives, so a
 * retried «next slide» never moves two slides.
 */
import { expect, test, vi } from "vitest";
import { answerOnce } from "../../src/main/remote/answer-once";

test("the same request id runs once, the second waiting for the first's answer", async () => {
  const run = vi.fn(() => new Promise<string>((resolve) => setTimeout(() => resolve("moved"), 10)));
  const [first, second] = await Promise.all([answerOnce("abc123def456", run), answerOnce("abc123def456", run)]);
  expect([first, second]).toEqual(["moved", "moved"]);
  expect(run).toHaveBeenCalledTimes(1);
});

test("no id, or one that is not an id, always runs", async () => {
  const run = vi.fn(() => Promise.resolve(1));
  await answerOnce(undefined, run);
  await answerOnce(undefined, run);
  await answerOnce("short", run);
  await answerOnce("bad id with spaces!!", run);
  expect(run).toHaveBeenCalledTimes(4);
});
