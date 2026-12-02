import { DownloadItem, Game } from '../types/store';

/** Final price after discount; FREE games cost 0. */
export const computeDiscountedPrice = (game: Pick<Game, 'price' | 'discountPercent'>): number => {
  if (typeof game.price !== 'number') return 0;
  return game.discountPercent ? +(game.price * (1 - game.discountPercent / 100)).toFixed(2) : game.price;
};

/** Clamp simulated bandwidth jitter into a realistic speed window. */
export const clampSpeed = (rawSpeed: number): number => Math.max(18, Math.min(95, +rawSpeed.toFixed(1)));

/** Seconds remaining for a download given remaining GB and speed in MB/s. */
export const computeEtaSeconds = (remainingGb: number, speedMbps: number): number =>
  Math.round((remainingGb * 1024) / (speedMbps || 1));

export const DOWNLOAD_PROGRESS_INCREMENT = 0.5;

/**
 * Advance a single download item one tick.
 * Returns the item unchanged when not actively downloading.
 */
export const tickDownloadItem = (item: DownloadItem, currentSpeed: number, isPausedAll: boolean): DownloadItem => {
  if (item.status !== 'DOWNLOADING' || isPausedAll) return item;

  const diskSpeed = +(currentSpeed * 1.72).toFixed(1);
  const nextProgress = Math.min(100, +(item.progress + DOWNLOAD_PROGRESS_INCREMENT).toFixed(1));
  const nextDownloadedGb = +((nextProgress / 100) * item.totalGb).toFixed(1);

  if (nextProgress >= 100) {
    return {
      ...item,
      progress: 100,
      downloadedGb: item.totalGb,
      speedMbps: 0,
      diskSpeedMbps: 0,
      status: 'COMPLETED',
      etaSeconds: 0,
    };
  }

  return {
    ...item,
    progress: nextProgress,
    downloadedGb: nextDownloadedGb,
    speedMbps: currentSpeed,
    diskSpeedMbps: diskSpeed,
    etaSeconds: computeEtaSeconds(item.totalGb - nextDownloadedGb, currentSpeed),
  };
};
