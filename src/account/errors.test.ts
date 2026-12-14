import { expect, test } from "vitest";
import { authErrorMessage } from "./errors";

test.each([
  [{ code: "auth/invalid-credential" }, "Email ou mot de passe incorrect"],
  [{ code: "auth/email-already-in-use" }, "Un compte existe déjà avec cet email"],
  [{ code: "auth/weak-password" }, "Mot de passe trop court (6 caractères minimum)"],
  [{ code: "auth/invalid-email" }, "Adresse email invalide"],
  [{ code: "auth/network-request-failed" }, "Pas de connexion internet"],
  [{ code: "auth/credential-already-in-use" }, "Ce compte Google est déjà lié à un autre compte Quartz"],
  [{ code: "auth/provider-already-linked" }, "Un compte Google est déjà lié à ce compte"],
  [{ code: "auth/user-mismatch" }, "Ce compte Google n'est pas celui lié à votre compte Quartz"],
  [{ code: "auth/too-many-requests" }, "Trop de tentatives, réessayez plus tard"],
  [{ code: "denied", message: "Connexion Google refusée" }, "Connexion Google refusée"],
  [{ code: "keyring", message: "Trousseau système indisponible : x" }, "Trousseau système indisponible : x"],
  [{ code: "cancelled", message: "Connexion Google annulée" }, null],
  ["chaîne brute", "chaîne brute"],
])("%o → %s", (e, msg) => expect(authErrorMessage(e)).toBe(msg));

test("code inconnu → message générique", () => {
  expect(authErrorMessage({ code: "auth/bizarre" })).toBe("Erreur inattendue : auth/bizarre");
});
