import { expect, test, vi } from "vitest";
import { fetchRepos, nextPage } from "./github";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

test("nextPage lit l'en-tête Link", () => {
  expect(nextPage('<https://api.github.com/user/repos?page=2>; rel="next", <https://api.github.com/user/repos?page=3>; rel="last"')).toBe(
    "https://api.github.com/user/repos?page=2",
  );
  expect(nextPage('<https://api.github.com/user/repos?page=1>; rel="prev"')).toBeNull();
  expect(nextPage(null)).toBeNull();
});

test("fetchRepos suit les pages ; 401 → reconnect", async () => {
  const page = (names: string[], link?: string) =>
    new Response(JSON.stringify(names.map((n) => ({ full_name: `f/${n}`, name: n }))), { headers: link ? { Link: link } : {} });
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(page(["a"], '<https://api.github.com/p2>; rel="next"'))
    .mockResolvedValueOnce(page(["b"]));
  vi.stubGlobal("fetch", fetchMock);
  expect((await fetchRepos("t")).map((r) => r.fullName)).toEqual(["f/a", "f/b"]);
  expect(fetchMock.mock.calls[1][0]).toBe("https://api.github.com/p2");

  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 401 })));
  await expect(fetchRepos("t")).rejects.toMatchObject({ code: "reconnect" });
  vi.unstubAllGlobals();
});
