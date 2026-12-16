import { invoke } from "@tauri-apps/api/core";

export { check as checkUpdate, type Update } from "@tauri-apps/plugin-updater";
export { relaunch } from "@tauri-apps/plugin-process";

export type InstallKind = "dev" | "appimage" | "windows" | "package";

export const RELEASES_URL = "https://github.com/Flowz5/quartz/releases/latest";

export const getUpdateInfo = () => invoke<{ version: string; kind: InstallKind }>("update_info");
/** Dernière version publiée (paquets système), sans `v`. */
export const getLatestVersion = () => invoke<string | null>("update_latest");
