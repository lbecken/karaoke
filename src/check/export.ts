/**
 * The corrections export: one JSON file with every stored decision (Resolution) and the current
 * calibration model. Words, times and numbers only; no audio. Bump EXPORT_SCHEMA_VERSION when
 * the shape changes.
 */

import type { CalibrationModel } from './calibrate';
import type { Resolution } from './resolutions';

export const EXPORT_SCHEMA = 'canta-corrections';
export const EXPORT_SCHEMA_VERSION = 1;

export interface CorrectionsExport {
  schema: typeof EXPORT_SCHEMA;
  schemaVersion: typeof EXPORT_SCHEMA_VERSION;
  /** ISO 8601. */
  exportedAt: string;
  app: { name: 'Canta'; version: string; commit: string };
  records: Resolution[];
  calibration: CalibrationModel;
}

export function buildCorrectionsExport(records: readonly Resolution[], calibration: CalibrationModel, app: { version: string; commit: string }, now: number): CorrectionsExport {
  return {
    schema: EXPORT_SCHEMA,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    app: { name: 'Canta', ...app },
    records: [...records],
    calibration,
  };
}

/** File name for the export, e.g. canta-corrections-2026-12-02.json. */
export function exportFileName(now: number): string {
  return `canta-corrections-${new Date(now).toISOString().slice(0, 10)}.json`;
}
