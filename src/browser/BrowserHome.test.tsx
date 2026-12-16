import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useBookmarks } from "./bookmarks-store";
import { BrowserHome } from "./BrowserHome";
import { useBrowser } from "./browser-store";

vi.mock("./bookmarks-firestore", () => ({}));
vi.mock("./api", () => ({}));

const open = vi.fn(async (_input: string) => {});
const rename = vi.fn((_id: string, _title: string) => {});
const remove = vi.fn((_id: string) => {});

beforeEach(() => {
  vi.clearAllMocks();
  useBrowser.setState({ open });
  useBookmarks.setState({
    uid: "u1",
    bookmarks: [
      { id: "b1", title: "Doc Rust", url: "https://www.rust-lang.org/learn", createdAt: 2 },
      { id: "b2", title: "ENT", url: "https://ent.fr/", createdAt: 1 },
    ],
    rename,
    remove,
  });
});

test("champ de recherche avec le focus ; Entrée ouvre", async () => {
  render(<BrowserHome />);
  const field = screen.getByRole("textbox", { name: "Rechercher ou saisir une adresse" });
  expect(field).toHaveFocus();
  await userEvent.type(field, "tauri{Enter}");
  expect(open).toHaveBeenCalledWith("tauri");
});

test("une carte par favori : titre et site ; clic → ouverture", async () => {
  render(<BrowserHome />);
  expect(screen.getByRole("button", { name: /^Doc Rust/ })).toHaveTextContent("rust-lang.org");
  expect(screen.getByRole("button", { name: /^ENT/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /^Doc Rust/ }));
  expect(open).toHaveBeenCalledWith("https://www.rust-lang.org/learn");
});

test("retirer un favori", async () => {
  render(<BrowserHome />);
  await userEvent.click(screen.getByRole("button", { name: "Retirer Doc Rust" }));
  expect(remove).toHaveBeenCalledWith("b1");
  expect(open).not.toHaveBeenCalled();
});

test("renommer sur place : Entrée enregistre, Échap annule", async () => {
  render(<BrowserHome />);
  await userEvent.click(screen.getByRole("button", { name: "Renommer Doc Rust" }));
  const field = screen.getByRole("textbox", { name: "Titre" });
  await userEvent.clear(field);
  await userEvent.type(field, "Nouveau{Enter}");
  expect(rename).toHaveBeenCalledWith("b1", "Nouveau");
  await userEvent.click(screen.getByRole("button", { name: "Renommer ENT" }));
  await userEvent.type(screen.getByRole("textbox", { name: "Titre" }), "x{Escape}");
  expect(rename).toHaveBeenCalledTimes(1);
});

test("sans compte ou sans favori : seulement le champ", () => {
  useBookmarks.setState({ uid: null, bookmarks: [] });
  render(<BrowserHome />);
  expect(screen.getByRole("textbox", { name: "Rechercher ou saisir une adresse" })).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
