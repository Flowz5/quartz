import type { VaultEntry } from "./api";

export interface TreeNode {
  name: string;
  path: string;
  dir: boolean;
  children: TreeNode[];
}

const collator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

const displayName = (segment: string, dir: boolean) => (dir ? segment : segment.replace(/\.md$/i, ""));

/** Arborescence : dossiers puis notes, tri naturel insensible à la casse et aux accents. */
export function buildTree(entries: VaultEntry[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", dir: true, children: [] };
  const dirs = new Map<string, TreeNode>([["", root]]);

  function dirNode(path: string): TreeNode {
    const existing = dirs.get(path);
    if (existing) return existing;
    const cut = path.lastIndexOf("/");
    const parent = dirNode(cut < 0 ? "" : path.slice(0, cut));
    const node: TreeNode = { name: path.slice(cut + 1), path, dir: true, children: [] };
    parent.children.push(node);
    dirs.set(path, node);
    return node;
  }

  for (const e of entries) {
    if (e.dir) {
      dirNode(e.path);
      continue;
    }
    const cut = e.path.lastIndexOf("/");
    const parent = dirNode(cut < 0 ? "" : e.path.slice(0, cut));
    parent.children.push({ name: displayName(e.path.slice(cut + 1), false), path: e.path, dir: false, children: [] });
  }

  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => Number(b.dir) - Number(a.dir) || collator.compare(a.name, b.name));
    for (const n of nodes) sort(n.children);
  };
  sort(root.children);
  return root.children;
}
