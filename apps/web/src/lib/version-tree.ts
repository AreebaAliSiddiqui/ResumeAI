import { requestJson } from './resumes-api';

export interface TreeNode {
  id: string;
  title: string;
  version: number;
  updated_at: string;
  /** Null for a master resume. */
  parent_id: string | null;
  parent_version: number | null;
  tailored_for: string | null;
}

export interface TreeBranch extends TreeNode {
  branches: TreeBranch[];
}

export interface VersionRef {
  resume_id: string;
  title: string;
  version: number;
  created_at: string;
}

export type LineStatus = 'added' | 'removed' | 'changed' | 'unchanged';

export interface DiffLine {
  /** Empty for a bullet. */
  label: string;
  bullet_id: string | null;
  status: LineStatus;
  before: string | null;
  after: string | null;
  segments: { op: 'equal' | 'insert' | 'delete'; text: string }[];
  promotion: {
    state: 'replace' | 'add' | 'same' | 'no_entry';
    master_text: string | null;
  } | null;
}

export interface DiffEntry {
  title: string;
  status: LineStatus;
  reordered: boolean;
  lines: DiffLine[];
}

export interface DiffSection {
  key: string;
  title: string;
  change_count: number;
  reordered: boolean;
  entries: DiffEntry[];
}

export interface VersionComparison {
  base: VersionRef;
  target: VersionRef;
  /** Null when the target is a master resume itself. */
  master: VersionRef | null;
  change_count: number;
  sections: DiffSection[];
}

export interface VersionChoice {
  id: string;
  version: number;
}

/** Nests every tailored resume under the one it came from. */
export function buildTree(nodes: TreeNode[]): TreeBranch[] {
  const byId = new Map(nodes.map((node) => [node.id, { ...node, branches: [] as TreeBranch[] }]));
  const masters: TreeBranch[] = [];
  for (const node of byId.values()) {
    const parent = node.parent_id === null ? undefined : byId.get(node.parent_id);
    (parent?.branches ?? masters).push(node);
  }
  return masters;
}

function parseVersion(value: string | null): number | null {
  return value !== null && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}

/** Reads one side of the comparison from the address. Without a version it is the latest. */
function readChoice(params: URLSearchParams, side: 'base' | 'target', nodes: TreeNode[]) {
  const node = nodes.find((item) => item.id === params.get(side));
  if (!node) return null;
  const version = parseVersion(params.get(`${side}_version`));
  return { id: node.id, version: version ?? node.version };
}

/** The two versions to compare. By default a branch is compared with its parent. */
export function readComparison(
  params: URLSearchParams,
  nodes: TreeNode[],
): { base: VersionChoice; target: VersionChoice } | null {
  const firstBranch = nodes.find((node) => node.parent_id !== null);
  const fallback = firstBranch ?? nodes[0];
  if (!fallback) return null;
  const target = readChoice(params, 'target', nodes) ?? {
    id: fallback.id,
    version: fallback.version,
  };
  const targetNode = nodes.find((node) => node.id === target.id);
  const parent = nodes.find((node) => node.id === targetNode?.parent_id);
  const base =
    readChoice(params, 'base', nodes) ??
    (parent
      ? { id: parent.id, version: parent.version }
      : { id: target.id, version: Math.max(1, target.version - 1) });
  return { base, target };
}

export function getVersionTree(): Promise<TreeNode[]> {
  return requestJson<TreeNode[]>('/version-tree');
}

export function compareVersions(
  base: VersionChoice,
  target: VersionChoice,
): Promise<VersionComparison> {
  const query = new URLSearchParams({
    base_id: base.id,
    base_version: String(base.version),
    target_id: target.id,
    target_version: String(target.version),
  });
  return requestJson<VersionComparison>(`/version-tree/compare?${query.toString()}`);
}

export function promoteBullet(
  source: VersionChoice,
  bulletId: string,
  masterVersion: number,
): Promise<{ master: VersionRef }> {
  return requestJson('/version-tree/promotions', {
    method: 'POST',
    body: {
      resume_id: source.id,
      version: source.version,
      bullet_id: bulletId,
      master_version: masterVersion,
    },
  });
}
