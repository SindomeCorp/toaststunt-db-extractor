# Changelog

## 0.1.8 - 2026-12-22

- Reject negative section and collection counts. Directory validation now includes extraction failures and warnings from `errors.jsonl`.
- Match password property names case-insensitively during extraction and validation.

## 0.1.7 - 2026-12-21

- Added `--property-mode full|references|none` and the TypeScript `propertyValueMode` option. Full extraction remains the default. Reference mode keeps root mappings and object and list references for graph resolution.
- Reduced memory use during native extraction by reading checkpoint lines in chunks, retaining parent links and computing property names one object at a time.
- Recorded the selected mode and package version in the extraction manifest.

## 0.1.6 - 2026-12-21

- Read successive anonymous object batches before the verb programs during native inspection, validation and extraction.
- Return late extraction errors to callers, remove temporary raw property values and exit with status 1 on fatal CLI extraction errors, including with `--quiet`.

## 0.1.5 - 2026-12-21

- Accept both `# 2 recycled` and `#2 recycled` in native ToastStunt checkpoints during inspection, validation and extraction, including recycled object zero.
- Count recycled objects in native validation and extraction statistics.

## 0.1.4 - 2026-06-11

- Fix native ToastStunt property value name alignment by ordering effective properties like ToastStunt: object-defined properties first, followed by inherited ancestor properties.

## 0.1.3 - 2026-06-11

- Add stable public TypeScript schema exports for extractor output records.
- Add a package-root entrypoint at `dist/index.js` with declarations at `dist/index.d.ts`.
- Export downstream-facing types including `ExtractedVerbRecord`, `ExtractedObjectRecord`, `ExtractedPropertyValueRecord`, `CoreCandidateRecord`, `ExtractManifest`, and `ObjectRef`.
- Add declaration maps and a compile/runtime smoke test for package-root type imports.
- Add stable `ExtractStats` counter names while preserving existing legacy counter fields.
- Document TypeScript type imports in the README.

## 0.1.2 - 2026-06-10

- Normalize npm package root metadata and release packaging.

## 0.1.1 - 2026-06-10

- Normalize npm CLI binary paths.

## 0.1.0 - 2026-06-10

- Initial ToastStunt checkpoint database extractor.
