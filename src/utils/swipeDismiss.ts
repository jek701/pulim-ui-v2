/** Decide at release, rather than permanently committing while a finger moves. */
export const shouldDismissSheet = (distance: number, velocity: number): boolean => (
  velocity >= -0.11 && (distance >= 72 || (distance >= 12 && velocity > 0.11))
);
