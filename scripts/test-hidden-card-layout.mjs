import { test } from "node:test";
import assert from "node:assert/strict";
import { preserveHiddenCardLayout } from "../src/lib/hidden-card-layout.ts";

test("hidden embeds retain geometry across grid changes", () => {
  const first = { i: "embed:first", x: 4, y: 12, w: 6, h: 18 };
  const second = { i: "embed:second", x: 0, y: 8, w: 4, h: 12 };
  const previous = { lg: [first, second], sm: [{ ...first, x: 0, w: 1 }] };
  const moved = { ...second, y: 0 };
  const result = preserveHiddenCardLayout(previous, { lg: [moved], sm: [] }, [first.i]);
  assert.deepEqual(result.lg, [moved, first]);
  assert.deepEqual(result.sm, previous.sm);
});

test("restored cards use the grid's current geometry and are not duplicated", () => {
  const old = { i: "embed:site", x: 4, y: 12, w: 6, h: 18 };
  const current = { ...old, x: 0, y: 0 };
  assert.deepEqual(preserveHiddenCardLayout({ lg: [old] }, { lg: [current] }, [old.i]), { lg: [current] });
});
