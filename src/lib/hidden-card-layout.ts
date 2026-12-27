import type { ResponsiveLayouts } from "react-grid-layout";

/** The grid omits hidden children from its layout change callback. Keep their stored geometry. */
export function preserveHiddenCardLayout(
  previous: ResponsiveLayouts,
  next: ResponsiveLayouts,
  hiddenIds: readonly string[],
): ResponsiveLayouts {
  const hidden = new Set(hiddenIds);
  return Object.fromEntries(Object.entries(next).map(([breakpoint, items]) => {
    if (!items) return [breakpoint, items];
    const visibleIds = new Set(items.map((item) => item.i));
    const hiddenItems = (previous[breakpoint] ?? []).filter((item) => hidden.has(item.i) && !visibleIds.has(item.i));
    return [breakpoint, [...items, ...hiddenItems]];
  }));
}
