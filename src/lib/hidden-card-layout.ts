import type { Layout, ResponsiveLayouts } from "react-grid-layout";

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

/**
 * Pass only visible items to GridLayout so hiding or restoring a card changes propsLayout
 * and forces react-grid-layout to re-read the card's stored geometry instead of falling back to 1x1.
 */
export function filterVisibleLayout(items: Layout, visibleIds: ReadonlySet<string>): Layout {
  return items.filter((item) => visibleIds.has(item.i));
}
