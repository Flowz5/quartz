import { beforeEach, expect, test, vi } from "vitest";
import { googleAccessToken } from "../account/auth-store";
import { fetchCalendars, fetchEvents, fetchTaskLists, fetchTasks, parseEvent, parseTask, setTaskDone } from "./google";

vi.mock("../account/auth-store", () => ({ googleAccessToken: vi.fn() }));

const fetchMock = vi.fn();
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const status = (s: number) => new Response("{}", { status: s });
const url = (i: number) => new URL(String(fetchMock.mock.calls[i][0]));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(googleAccessToken).mockReset().mockResolvedValueOnce("tok").mockResolvedValue("tok2");
  fetchMock.mockReset();
});

test("journée entière : début et fin locaux, fin exclusive", () => {
  const e = parseEvent({ id: "e", summary: "Férié", start: { date: "2026-12-07" }, end: { date: "2026-12-08" } }, "c")!;
  expect(e).toMatchObject({ allDay: true, title: "Férié", calendarId: "c" });
  expect([e.start.getDate(), e.end.getDate(), e.start.getHours()]).toEqual([7, 8, 0]);
});

test("événement horaire : instant exact", () => {
  const e = parseEvent(
    {
      id: "e",
      summary: "TP",
      start: { dateTime: "2026-12-07T14:00:00+01:00" },
      end: { dateTime: "2026-12-07T16:00:00+01:00" },
      location: "B12",
      htmlLink: "https://cal/x",
    },
    "c",
  )!;
  expect(e.start.toISOString()).toBe("2026-12-07T13:00:00.000Z");
  expect(e).toMatchObject({ allDay: false, location: "B12", link: "https://cal/x" });
});

test("annulé ou sans date : ignoré ; sans titre : « (Sans titre) »", () => {
  expect(
    parseEvent({ id: "e", status: "cancelled", start: { date: "2026-12-07" }, end: { date: "2026-12-08" } }, "c"),
  ).toBeNull();
  expect(parseEvent({ id: "e" }, "c")).toBeNull();
  expect(parseEvent({ id: "e", start: { date: "2026-12-07" }, end: { date: "2026-12-08" } }, "c")!.title).toBe(
    "(Sans titre)",
  );
});

test("tâche : échéance lue sans fuseau, faite si completed", () => {
  expect(parseTask({ id: "t", title: "Rendu", due: "2026-12-07T00:00:00.000Z", status: "needsAction" }, "l")).toEqual({
    id: "t",
    listId: "l",
    title: "Rendu",
    due: "2026-12-07",
    done: false,
  });
  expect(parseTask({ id: "t", title: "X", status: "completed" }, "l")).toMatchObject({ due: null, done: true });
});

test("tâche vide ou supprimée : ignorée", () => {
  expect(parseTask({ id: "t", title: "", status: "needsAction" }, "l")).toBeNull();
  expect(parseTask({ id: "t", title: "X", deleted: true }, "l")).toBeNull();
});

const RAW = (id: string) => ({ id, summary: id, start: { date: "2026-12-07" }, end: { date: "2026-12-08" } });

test("fetchEvents : paramètres, jeton, pages suivies", async () => {
  fetchMock.mockResolvedValueOnce(ok({ items: [RAW("e1")], nextPageToken: "p2" })).mockResolvedValueOnce(ok({ items: [RAW("e2")] }));
  const start = new Date(2026, 10, 1);
  const end = new Date(2027, 0, 1);
  const events = await fetchEvents("a@b.c#x", start, end);
  expect(events.map((e) => e.id)).toEqual(["e1", "e2"]);
  const u = url(0);
  expect(u.pathname).toBe("/calendar/v3/calendars/a%40b.c%23x/events");
  expect(Object.fromEntries(u.searchParams)).toMatchObject({
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "2500",
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
  });
  expect(url(1).searchParams.get("pageToken")).toBe("p2");
  expect(new Headers(fetchMock.mock.calls[0][1].headers).get("Authorization")).toBe("Bearer tok");
});

