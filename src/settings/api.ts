import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

/** Réglages propres à cette machine (stockés côté Rust, voir src-tauri/src/settings.rs). */
export interface MachineSettings {
  shortcut: string | null;
  autostart: boolean;
  hideOnBlur: boolean;
  vaultPath: string | null;
  projectsDir: string | null;
}

export interface SessionInfo {
  wayland: boolean;
  compositor: "hyprland" | "gnome" | "kde" | "other";
  defaultShortcut: string;
}

export const getMachineSettings = () => invoke<MachineSettings>("get_machine_settings");
export const getSessionInfo = () => invoke<SessionInfo>("session_info");
/** Rejette avec le message d'erreur renvoyé par Rust (raccourci invalide ou indisponible). */
export const setShortcut = (shortcut: string | null) => invoke<MachineSettings>("set_shortcut", { shortcut });
export const setAutostart = (value: boolean) => invoke<MachineSettings>("set_autostart", { value });
export const setHideOnBlur = (value: boolean) => invoke<MachineSettings>("set_hide_on_blur", { value });
export const setPaths = (p: { vaultPath: string | null; projectsDir: string | null }) =>
  invoke<MachineSettings>("set_paths", p);

export async function pickFolder(): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? picked : null;
}
