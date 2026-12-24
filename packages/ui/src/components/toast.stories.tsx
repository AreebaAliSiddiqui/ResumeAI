import type { Meta, StoryObj } from '@storybook/react';
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from './toast';

const meta: Meta = {
  title: 'Components/Toast',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Variants: Story = {
  render: () => (
    <ToastProvider swipeDirection="right">
      <div className="flex max-w-sm flex-col gap-3">
        <Toast open variant="default">
          <div>
            <ToastTitle>Draft saved</ToastTitle>
            <ToastDescription>Your changes were stored locally.</ToastDescription>
          </div>
          <ToastClose />
        </Toast>
        <Toast open variant="success">
          <div>
            <ToastTitle>Tailoring complete</ToastTitle>
            <ToastDescription>PDF and DOCX exports are ready.</ToastDescription>
          </div>
          <ToastClose />
        </Toast>
        <Toast open variant="warning">
          <div>
            <ToastTitle>Sample data shown</ToastTitle>
            <ToastDescription>Connect an account to save real history.</ToastDescription>
          </div>
          <ToastClose />
        </Toast>
        <Toast open variant="danger">
          <div>
            <ToastTitle>Upload failed</ToastTitle>
            <ToastDescription>File exceeds the 10 MB limit.</ToastDescription>
          </div>
          <ToastClose />
        </Toast>
      </div>
      <ToastViewport />
    </ToastProvider>
  ),
};
