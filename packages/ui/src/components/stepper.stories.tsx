import type { Meta, StoryObj } from '@storybook/react';
import { Stepper } from './stepper';

const meta: Meta<typeof Stepper> = {
  title: 'Components/Stepper',
  component: Stepper,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof Stepper>;

export const Default: Story = {
  args: {
    steps: [
      { id: 'upload', label: 'Upload', description: 'Resume received', status: 'complete' },
      { id: 'tailor', label: 'Tailor', description: 'Matching key skills', status: 'current' },
      { id: 'download', label: 'Download', description: 'PDF & DOCX', status: 'upcoming' },
    ],
  },
};

export const ErrorState: Story = {
  args: {
    steps: [
      { id: 'upload', label: 'Upload', status: 'complete' },
      { id: 'tailor', label: 'Tailor', description: 'Could not read file', status: 'error' },
      { id: 'download', label: 'Download', status: 'upcoming' },
    ],
  },
};
