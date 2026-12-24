import type { Meta, StoryObj } from '@storybook/react';
import { ArrowRight } from 'lucide-react';
import { Button } from './button';

const meta: Meta<typeof Button> = {
  title: 'Components/Button',
  component: Button,
  tags: ['autodocs'],
  args: {
    children: 'Start Working Free',
    variant: 'primary',
    size: 'md',
  },
};

export default meta;
type Story = StoryObj<typeof Button>;

export const Default: Story = {};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <Button variant="primary">Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="success">Success</Button>
      <Button variant="warning">Warning</Button>
      <Button variant="destructive">Destructive</Button>
      <Button variant="link">
        Link <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  ),
};

export const Hover: Story = {
  args: {
    className: 'bg-[var(--color-primary-btn-hover)]',
    children: 'Hover State',
  },
};

export const Focus: Story = {
  args: {
    className: 'outline-2 outline-offset-2 outline-[var(--color-focus-ring)]',
    children: 'Focus State',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    children: 'Disabled',
  },
};

export const Loading: Story = {
  args: {
    loading: true,
    children: 'Tailoring...',
  },
};

export const ErrorState: Story = {
  args: {
    variant: 'destructive',
    children: 'Retry Upload',
  },
};
