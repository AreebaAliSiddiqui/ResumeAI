import type { Meta, StoryObj } from '@storybook/react';
import { FileDropzone } from './file-dropzone';

const meta: Meta<typeof FileDropzone> = {
  title: 'Components/FileDropzone',
  component: FileDropzone,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof FileDropzone>;

export const Default: Story = {};
export const Selected: Story = { args: { fileName: 'resume-software-engineer.pdf' } };
export const Loading: Story = { args: { loading: true } };
export const Disabled: Story = { args: { disabled: true } };
export const ErrorState: Story = {
  args: { error: 'Unsupported file type. Please upload a PDF or DOCX file.' },
};
