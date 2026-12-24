import type { Meta, StoryObj } from '@storybook/react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';

const meta: Meta = {
  title: 'Components/Tabs',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => (
    <Tabs defaultValue="tailored" className="max-w-md">
      <TabsList>
        <TabsTrigger value="original">Original</TabsTrigger>
        <TabsTrigger value="tailored">Tailored</TabsTrigger>
        <TabsTrigger value="disabled" disabled>
          Archive
        </TabsTrigger>
      </TabsList>
      <TabsContent value="original" className="text-sm text-[var(--color-text-secondary)]">
        Worked on improving API response times for the checkout service.
      </TabsContent>
      <TabsContent value="tailored" className="text-sm text-[var(--color-text)]">
        Reduced checkout API p95 latency by 38% via Redis caching and SQL query indexing.
      </TabsContent>
    </Tabs>
  ),
};
