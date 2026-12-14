import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, expect, test, vi } from "vitest";
import { hideOverlay } from "../app/overlay";
import { Shell } from "../app/Shell";
import { useShell } from "../app/shell-store";
import { useAgenda } from "./agenda-store";
import { EventCard } from "./EventCard";
import type { AgendaEvent } from "./google";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));
vi.mock("../app/overlay", () => ({
  hideOverlay: vi.fn(() => Promise.resolve()),
  quitApp: vi.fn(() => Promise.resolve()),
  onOverlayShown: vi.fn(() => Promise.resolve(() => {})),
  onOpenSection: vi.fn(() => Promise.resolve(() => {})),
}));
vi.mock("../settings/api", () => ({ getMachineSettings: vi.fn(() => new Promise(() => {})) }));

const CAL = { id: "a", name: "Fac", color: "#9a9cff", primary: false, writable: false };
const TP: AgendaEvent = {
  id: "e",
  calendarId: "a",
  title: "TP",
  allDay: false,
  start: new Date(2026, 11, 7, 14),
  end: new Date(2026, 11, 7, 16),
  location: "B12",
  description: "Sujet : <a href=\"https://moodle.fr/tp\">https://moodle.fr/tp</a><br>Apporter le câble &amp; la carte",
  link: "https://cal/x",
  recurring: false,
};

const deleteEvent = vi.fn(() => Promise.resolve());
const openCard = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  useAgenda.setState({ deleteEvent, openCard });
});

test("fiche : heures, agenda, lieu, lien Google", async () => {
  const user = userEvent.setup();
  render(<EventCard event={TP} calendar={CAL} onClose={vi.fn()} />);
  const card = screen.getByRole("dialog", { name: "TP" });
  expect(card).toHaveTextContent("lundi 7 décembre · 14:00 – 16:00");
  expect(card).toHaveTextContent("Fac");
  expect(card).toHaveTextContent("B12");
  await user.click(screen.getByRole("button", { name: "Ouvrir dans Google Agenda" }));
  expect(openUrl).toHaveBeenCalledWith("https://cal/x");
});

test("fiche : journée entière, sur un ou plusieurs jours", () => {
  const { rerender } = render(
    <EventCard event={{ ...TP, allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 8) }} calendar={CAL} onClose={vi.fn()} />,
  );
  expect(screen.getByRole("dialog")).toHaveTextContent("lundi 7 décembre · Toute la journée");
  rerender(<EventCard event={{ ...TP, allDay: true, start: new Date(2026, 11, 7), end: new Date(2026, 11, 10) }} calendar={CAL} onClose={vi.fn()} />);
  expect(screen.getByRole("dialog")).toHaveTextContent("lundi 7 décembre – mercredi 9 décembre · Toute la journée");
});

test("fiche : événement horaire sur deux jours", () => {
  render(<EventCard event={{ ...TP, start: new Date(2026, 11, 7, 22), end: new Date(2026, 11, 8, 2) }} calendar={CAL} onClose={vi.fn()} />);
  expect(screen.getByRole("dialog")).toHaveTextContent("lundi 7 décembre 22:00 – mardi 8 décembre 02:00");
});

test("fiche : description en texte brut, liens ouverts dans le navigateur", async () => {
  const user = userEvent.setup();
  render(<EventCard event={TP} calendar={CAL} onClose={vi.fn()} />);
  expect(screen.getByRole("dialog")).toHaveTextContent("Apporter le câble & la carte");
  await user.click(screen.getByRole("link", { name: "https://moodle.fr/tp" }));
  expect(openUrl).toHaveBeenCalledWith("https://moodle.fr/tp");
});

test("fermer : bouton et Échap", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(<EventCard event={TP} calendar={CAL} onClose={onClose} />);
  await user.click(screen.getByRole("button", { name: "Fermer" }));
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(2);
});

test("Échap ferme la fiche sans masquer Quartz", async () => {
  const user = userEvent.setup();
  useShell.setState({ section: "projects", query: "" });
  const onClose = vi.fn();
  render(
    <>
      <Shell />
      <EventCard event={TP} calendar={CAL} onClose={onClose} />
    </>,
  );
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalled();
  expect(hideOverlay).not.toHaveBeenCalled();
});

const W = { ...CAL, writable: true };

test("agenda en lecture seule : ni Modifier ni Supprimer", () => {
  render(<EventCard event={TP} calendar={CAL} onClose={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Modifier" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Supprimer" })).toBeNull();
});

test("Modifier ouvre le formulaire rempli", async () => {
  const user = userEvent.setup();
  render(<EventCard event={TP} calendar={W} onClose={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "Modifier" }));
  expect(openCard).toHaveBeenCalledWith({
    kind: "event-form",
    draft: expect.objectContaining({ title: "TP", startTime: "14:00", location: "B12" }),
    existing: TP,
  });
});

test("Supprimer demande confirmation, puis deleteEvent ; Annuler ne supprime rien", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(<EventCard event={TP} calendar={W} onClose={onClose} />);
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(screen.getByText("Supprimer cet événement ?")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Annuler" }));
  expect(deleteEvent).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(deleteEvent).toHaveBeenCalledWith(TP);
  expect(onClose).toHaveBeenCalled();
});

test("suppression refusée : message, fiche gardée", async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  deleteEvent.mockRejectedValueOnce(new Error("Refusé"));
  render(<EventCard event={TP} calendar={W} onClose={onClose} />);
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Refusé");
  expect(onClose).not.toHaveBeenCalled();
});

test("occurrence : mention, lien vers la série, « Supprimer cette occurrence ? »", async () => {
  const user = userEvent.setup();
  render(<EventCard event={{ ...TP, recurring: true }} calendar={W} onClose={vi.fn()} />);
  expect(screen.getByText("Occurrence d'une série")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Modifier la série dans Google Agenda" }));
  expect(openUrl).toHaveBeenCalledWith("https://cal/x");
  await user.click(screen.getByRole("button", { name: "Supprimer" }));
  expect(screen.getByText("Supprimer cette occurrence ?")).toBeInTheDocument();
});
