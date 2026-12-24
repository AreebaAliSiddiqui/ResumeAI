import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './button';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from './sheet';

const meta: Meta = {
  title: 'Components/Sheet',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Open Drawer</Button>
      </SheetTrigger>
      <SheetContent side="left">
        <SheetTitle className="text-lg font-semibold">Navigation</SheetTitle>
        <SheetDescription className="mt-1 text-sm text-[var(--color-text-secondary)]">
          Responsive drawer menu used on compact viewports.
        </SheetDescription>
      </SheetContent>
    </Sheet>
  ),
};