test("401 : nouveau jeton et un seul nouvel essai", async () => {
  fetchMock.mockResolvedValueOnce(status(401)).mockResolvedValueOnce(ok({ items: [] }));
  await expect(fetchEvents("a", new Date(), new Date())).resolves.toEqual([]);
  expect(googleAccessToken).toHaveBeenCalledTimes(2);
  expect(new Headers(fetchMock.mock.calls[1][1].headers).get("Authorization")).toBe("Bearer tok2");

  fetchMock.mockResolvedValueOnce(status(401)).mockResolvedValueOnce(status(401));
  await expect(fetchEvents("a", new Date(), new Date())).rejects.toMatchObject({ kind: "http", status: 401 });
});

test("accès perdu : AgendaError reconnect", async () => {
  vi.mocked(googleAccessToken).mockReset().mockRejectedValue({ code: "reconnect" });
  await expect(fetchCalendars()).rejects.toMatchObject({ kind: "reconnect" });
});

test("réseau coupé : AgendaError network", async () => {
  fetchMock.mockRejectedValueOnce(new TypeError("Load failed"));
  await expect(fetchCalendars()).rejects.toMatchObject({ kind: "network" });
});

test("fetchCalendars : principal d'abord puis alphabétique", async () => {
  fetchMock.mockResolvedValueOnce(
    ok({
      items: [
        { id: "b", summary: "Cours", backgroundColor: "#a" },
        { id: "a", summary: "Moi", primary: true, backgroundColor: "#b" },
        { id: "c", summary: "Anniversaires", backgroundColor: "#c" },
      ],
    }),
  );
  const cals = await fetchCalendars();
  expect(cals.map((c) => c.id)).toEqual(["a", "c", "b"]);
  expect(cals[0]).toEqual({ id: "a", name: "Moi", color: "#b", primary: true });
});

test("fetchTasks : non faites puis faites depuis la date", async () => {
  fetchMock
    .mockResolvedValueOnce(ok({ items: [{ id: "t1", title: "A", status: "needsAction" }] }))
    .mockResolvedValueOnce(
      ok({
        items: [
          { id: "t1", title: "A", status: "needsAction" },
          { id: "t2", title: "B", status: "completed" },
        ],
      }),
    );
  const since = new Date(2026, 10, 1);
  const tasks = await fetchTasks("l", since);
  expect(tasks.map((t) => t.id)).toEqual(["t1", "t2"]);
  expect(url(0).pathname).toBe("/tasks/v1/lists/l/tasks");
  expect(url(0).searchParams.get("showCompleted")).toBe("false");
  expect(Object.fromEntries(url(1).searchParams)).toMatchObject({
    showCompleted: "true",
    showHidden: "true",
    completedMin: since.toISOString(),
  });
});

test("setTaskDone : PATCH du statut", async () => {
  fetchMock.mockResolvedValue(ok({}));
  const task = { id: "t", listId: "l", title: "X", due: null, done: false };
  await setTaskDone(task, true);
  expect(url(0).pathname).toBe("/tasks/v1/lists/l/tasks/t");
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "PATCH", body: '{"status":"completed"}' });
  await setTaskDone(task, false);
  expect(fetchMock.mock.calls[1][1].body).toBe('{"status":"needsAction","completed":null}');
});

test("erreur HTTP : message de Google repris", async () => {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ error: { code: 403, message: "Google Tasks API has not been used in project 123 before or it is disabled." } }), {
      status: 403,
    }),
  );
  await expect(fetchTaskLists()).rejects.toMatchObject({
    kind: "http",
    status: 403,
    message: "Google Tasks API has not been used in project 123 before or it is disabled.",
  });
});

test("jeton indisponible : message de l'erreur repris", async () => {
  vi.mocked(googleAccessToken).mockReset().mockRejectedValue({ code: "network", message: "Trousseau verrouillé" });
  await expect(fetchCalendars()).rejects.toMatchObject({ kind: "network", message: "Jeton Google indisponible : Trousseau verrouillé" });
});
