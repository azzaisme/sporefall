/**
 * Chunk 19 (tall framing, High pushed further, Ultra preset): Ultra is an opt-in preset above
 * High — selectable, persisted, never the default — and every preset keeps its invariants.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, QUALITY_LEVELS, sanitizeSettings } from '../../src/app/SettingsStore';
import { QUALITY_PROFILES } from '../../src/scene/RenderQuality';
import { detailForQuality } from '../../src/art/Detail';

describe('chunk 19 Ultra preset', () => {
  it('is selectable and persisted, but never the default', () => {
    expect(QUALITY_LEVELS).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(DEFAULT_SETTINGS.quality).toBe('medium');
    expect(sanitizeSettings({ values: { quality: 'ultra' } }).quality).toBe('ultra');
    expect(sanitizeSettings({}).quality).toBe('medium');
    expect(QUALITY_PROFILES.ultra.level).toBe('ultra');
  });

  it('Ultra is at least as rich as High on every axis', () => {
    const h = QUALITY_PROFILES.high, u = QUALITY_PROFILES.ultra;
    expect(u.pixelRatioCap).toBeGreaterThanOrEqual(h.pixelRatioCap);
    expect(u.renderScale).toBeGreaterThanOrEqual(h.renderScale);
    expect(u.shadows.resolution * u.shadows.cascades).toBeGreaterThanOrEqual(h.shadows.resolution * h.shadows.cascades);
    expect(u.shadows.distance).toBeGreaterThanOrEqual(h.shadows.distance);
    expect(u.shaderDetail).toBeGreaterThanOrEqual(h.shaderDetail);
    expect(u.fxBudget).toBeGreaterThanOrEqual(h.fxBudget);
    expect(u.ssao).toBe(true);
    expect(['high', 'ultra']).toContain(detailForQuality('ultra'));
  });
});
