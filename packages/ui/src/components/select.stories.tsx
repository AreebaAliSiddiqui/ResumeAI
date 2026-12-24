import type { Meta, StoryObj } from '@storybook/react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

const meta: Meta<typeof Select> = {
  title: 'Components/Select',
  component: Select,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof Select>;

export const Default: Story = {
  render: () => (
    <div className="w-64">
      <Select defaultValue="pdf">
        <SelectTrigger aria-label="Export format">
          <SelectValue placeholder="Choose format" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pdf">PDF Document</SelectItem>
          <SelectItem value="docx">Word Document (.docx)</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
};

export const Disabled: Story = {
  render: () => (
    <div className="w-64">
      <Select disabled defaultValue="pdf">
        <SelectTrigger aria-label="Export format">
          <SelectValue placeholder="Choose format" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pdf">PDF Document</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
};

export const ErrorState: Story = {
  render: () => (
    <div className="w-64">
      <Select>
        <SelectTrigger error aria-label="Export format">
          <SelectValue placeholder="Required selection" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pdf">PDF Document</SelectItem>
        </SelectContent>
      </Select>
      <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--color-danger)]">
        Please select a format.
      </p>
    </div>
  ),
};
