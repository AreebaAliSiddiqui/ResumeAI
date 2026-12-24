import type { Meta, StoryObj } from '@storybook/react';
import { Search } from 'lucide-react';
import { Input } from './input';

const meta: Meta<typeof Input> = {
  title: 'Components/Input',
  component: Input,
  tags: ['autodocs'],
  args: {
    placeholder: 'Search documents...',
    'aria-label': 'Search documents',
  },
};

export default meta;
type Story = StoryObj<typeof Input>;

export const Default: Story = {
  args: { leadingIcon: <Search className="h-4 w-4" /> },
};

export const Hover: Story = {
  args: {
    leadingIcon: <Search className="h-4 w-4" />,
    className: 'border-[var(--color-primary)]',
  },
};

export const Focus: Story = {
  args: {
    leadingIcon: <Search className="h-4 w-4" />,
    className: 'border-[var(--color-focus-ring)] ring-2 ring-[var(--color-focus-ring)]/25',
  },
};

export const Disabled: Story = {
  args: { disabled: true, defaultValue: 'Disabled value' },
};

export const Loading: Story = {
  args: {
    readOnly: true,
    'aria-busy': true,
    defaultValue: 'Validating...',
    trailingElement: (
      <span className="text-xs font-medium text-[var(--color-text-secondary)]">Checking...</span>
    ),
  },
};

export const ErrorState: Story = {
  args: {
    defaultValue: 'invalid-email',
    error: 'Please enter a valid email address.',
  },
};
