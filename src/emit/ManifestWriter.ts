import { createRequire } from "node:module";
import { stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { DbHeader, PropertyValueMode } from "../model/types.js";

export interface ManifestInput {
  snapshotId: string;
  sourcePath: string;
  outputDir: string;
  startedAt: string;
  completedAt: string;
  header: DbHeader;
  propertyValueMode: PropertyValueMode;
}

export async function writeManifest(input: ManifestInput): Promise<void> {
  const sourceStat = await stat(input.sourcePath);
  const manifest = {
    snapshotId: input.snapshotId,
    sourcePath: resolve(input.sourcePath),
    sourceSizeBytes: sourceStat.size,
    sourceMtime: sourceStat.mtime.toISOString(),
    extractorVersion: createRequire(import.meta.url)("../../../package.json").version,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    options: { propertyValueMode: input.propertyValueMode },
    format: {
      server: "toaststunt",
      dbVersion: input.header.dbVersion
    }
  };
  await writeFile(join(input.outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}
