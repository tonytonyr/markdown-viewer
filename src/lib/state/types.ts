export type NodeType = "dir" | "file";

export interface TreeNode {
  name: string;
  path: string;
  kind: NodeType;
  children: TreeNode[];
}

export type ViewMode = "preview" | "split";

export type Theme = "light" | "dark";