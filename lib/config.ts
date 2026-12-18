export interface RuntimeConfig {
  showSystemLog: boolean;
  deleteHoldTimeMs: number;
  showTrackBitrate: boolean;
}

export function getRuntimeConfig(): RuntimeConfig {
  const rawHoldTime =
    process.env.DELETE_HOLD_TIME_MS ??
    process.env.NEXT_PUBLIC_DELETE_HOLD_TIME_MS;
  const parsedHoldTime = rawHoldTime ? parseInt(rawHoldTime, 10) : 500;

  return {
    showSystemLog:
      (process.env.SHOW_SYSTEM_LOG ?? process.env.NEXT_PUBLIC_SHOW_SYSTEM_LOG) ===
      "true",
    deleteHoldTimeMs: Number.isNaN(parsedHoldTime) ? 500 : parsedHoldTime,
    showTrackBitrate:
      (process.env.SHOW_TRACK_BITRATE ??
        process.env.NEXT_PUBLIC_SHOW_TRACK_BITRATE) === "true",
  };
}
