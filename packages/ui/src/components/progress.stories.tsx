import type { Meta, StoryObj } from '@storybook/react';
import { Progress } from './progress';

const meta: Meta<typeof Progress> = {
  title: 'Components/Progress',
  component: Progress,
  tags: ['autodocs'],
  args: { value: 68, 'aria-label': 'Tailoring progress' },
};

export default meta;
type Story = StoryObj<typeof Progress>;

export const Variants: Story = {
  render: () => (
    <div className="max-w-md space-y-4">
      <Progress value={35} variant="default" aria-label="Default progress" />
      <Progress value={68} variant="success" aria-label="Success progress" />
      <Progress value={50} variant="gold" aria-label="Gold progress" />
      <Progress value={82} variant="warning" aria-label="Warning progress" />
      <Progress value={25} variant="danger" aria-label="Error progress" />
    </div>
  ),
};
