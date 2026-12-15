import { invoke } from "@tauri-apps/api/core";

export type Change = "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflict";

export interface GitBranch {
  name: string;
  current: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
}

export interface GitCommit {
  hash: string;
  short: string;
  subject: string;
  author: string;
  /** ISO 8601. */
  date: string;
}

/** État Git d'un projet (lecture seule). `branch` null : HEAD détaché ; `head` null : aucun commit. */
export interface GitInfo {
  branch: string | null;
  head: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  changes: Record<string, Change>;
  branches: GitBranch[];
  commits: GitCommit[];
}

/** null : le dossier n'est pas un dépôt Git. */
export const gitInfo = (id: string) => invoke<GitInfo | null>("project_git", { id });
export const gitFetch = (id: string) => invoke<void>("project_fetch", { id });
