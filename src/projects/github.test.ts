import { expect, test, vi } from "vitest";
import { createRepo, fetchRepos, getRepo, nextPage } from "./github";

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

test("getRepo : 404 → null, sinon nom et URL de clone", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("{}", { status: 404 })));
  expect(await getRepo("t", "f/x")).toBeNull();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ full_name: "F/x", clone_url: "https://github.com/F/x.git" }))),
  );
  expect(await getRepo("t", "f/x")).toEqual({ fullName: "F/x", cloneUrl: "https://github.com/F/x.git" });
  vi.unstubAllGlobals();
});

test("createRepo : POST /user/repos ; 422 et 401", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ full_name: "f/x", clone_url: "https://github.com/f/x.git" }), { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await createRepo("t", { name: "x", description: "d", private: true })).toEqual({ fullName: "f/x", cloneUrl: "https://github.com/f/x.git" });
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("https://api.github.com/user/repos");
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body as string)).toEqual({ name: "x", description: "d", private: true, auto_init: false });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("{}", { status: 422 })));
  await expect(createRepo("t", { name: "x", description: "", private: true })).rejects.toMatchObject({ message: "Ce dépôt existe déjà sur GitHub" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("{}", { status: 401 })));
  await expect(createRepo("t", { name: "x", description: "", private: true })).rejects.toMatchObject({ code: "reconnect" });
  vi.unstubAllGlobals();
});
