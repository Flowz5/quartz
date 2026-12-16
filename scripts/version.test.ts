import { describe, expect, it } from "vitest";
import { readVersions, setVersion, type VersionFiles } from "./version.ts";

const files: VersionFiles = {
  packageJson: '{\n  "name": "quartz",\n  "version": "0.1.0",\n  "type": "module"\n}\n',
  packageLock:
    '{\n  "name": "quartz",\n  "version": "0.1.0",\n  "packages": {\n    "": {\n      "name": "quartz",\n      "version": "0.1.0"\n    },\n    "node_modules/a": {\n      "version": "4.5.0"\n    }\n  }\n}\n',
  cargoToml:
    '[package]\nname = "quartz"\nversion = "0.1.0"\n\n[dependencies]\nserde = { version = "1", features = ["derive"] }\n',
  cargoLock:
    '[[package]]\nname = "proc"\nversion = "0.1.0"\n\n[[package]]\nname = "quartz"\nversion = "0.1.0"\ndependencies = [\n "proc",\n]\n',
  tauriConf: '{\n  "productName": "Quartz",\n  "version": "0.1.0",\n  "identifier": "dev.flowz5.quartz"\n}\n',
};

describe("setVersion", () => {
  it("met_la_version_partout", () => {
    expect(readVersions(setVersion(files, "1.2.3"))).toEqual(["1.2.3", "1.2.3", "1.2.3", "1.2.3", "1.2.3"]);
  });

  it("ne_touche_pas_les_dependances", () => {
    const out = setVersion(files, "1.2.3");
    expect(out.cargoToml).toContain('serde = { version = "1"');
    expect(out.cargoLock).toContain('name = "proc"\nversion = "0.1.0"');
    expect(out.packageLock).toContain('"node_modules/a": {\n      "version": "4.5.0"');
  });

  it("refuse_une_version_invalide", () => {
    for (const v of ["1.2", "v1.2.3", "1.2.3-beta"]) expect(() => setVersion(files, v)).toThrow();
  });

  it("conserve_le_reste", () => {
    const out = setVersion(files, "1.2.3");
    for (const k of Object.keys(files) as (keyof VersionFiles)[]) {
      expect(out[k].replaceAll("1.2.3", "0.1.0")).toBe(files[k]);
    }
  });
});
