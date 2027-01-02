// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import * as React from 'react';
import { expect, it } from 'vitest';

import { render } from '@/test/render';
import { KeywordsInput } from './resume-review';

function Harness({ onKeywords }: { onKeywords: (k: string[]) => void }): React.ReactElement {
  const [keywords, setKeywords] = React.useState<string[]>([]);
  return (
    <KeywordsInput
      keywords={keywords}
      onChange={(next) => {
        setKeywords(next);
        onKeywords(next);
      }}
    />
  );
}

it('keeps commas and spaces while a list of skills is typed', () => {
  let latest: string[] = [];
  render(
    <Harness
      onKeywords={(next) => {
        latest = next;
      }}
    />,
  );
  const input = screen.getByLabelText<HTMLInputElement>('Skills in this group');
  const typed = 'React Native, SQL';
  for (let end = 1; end <= typed.length; end += 1) {
    // Appends to whatever the field shows, like real typing.
    fireEvent.change(input, { target: { value: input.value + (typed[end - 1] ?? '') } });
  }
  expect(input.value).toBe(typed);
  expect(latest).toEqual(['React Native', 'SQL']);
});
