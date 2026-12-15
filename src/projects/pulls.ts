import type { GithubError } from "./github";

export type Checks = "success" | "failure" | "pending" | null;

export interface Pull {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  head: string;
  base: string;
  updatedAt: string;
  author: string | null;
  checks: Checks;
}

const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 20, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes {
        number title url isDraft headRefName baseRefName updatedAt
        author { login }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
}`;

const INACCESSIBLE: GithubError = { code: "other", message: "Dépôt GitHub inaccessible" };

function checksOf(state: unknown): Checks {
  if (state === "SUCCESS") return "success";
  if (state === "FAILURE" || state === "ERROR") return "failure";
  if (state === "PENDING" || state === "EXPECTED") return "pending";
  return null;
}

type Raw = Record<string, unknown> & {
  author?: { login?: unknown } | null;
  commits?: { nodes?: { commit?: { statusCheckRollup?: { state?: unknown } | null } }[] };
};

/** Pull requests d'une réponse GraphQL ; les entrées incomplètes sont ignorées. */
export function parsePulls(json: unknown): Pull[] {
  const nodes = (json as { data?: { repository?: { pullRequests?: { nodes?: unknown } } } })?.data?.repository?.pullRequests?.nodes;
  if (!Array.isArray(nodes)) return [];
  return nodes.flatMap((n: Raw): Pull[] => {
    if (!n || typeof n.number !== "number" || typeof n.title !== "string" || typeof n.url !== "string") return [];
    const login = n.author?.login;
    return [
      {
        number: n.number,
        title: n.title,
        url: n.url,
        draft: n.isDraft === true,
        head: typeof n.headRefName === "string" ? n.headRefName : "",
        base: typeof n.baseRefName === "string" ? n.baseRefName : "",
        updatedAt: typeof n.updatedAt === "string" ? n.updatedAt : "",
        author: typeof login === "string" ? login : null,
        checks: checksOf(n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state),
      },
    ];
  });
}

/** Les 20 pull requests ouvertes de `owner/nom`, les plus récemment mises à jour d'abord. */
export async function fetchPulls(token: string, repo: string): Promise<Pull[]> {
  const [owner, name] = repo.split("/");
  let res: Response;
  try {
    res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { owner, name } }),
    });
  } catch {
    throw { code: "network", message: "GitHub injoignable, vérifiez la connexion" } satisfies GithubError;
  }
  if (res.status === 401) throw { code: "reconnect", message: "Accès GitHub perdu" } satisfies GithubError;
  if (!res.ok) throw { code: "other", message: `GitHub a répondu ${res.status}` } satisfies GithubError;
  const json = (await res.json()) as { data?: { repository?: unknown } };
  if (!json.data?.repository) throw INACCESSIBLE;
  return parsePulls(json);
}
