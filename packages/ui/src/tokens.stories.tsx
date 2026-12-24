import type { Meta, StoryObj } from '@storybook/react';
import { colors, radius } from './tokens';

const meta: Meta = {
  title: 'Foundations/Design Tokens',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const PaletteAndType: Story = {
  render: () => (
    <div className="space-y-8 p-4">
      <section>
        <h2 className="text-xl font-bold text-[var(--color-text)]">Light &amp; Dark Tokens</h2>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          Use the theme switcher in the toolbar to inspect dark mode.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {Object.entries(colors.light).map(([name, hex]) => (
            <div
              key={name}
              className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]"
            >
              <div className="h-12" style={{ backgroundColor: hex }} />
              <div className="p-2">
                <p className="text-xs font-semibold text-[var(--color-text)]">{name}</p>
                <p className="font-mono text-[11px] text-[var(--color-text-secondary)]">{hex}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-xl font-bold text-[var(--color-text)]">Radius Scale</h2>
        <div className="mt-4 flex flex-wrap gap-4">
          {Object.entries(radius).map(([name, value]) => (
            <div
              key={name}
              className="flex h-16 w-24 items-center justify-center border border-[var(--color-border-strong)] bg-[var(--color-surface)] text-xs font-medium text-[var(--color-text)]"
              style={{ borderRadius: value }}
            >
              {name}: {value}
            </div>
          ))}
        </div>
      </section>
    </div>
  ),
};
