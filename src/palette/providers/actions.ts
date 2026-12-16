import { Copy, EyeOff, FilePlus, FolderOpen, Link, LogIn, LogOut, Power } from "lucide-react";
import * as authApi from "../../account/auth-api";
import { useAuth } from "../../account/auth-store";
import { hideOverlay, quitApp } from "../../app/overlay";
import { getSection } from "../../app/sections";
import { useShell } from "../../app/shell-store";
import * as api from "../../settings/api";
import { useNotes } from "../../notes/notes-store";
import { useMachineSettings } from "../../settings/machine-store";
import type { PaletteItem, Provider } from "../types";

// Les actions de compte ne sont pas attendues : le navigateur peut rester ouvert longtemps.
// Elles passent par `run`, comme les boutons des Paramètres, pour y afficher l'attente et les erreurs.
function account(kind: "email" | "google", action: () => Promise<void>, openComptes: boolean) {
  return () => {
    if (openComptes) useShell.getState().openSettings("comptes");
    void useAuth.getState().run(kind, action);
  };
}

/** Enregistre la note ouverte avant de quitter. */
async function quit(): Promise<void> {
  await useNotes.getState().flush();
  await quitApp();
}

async function pickVault(): Promise<void> {
  const picked = await api.pickFolder();
  if (!picked) return;
  const current = useMachineSettings.getState().settings;
  const next = await api.setPaths({ vaultPath: picked, projectsDir: current?.projectsDir ?? null });
  useMachineSettings.getState().set(next);
}

export const actionsProvider: Provider = {
  id: "actions",
  group: "Actions",
  items(ctx) {
    const color = getSection("settings").color;
    const items: PaletteItem[] = [];
    const { status, user } = ctx.auth;
    if (status === "ready" && !user) {
      items.push({
        id: "action:google-sign-in",
        title: "Se connecter avec Google",
        keywords: ["compte", "connexion"],
        icon: LogIn,
        color,
        primary: { label: "Lancer", run: account("google", authApi.signInWithGoogle, true) },
      });
    }
    if (user && !user.providers.includes("google.com")) {
      items.push({
        id: "action:google-link",
        title: "Lier un compte Google",
        keywords: ["compte", "agenda"],
        icon: Link,
        color,
        primary: { label: "Lancer", run: account("google", authApi.linkGoogle, true) },
      });
    }
    if (user) {
      items.push({
        id: "action:sign-out",
        title: "Se déconnecter",
        keywords: ["compte", "déconnexion"],
        icon: LogOut,
        color,
        primary: { label: "Lancer", run: account("email", authApi.signOut, false) },
      });
    }
    const vault = ctx.machine?.vaultPath;
    if (vault) {
      items.push({
        id: "action:copy-vault",
        title: "Copier le chemin de la vault",
        subtitle: vault,
        keywords: ["obsidian"],
        icon: Copy,
        color,
        primary: { label: "Copier", keepQuery: true, feedback: "Copié", run: () => navigator.clipboard.writeText(vault) },
      });
    }
    if (ctx.notes.status === "ready") {
      items.push({
        id: "action:new-note",
        title: "Nouvelle note",
        keywords: ["créer", "note"],
        icon: FilePlus,
        color: "#E8B75A",
        primary: {
          label: "Créer",
          run: () => {
            useShell.getState().setSection("notes");
            useNotes.getState().startCreate("", "note");
          },
        },
      });
    }
    items.push(
      {
        id: "action:pick-vault",
        title: "Choisir la vault",
        keywords: ["obsidian", "dossier", "chemin"],
        icon: FolderOpen,
        color,
        primary: { label: "Choisir", run: pickVault },
      },
      { id: "action:hide", title: "Masquer Quartz", keywords: ["fermer"], icon: EyeOff, color, primary: { label: "Lancer", run: hideOverlay } },
      { id: "action:quit", title: "Quitter Quartz", keywords: ["fermer", "arrêter"], icon: Power, color, primary: { label: "Lancer", run: quit } },
    );
    return items;
  },
};
