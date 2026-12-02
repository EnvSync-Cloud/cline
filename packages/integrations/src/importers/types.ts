import type { ImportMode, ImportSource } from "@cline/config";
import type { ImportStats } from "@cline/helpers";

export type ImportRequest = {
  fileText: string;
  fileName?: string;
  includeSprints?: boolean;
  actorId: string;
  credentialsProvided?: boolean;
};

export type Importer = {
  source: ImportSource;
  preview(input: ImportRequest): Promise<ImportStats>;
  run(input: ImportRequest): Promise<ImportStats>;
};

export type ImportRunInput = ImportRequest & { source: ImportSource; mode: ImportMode };
