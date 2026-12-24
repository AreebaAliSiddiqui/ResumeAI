import type { Meta, StoryObj } from '@storybook/react';
import { FilePlus2 } from 'lucide-react';
import { Button } from './button';
import { EmptyState } from './empty-state';

const meta: Meta<typeof EmptyState> = {
  title: 'Components/EmptyState',
  component: EmptyState,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof EmptyState>;

export const Default: Story = {
  args: {
    icon: <FilePlus2 className="h-6 w-6" />,
    title: 'No documents yet',
    description:
      'Upload your first resume and a target job description to generate a tailored draft.',
    action: <Button>Upload Document</Button>,
  },
};
