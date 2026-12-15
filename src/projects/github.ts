import { invoke } from "@tauri-apps/api/core";
import { parseRepos, type Repo } from "./model";

/** Erreur renvoyée par Rust (`GithubError`) ou par l'API (`reconnect` sur un 401). */
export interface GithubError {
  code: "cancelled" | "denied" | "expired" | "notConfigured" | "keyring" | "network" | "reconnect" | "other";
  message: string;
}

export interface DeviceCode {
  userCode: string;
  verificationUri: string;
  expiresIn: number;
}

export const deviceCode = () => invoke<DeviceCode>("github_device_code");
export const waitForToken = () => invoke<void>("github_wait");
export const cancel = () => invoke<void>("github_cancel");
export const status = () => invoke<boolean>("github_status");
export const signOut = () => invoke<void>("github_sign_out");
export const getToken = () => invoke<string>("github_token");

const API = "https://api.github.com";

async function get(url: string, token: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    });
  } catch {
    throw { code: "network", message: "GitHub injoignable, vérifiez la connexion" } satisfies GithubError;
  }
  if (res.status === 401) throw { code: "reconnect", message: "Accès GitHub perdu" } satisfies GithubError;
  if (!res.ok) throw { code: "other", message: `GitHub a répondu ${res.status}` } satisfies GithubError;
  return res;
}

export async function fetchUser(token: string): Promise<{ login: string }> {
  const body = (await (await get(`${API}/user`, token)).json()) as { login?: unknown };
  return { login: typeof body.login === "string" ? body.login : "" };
}

/** Page suivante d'après l'en-tête `Link`. */
export function nextPage(link: string | null): string | null {
  const m = link?.match(/<([^>]+)>;\s*rel="next"/);
  return m ? m[1] : null;
}

/** Tous les dépôts accessibles, du plus récemment poussé au plus ancien. */
export async function fetchRepos(token: string): Promise<Repo[]> {
  const repos: Repo[] = [];
  let url: string | null = `${API}/user/repos?per_page=100&sort=pushed`;
  while (url) {
    const res = await get(url, token);
    repos.push(...parseRepos(await res.json()));
    url = nextPage(res.headers.get("Link"));
  }
  return repos;
}
