export const formats = {
  dateTime: {
    utcShortDate: {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    },
    utcLongDate: {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    },
    utcTime: {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "UTC",
    },
    localDateTime: {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    },
  },
  number: {
    compactInteger: {
      maximumFractionDigits: 0,
    },
  },
} as const;
