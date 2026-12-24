import { describe, expect, it } from 'vitest';
import { colors, motion, PACKAGE_NAME, radius, typography } from './index';

describe('@resumeai/ui tokens', () => {
  it('exports package name', () => {
    expect(PACKAGE_NAME).toBe('@resumeai/ui');
  });

  it('defines light and dark primary button contrast tokens', () => {
    expect(colors.light.bg).toBe('#F5F3EB');
    expect(colors.light.primaryButton).toBe('#164534');
    expect(colors.dark.bg).toBe('#101A16');
    expect(colors.dark.primaryButton).toBe('#D8B979');
  });

  it('defines required radius and motion scales', () => {
    expect(radius.sm).toBe('8px');
    expect(radius.md).toBe('12px');
    expect(radius.lg).toBe('16px');
    expect(radius.xl).toBe('22px');
    expect(motion.duration.fast).toBe(150);
    expect(motion.duration.base).toBe(200);
    expect(motion.duration.slow).toBe(250);
    expect(typography.fontFamily.sans).toContain('Inter');
  });
});
