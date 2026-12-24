import type { Meta, StoryObj } from '@storybook/react';
import { Textarea } from './textarea';

const meta: Meta<typeof Textarea> = {
  title: 'Components/Textarea',
  component: Textarea,
  tags: ['autodocs'],
  args: {
    placeholder: 'Paste the job description here...',
    'aria-label': 'Job description',
  },
};

export default meta;
type Story = StoryObj<typeof Textarea>;

export const Default: Story = {};
export const Hover: Story = { args: { className: 'border-[var(--color-primary)]' } };
export const Focus: Story = {
  args: {
    className: 'border-[var(--color-focus-ring)] ring-2 ring-[var(--color-focus-ring)]/25',
  },
};
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Read-only content' } };
export const Loading: Story = { args: { disabled: true, defaultValue: 'Analyzing role...' } };
export const ErrorState: Story = {
  args: { error: 'Job description must be at least 50 characters.' },
};
