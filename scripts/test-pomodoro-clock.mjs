import { test } from "node:test";
import assert from "node:assert/strict";
import { remainingMilliseconds, displaySeconds } from "../src/features/pomodoro/pomodoro-clock.ts";

test("a delayed tick catches up against the deadline", () => {
  const deadline = 1000 + 25 * 60_000;
  assert.equal(displaySeconds(remainingMilliseconds(deadline, 1000 + 65_000)), 1435);
  assert.equal(remainingMilliseconds(deadline, deadline + 60_000), 0);
});

test("pause and resume retain partial-second progress", () => {
  const remaining = remainingMilliseconds(5000, 1750);
  assert.equal(remaining, 3250);
  const resumedDeadline = 10_000 + remaining;
  assert.equal(displaySeconds(remainingMilliseconds(resumedDeadline, 11_000)), 3);
  assert.equal(displaySeconds(remainingMilliseconds(resumedDeadline, 13_250)), 0);
});
