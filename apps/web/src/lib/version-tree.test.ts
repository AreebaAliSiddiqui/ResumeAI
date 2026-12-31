import { describe, expect, it } from 'vitest';

import { buildTree, readComparison, type TreeNode } from './version-tree';

function node(id: string, parent: string | null = null, version = 1): TreeNode {
  return {
    id,
    title: id,
    version,
    updated_at: '2026-06-01T10:00:00Z',
    parent_id: parent,
    parent_version: null,
    tailored_for: null,
  };
}

describe('buildTree', () => {
  it('nests branches under the resume they came from', () => {
    const tree = buildTree([
      node('grandchild', 'child'),
      node('child', 'm1'),
      node('m1'),
      node('m2'),
    ]);
    expect(tree.map((item) => item.id)).toEqual(['m1', 'm2']);
    expect(tree[0]?.branches[0]?.branches[0]?.id).toBe('grandchild');
  });

  it('keeps a branch visible when its parent is missing', () => {
    expect(buildTree([node('a', 'gone')]).map((item) => item.id)).toEqual(['a']);
    expect(buildTree([])).toEqual([]);
  });
});

describe('readComparison', () => {
  const nodes = [node('m', null, 5), node('b', 'm', 3)];
  const read = (query: string) => readComparison(new URLSearchParams(query), nodes);

  it('compares a branch with its parent by default', () => {
    const expected = { base: { id: 'm', version: 5 }, target: { id: 'b', version: 3 } };
    expect(read('')).toEqual(expected);
    expect(read('target=b')).toEqual(expected);
  });

  it('compares a master with its previous version', () => {
    expect(read('target=m')).toEqual({
      base: { id: 'm', version: 4 },
      target: { id: 'm', version: 5 },
    });
  });

  it('ignores unknown resumes and malformed versions', () => {
    expect(read('base=x&target=b&target_version=-1')?.target.version).toBe(3);
    expect(read('base=m&base_version=2&target=b&target_version=1')).toEqual({
      base: { id: 'm', version: 2 },
      target: { id: 'b', version: 1 },
    });
    expect(readComparison(new URLSearchParams(), [])).toBeNull();
  });
});
