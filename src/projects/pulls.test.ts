import { afterEach, expect, test, vi } from "vitest";
import { fetchPulls, parsePulls } from "./pulls";

const node = (o: Record<string, unknown> = {}) => ({
  number: 9,
  title: "feat: 6b",
  url: "https://github.com/flowz5/quartz/pull/9",
  isDraft: false,
  headRefName: "feature/x",
  baseRefName: "develop",
  updatedAt: "2026-12-15T10:00:00Z",
  author: { login: "flowz5" },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
  ...o,
});
const rollup = (state: string | null) => ({ commits: { nodes: [{ commit: { statusCheckRollup: state ? { state } : null } }] } });
const body = (nodes: unknown[]) => ({ data: { repository: { pullRequests: { nodes } } } });

afterEach(() => vi.unstubAllGlobals());

test("parsePulls", () => {
  const pulls = parsePulls(
    body([
      node(),
      node({ number: 1, ...rollup("FAILURE") }),
      node({ number: 2, ...rollup("ERROR") }),
      node({ number: 3, ...rollup("PENDING") }),
      node({ number: 4, ...rollup("EXPECTED") }),
      node({ number: 5, ...rollup(null), author: null, isDraft: true }),
      { number: "x" },
    ]),
  );
  expect(pulls.map((p) => p.checks)).toEqual(["success", "failure", "failure", "pending", "pending", null]);
  expect(pulls[0]).toEqual({
    number: 9,
    title: "feat: 6b",
    url: "https://github.com/flowz5/quartz/pull/9",
    draft: false,
    head: "feature/x",
    base: "develop",
    updatedAt: "2026-12-15T10:00:00Z",
    author: "flowz5",
    checks: "success",
  });
  expect(pulls[5]).toMatchObject({ author: null, draft: true });
});

test("fetchPulls : requête GraphQL et erreurs", async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body([node()])), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  expect(await fetchPulls("t", "flowz5/quartz")).toHaveLength(1);
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://api.github.com/graphql");
  expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t");
  expect(JSON.parse(init.body as string).variables).toEqual({ owner: "flowz5", name: "quartz" });

  fetch.mockResolvedValueOnce(new Response("{}", { status: 401 }));
  await expect(fetchPulls("t", "flowz5/quartz")).rejects.toMatchObject({ code: "reconnect" });
  fetch.mockResolvedValueOnce(new Response(JSON.stringify({ data: { repository: null } }), { status: 200 }));
  await expect(fetchPulls("t", "flowz5/quartz")).rejects.toMatchObject({ message: "Dépôt GitHub inaccessible" });
  fetch.mockRejectedValueOnce(new TypeError("réseau"));
  await expect(fetchPulls("t", "flowz5/quartz")).rejects.toMatchObject({ code: "network" });
});
