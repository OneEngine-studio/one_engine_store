import { describe, it, expect } from 'vitest';
import { clampSpeed, computeDiscountedPrice, computeEtaSeconds, tickDownloadItem } from './downloadMath';
import { DownloadItem } from '../types/store';

const baseItem = (overrides: Partial<DownloadItem> = {}): DownloadItem => ({
  gameId: 'g1',
  title: 'Test Game',
  coverImage: '',
  progress: 50,
  downloadedGb: 10,
  totalGb: 20,
  speedMbps: 64.8,
  diskSpeedMbps: 112.4,
  status: 'DOWNLOADING',
  etaSeconds: 100,
  ...overrides,
});

describe('computeDiscountedPrice', () => {
  it('returns 0 for FREE games', () => {
    expect(computeDiscountedPrice({ price: 'FREE' })).toBe(0);
  });

  it('returns the price unchanged without a discount', () => {
    expect(computeDiscountedPrice({ price: 29.99 })).toBe(29.99);
  });

  it('applies the discount percent and rounds to cents', () => {
    expect(computeDiscountedPrice({ price: 29.99, discountPercent: 20 })).toBe(23.99);
  });
});

describe('clampSpeed', () => {
  it('clamps below the 18 MB/s floor', () => {
    expect(clampSpeed(2)).toBe(18);
  });

  it('clamps above the 95 MB/s ceiling', () => {
    expect(clampSpeed(500)).toBe(95);
  });

  it('keeps in-range speeds, rounded to 0.1', () => {
    expect(clampSpeed(64.876)).toBe(64.9);
  });
});

describe('computeEtaSeconds', () => {
  it('converts remaining GB to seconds at the given speed', () => {
    expect(computeEtaSeconds(1, 64)).toBe(16); // 1024 MB / 64 MB/s
  });

  it('never divides by zero', () => {
    expect(computeEtaSeconds(1, 0)).toBe(1024);
  });
});

describe('tickDownloadItem', () => {
  it('does nothing for paused items', () => {
    const item = baseItem({ status: 'PAUSED' });
    expect(tickDownloadItem(item, 60, false)).toEqual(item);
  });

  it('does nothing when pause-all is active', () => {
    const item = baseItem();
    expect(tickDownloadItem(item, 60, true)).toEqual(item);
  });

  it('advances progress and recomputes ETA', () => {
    const next = tickDownloadItem(baseItem(), 64, false);
    expect(next.progress).toBe(50.5);
    expect(next.downloadedGb).toBeCloseTo(10.1, 1);
    expect(next.speedMbps).toBe(64);
    expect(next.etaSeconds).toBeGreaterThan(0);
  });

  it('completes at 100% and zeroes speeds', () => {
    const next = tickDownloadItem(baseItem({ progress: 99.9 }), 64, false);
    expect(next.status).toBe('COMPLETED');
    expect(next.progress).toBe(100);
    expect(next.downloadedGb).toBe(20);
    expect(next.speedMbps).toBe(0);
    expect(next.etaSeconds).toBe(0);
  });
});
