// Version unique de Quartz : `node scripts/version.ts set X.Y.Z` l'écrit dans les cinq fichiers,
// `node scripts/version.ts check vX.Y.Z` vérifie qu'une étiquette correspond (publication).
// Remplacements ciblés : le reste des fichiers (dépendances, mise en forme) est inchangé.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface VersionFiles {
  packageJson: string;
  packageLock: string;
  cargoToml: string;
  cargoLock: string;
  tauriConf: string;
}

const PATHS: Record<keyof VersionFiles, string> = {
  packageJson: "package.json",
  packageLock: "package-lock.json",
  cargoToml: "src-tauri/Cargo.toml",
  cargoLock: "src-tauri/Cargo.lock",
  tauriConf: "src-tauri/tauri.conf.json",
};

// Premier champ `"version"` d'un JSON (celui de la racine dans nos fichiers).
const JSON_ROOT = /("version": ")([^"]*)(")/;
// Paquet racine de package-lock.json (`"": { "name": …, "version": … }`).
const LOCK_ROOT = /("": \{\s*"name": "quartz",\s*"version": ")([^"]*)(")/;
// Première ligne `version = ` de Cargo.toml (section [package], en tête du fichier).
const CARGO_TOML = /^(version = ")([^"]*)(")/m;
// Entrée `quartz` de Cargo.lock.
const CARGO_LOCK = /(name = "quartz"\nversion = ")([^"]*)(")/;

function read(text: string, re: RegExp): string {
  const m = re.exec(text);
  if (!m) throw new Error(`Version introuvable (${re})`);
  return m[2];
}

function write(text: string, re: RegExp, version: string): string {
  read(text, re);
  return text.replace(re, (_, a: string, _v: string, b: string) => `${a}${version}${b}`);
}

export function readVersions(f: VersionFiles): string[] {
  return [
    read(f.packageJson, JSON_ROOT),
    read(f.packageLock, LOCK_ROOT),
    read(f.cargoToml, CARGO_TOML),
    read(f.cargoLock, CARGO_LOCK),
    read(f.tauriConf, JSON_ROOT),
  ];
}

export function setVersion(f: VersionFiles, version: string): VersionFiles {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Version invalide : ${version} (attendu X.Y.Z)`);
  return {
    packageJson: write(f.packageJson, JSON_ROOT, version),
    packageLock: write(write(f.packageLock, JSON_ROOT, version), LOCK_ROOT, version),
    cargoToml: write(f.cargoToml, CARGO_TOML, version),
    cargoLock: write(f.cargoLock, CARGO_LOCK, version),
    tauriConf: write(f.tauriConf, JSON_ROOT, version),
  };
}

function main(args: string[]) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const files = Object.fromEntries(
    Object.entries(PATHS).map(([k, p]) => [k, readFileSync(root + p, "utf8")]),
  ) as unknown as VersionFiles;
  const [cmd, arg] = args;
  if (cmd === "set" && arg) {
    const out = setVersion(files, arg);
    for (const [k, p] of Object.entries(PATHS)) writeFileSync(root + p, out[k as keyof VersionFiles]);
    console.log(`Version ${arg} écrite.`);
  } else if (cmd === "check" && arg) {
    const versions = readVersions(files);
    const tag = arg.replace(/^v/, "");
    if (versions.some((v) => v !== tag)) {
      console.error(`Étiquette ${arg}, version des fichiers : ${versions.join(", ")}`);
      process.exit(1);
    }
    console.log(`Étiquette ${arg} conforme.`);
  } else {
    console.error("Usage : node scripts/version.ts set X.Y.Z | check vX.Y.Z");
    process.exit(2);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
