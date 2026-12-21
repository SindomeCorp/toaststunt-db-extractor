# toaststunt-db-extractor

Standalone Node.js/TypeScript extractor for ToastStunt checkpoint databases. It emits normalized JSONL records for objects, verbs, property definitions, property values, core object candidates, verb source files, parser errors, and extraction stats.

This package only extracts canonical structured data. It does not run Tree-sitter, build call graphs, resolve inheritance calls, create Codex context, expose an MCP server, or write graph databases.

## Install

```bash
npm install @sindomecorp/toaststunt-db-extractor
```

## CLI

After installing the package, use the scoped npm package's CLI binaries:

```bash
toaststunt-db-extract ./latest.db --out ./extract/latest --snapshot-id latest --overwrite
toaststunt-db-inspect ./latest.db
toaststunt-db-validate ./extract/latest
toaststunt-db-validate ./latest.db
```

You can also run the extractor without adding it to a project first:

```bash
npx @sindomecorp/toaststunt-db-extractor ./latest.db --out ./extract/latest --overwrite
```

Extraction options:

```text
--out <dir>
--snapshot-id <id>
--overwrite
--property-mode full|references|none
--include-property-values / --no-property-values
--include-verb-code / --no-verb-code
--max-value-depth <n>
--max-string-bytes <n>
--max-collection-items <n>
--redact-password-properties / --no-redact-password-properties
--pretty
--quiet
```

The extraction CLI exits with status 1 on fatal extraction errors. Even with `--quiet`, it reports the failing line when available. Check `errors.jsonl` in the output directory for details.

### Choosing property data

The default remains `full`. For an index that follows object references, run

```bash
toaststunt-db-extract ./latest.db --out ./extract/graph --property-mode references
```

| Mode | Property values and core candidates |
| --- | --- |
| `full` | All slots with normal redaction and truncation. Use for value inspection and reports. |
| `references` | Direct object references, lists with ordered unique object IDs, and root maps containing object references. Retains slot indices, effective names, empty list markers and truncation flags. Omits scalar payloads, cleared slots, collection contents and value ownership and permissions. |
| `none` | Writes empty value and core candidate files. Suitable when definition metadata alone is enough. |

All modes retain object and verb metadata, property definitions and the selected verb source files. The manifest records `options.propertyValueMode`. Value counts refer to emitted records. Sparse indices in reference mode retain their original positions. Treat every output directory as private, including reference mode, because it can contain names, code and relationships.

In TypeScript, pass `propertyValueMode: "references"` to `extractToastStuntDb`. The older `includePropertyValues` boolean and CLI switches still select full or omitted values. Use one selection method per invocation.

## Library API

```ts
import {
  extractToastStuntDb,
  inspectToastStuntDb,
  validateToastStuntDb
} from "@sindomecorp/toaststunt-db-extractor";

await extractToastStuntDb({
  inputPath: "./latest.db",
  outputDir: "./extract/latest",
  snapshotId: "latest",
  overwrite: true
});

const inspect = await inspectToastStuntDb("./latest.db");
const validation = await validateToastStuntDb("./extract/latest");
```

`validateToastStuntDb()` and `toaststunt-db-validate` accept either an extraction output directory or a checkpoint DB file. Directories get artifact validation, including JSONL sanity checks and verb-code file existence. DB files get parser validation with line-numbered fatal errors.

## TypeScript Types

This package exports TypeScript types for all extractor output records:

- `ExtractManifest`
- `ExtractedObjectRecord`
- `ExtractedVerbRecord`
- `ExtractedPropertyDefinitionRecord`
- `ExtractedPropertyValueRecord`
- `CoreCandidateRecord`
- `ExtractErrorRecord`
- `ExtractStats`

```ts
import {
  type ExtractedVerbRecord,
  type CoreCandidateRecord
} from "@sindomecorp/toaststunt-db-extractor";
```

## Output

The extractor writes:

```text
manifest.json
objects.jsonl
verbs.jsonl
properties.jsonl
property_values.jsonl
core_candidates.jsonl
verb_code/*.moo
errors.jsonl
stats.json
```

Verb IDs are stable `#object:verbIndex` IDs. Parent data is always emitted as `parents: string[]`. Programmed verb code is hashed and written under `verb_code/`.

## Privacy Behavior

By default, the extractor only redacts properties named `password`. Other property values are emitted unless truncated by size/depth limits.

The extractor does not broadly omit mail, notes, messages, logs, player data, tokens, histories, or large strings by category. Configure `--max-string-bytes`, `--max-value-depth`, and `--max-collection-items` to control safety/performance truncation.

## Known Limitations

The parser supports the native LambdaMOO/ToastStunt Format 17 layout exercised by the real Sindome checkpoint used during development, plus the small line-oriented fixture format used in tests. Other checkpoint format versions should be added behind the existing parser phase boundaries in `src/parser/`.

Native extraction retains parent links, verb metadata and property definitions to resolve names and programs. It streams selected slots through a temporary file and computes effective names for one object at a time. Reference mode scans nested lists and maps without building their full value trees. Memory still depends on metadata, individual lines and collection sizes.

## Tests

For local development:

```bash
npm install
npm run build
npm test
npm run lint
npm run typecheck
```

## Release

Releases publish to npm from GitHub Actions when a `v*` tag is pushed:

```bash
npm version patch
git push origin main --follow-tags
```

The release workflow uses npm trusted publishing and publishes `@sindomecorp/toaststunt-db-extractor` with public access.

## Node.js 26 validation

Validated on Linux with **Node.js 26.12.1** on **2026-10-26**. The TypeScript build and compiled automated tests passed using test fixtures.

With Node.js 26.12.1 selected, reproduce the checks with:

```sh
npm run build
npm test
```
