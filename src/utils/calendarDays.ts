const calendarIndex = (timestamp: number) => {
  const date = new Date(timestamp);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
};

/** Difference between local calendar dates, not elapsed 24-hour periods. */
export const calendarDaysUntil = (timestamp: number, now = Date.now()) => calendarIndex(timestamp) - calendarIndex(now);
