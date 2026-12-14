import * as chrono from "chrono-node";
import { expect, test } from "vitest";
import { parseEntry } from "./parse-entry";

const NOW = new Date(2026, 11, 14, 12);
const parse = (t: string) => parseEntry(t, NOW, chrono.fr);

test("plage d'heures et salle", () =>
  expect(parse("maths demain 14h-16h salle B12")).toEqual({
    kind: "event",
    title: "Maths",
    allDay: false,
    start: new Date(2026, 11, 15, 14),
    end: new Date(2026, 11, 15, 16),
    location: "salle B12",
  }));

test("de … à …", () =>
  expect(parse("maths demain de 14h à 16h")).toMatchObject({
    title: "Maths",
    start: new Date(2026, 11, 15, 14),
    end: new Date(2026, 11, 15, 16),
    location: "",
  }));

test("début seul : 1 h", () =>
  expect(parse("cinéma samedi 20h")).toMatchObject({
    title: "Cinéma",
    start: new Date(2026, 11, 19, 20),
    end: new Date(2026, 11, 19, 21),
  }));

test("sans heure : journée entière", () =>
  expect(parse("révisions lundi prochain")).toMatchObject({
    title: "Révisions",
    allDay: true,
    start: new Date(2026, 11, 21),
    end: new Date(2026, 11, 22),
  }));

test("après-demain", () =>
  expect(parse("maths après-demain 8h")).toMatchObject({ title: "Maths", start: new Date(2026, 11, 16, 8) }));

test("« à 14h » n'est pas un lieu, « à la BU » oui", () => {
  expect(parse("réunion vendredi à 14h")).toMatchObject({ title: "Réunion", location: "", start: new Date(2026, 11, 18, 14) });
  expect(parse("réunion vendredi 14h à la BU")).toMatchObject({ title: "Réunion", location: "la BU" });
});

test("tâche avec échéance", () => expect(parse("tâche rendu TP vendredi")).toEqual({ kind: "task", title: "Rendu TP", due: "2026-12-18" }));

test("tâche sans date", () => expect(parse("Tache acheter câble")).toEqual({ kind: "task", title: "Acheter câble", due: null }));

test("événement sans date", () =>
  expect(parse("appeler maman")).toMatchObject({ kind: "event", title: "Appeler maman", start: null, end: null }));

test("titre vide", () => expect(parse("demain 14h")).toMatchObject({ title: "(Sans titre)" }));
