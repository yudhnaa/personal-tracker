/** Remaining milliseconds are derived from the deadline, never from tick count. */
export function remainingMilliseconds(deadline: number, now: number): number {
  return Math.max(0, deadline - now);
}

export function displaySeconds(milliseconds: number): number {
  return Math.ceil(milliseconds / 1000);
}
