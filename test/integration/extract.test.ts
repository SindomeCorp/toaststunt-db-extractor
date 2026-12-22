import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { extractToastStuntDb, inspectToastStuntDb, validateToastStuntDb } from "../../src/index.js";

const execFileAsync = promisify(execFile);

test("extracts tiny fixture artifacts", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    const inputPath = resolve("test/fixtures/tiny.db");
    const result = await extractToastStuntDb({
      inputPath,
      outputDir,
      snapshotId: "tiny",
      overwrite: true
    });

    assert.equal(result.stats.objects, 5);
    assert.equal(result.stats.verbs, 1);
    assert.equal(result.stats.programmedVerbs, 1);
    assert.equal(result.stats.verbCodeFilesWritten, 1);
    assert.equal(result.stats.passwordPropertiesRedacted, 1);

    for (const file of [
      "manifest.json",
      "objects.jsonl",
      "verbs.jsonl",
      "properties.jsonl",
      "property_values.jsonl",
      "core_candidates.jsonl",
      "errors.jsonl",
      "stats.json"
    ]) {
      assert.match(await readFile(join(outputDir, file), "utf8"), /.*/);
    }

    const verbCodeFiles = await readdir(join(outputDir, "verb_code"));
    assert.equal(verbCodeFiles.length, 1);
    assert.match(verbCodeFiles[0]!, /^0000000030\.0000\.notify\.[a-f0-9]{12}\.moo$/);

    const coreCandidates = parseJsonl(await readFile(join(outputDir, "core_candidates.jsonl"), "utf8"));
    assert.ok(coreCandidates.some((candidate) => candidate.symbol === "$grid_utils" && candidate.target === "#30"));

    const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    const objects = parseJsonl(await readFile(join(outputDir, "objects.jsonl"), "utf8"));
    const verbs = parseJsonl(await readFile(join(outputDir, "verbs.jsonl"), "utf8"));
    const gridUtils = objects.find((object) => object.id === "#30");
    assert.deepEqual(gridUtils.flags, ["programmer", "fertile"]);
    assert.deepEqual(verbs[0].permissions, ["read", "write", "execute"]);
    assert.deepEqual(verbs[0].prepositions, ["none"]);
    assert.equal(verbs[0].id, "#30:0");
    assert.equal(verbs[0].hasProgram, true);

    const password = values.find((value) => value.name === "password");
    assert.equal(password.value.redacted, true);
    assert.equal(password.value.reason, "password-property");

    for (const name of ["mail", "messages", "notes", "token", "history", "log"]) {
      const value = values.find((record) => record.name === name);
      assert.ok(value, `expected ${name}`);
      assert.equal(value.value.redacted, false);
      assert.equal(typeof value.value.value, "string");
    }

    const clear = values.find((record) => record.object === "#20" && record.propertyIndex === 5);
    assert.equal(clear.value.type, "clear");
    assert.equal(clear.owner, undefined);

    const validation = await validateToastStuntDb(outputDir);
    assert.equal(validation.valid, true);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("preserves password values when redaction is disabled", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await extractToastStuntDb({
      inputPath: resolve("test/fixtures/tiny.db"),
      outputDir,
      overwrite: true,
      redactPasswordProperties: false
    });

    const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    const password = values.find((value) => value.name === "password");
    assert.equal(password.value.redacted, false);
    assert.equal(password.value.type, "string");
    assert.equal(password.value.value, "secret-value");
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("CLI --no-redact-password-properties preserves password values", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await execFileAsync(process.execPath, [
      "dist/src/cli.js",
      "test/fixtures/tiny.db",
      "--out",
      outputDir,
      "--overwrite",
      "--quiet",
      "--no-redact-password-properties"
    ]);

    const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    const password = values.find((value) => value.name === "password");
    assert.equal(password.value.redacted, false);
    assert.equal(password.value.value, "secret-value");
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("CLI --pretty keeps JSONL valid", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await execFileAsync(process.execPath, [
      "dist/src/cli.js",
      "test/fixtures/tiny.db",
      "--out",
      outputDir,
      "--overwrite",
      "--quiet",
      "--pretty"
    ]);

    const validation = await validateToastStuntDb(outputDir);
    assert.equal(validation.valid, true);
    const firstObjectLine = (await readFile(join(outputDir, "objects.jsonl"), "utf8")).split("\n")[0];
    assert.doesNotThrow(() => JSON.parse(firstObjectLine!));
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("inspects fixture without full extraction", async () => {
  const result = await inspectToastStuntDb(resolve("test/fixtures/tiny.db"));
  assert.equal(result.objectSectionDetected, true);
  assert.equal(result.programmedVerbSectionDetected, true);
  assert.equal(result.objectCount, 5);
  assert.equal(result.programmedVerbCount, 1);
});

test("extracts native Format 17 fixture", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    const result = await extractToastStuntDb({
      inputPath: resolve("test/fixtures/native-small.db"),
      outputDir,
      overwrite: true
    });

    assert.equal(result.stats.objects, 2);
    assert.equal(result.stats.verbs, 1);
    assert.equal(result.stats.programmedVerbs, 1);
    assert.equal(result.stats.verbCodeFilesWritten, 1);
    assert.equal(result.stats.propertyValues, 1);

    const propertyValues = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    assert.deepEqual(propertyValues.map((value) => value.name), ["grid_utils"]);
    assert.equal(propertyValues[0].propertyIndex, 0);
    assert.equal(propertyValues[0].value.object, "#1");

    const coreCandidates = parseJsonl(await readFile(join(outputDir, "core_candidates.jsonl"), "utf8"));
    assert.deepEqual(coreCandidates[0], {
      kind: "core_candidate",
      symbol: "$grid_utils",
      property: "grid_utils",
      sourceObject: "#0",
      target: "#1",
      confidence: "object-property-on-root"
    });
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("inspects native Format 17 fixture through programmed verb count", async () => {
  const result = await inspectToastStuntDb(resolve("test/fixtures/native-small.db"));
  assert.equal(result.objectSectionDetected, true);
  assert.equal(result.programmedVerbSectionDetected, true);
  assert.equal(result.objectCount, 2);
  assert.equal(result.programmedVerbCount, 1);
  assert.deepEqual(result.warnings, []);
});

test("validate accepts DB files and reports corrupt line numbers", async () => {
  const valid = await validateToastStuntDb(resolve("test/fixtures/tiny.db"));
  assert.equal(valid.valid, true);
  assert.equal(valid.stats?.objects, 5);

  const corrupt = await validateToastStuntDb(resolve("test/fixtures/corrupt.db"));
  assert.equal(corrupt.valid, false);
  assert.equal(corrupt.errors[0]?.section, "objects");
  assert.equal(corrupt.errors[0]?.line, 4);
});

test("configured string truncation preserves parser alignment", async () => {
  const fixturePath = join(await mkdtemp(join(tmpdir(), "toaststunt-fixture-")), "large.db");
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await writeFile(fixturePath, fixtureDb([
      objectRecord({
        id: 1,
        name: "Large",
        parents: "-",
        properties: ["log"],
        values: [{ index: 0, raw: "\"abcdefghijklmnopqrstuvwxyz\"", owner: "#2", perms: 5 }]
      })
    ]), "utf8");

    await extractToastStuntDb({
      inputPath: fixturePath,
      outputDir,
      overwrite: true,
      maxStringBytes: 5
    });

    const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    assert.equal(values[0].value.value, "abcde");
    assert.equal(values[0].value.truncated, true);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
    await rm(join(fixturePath, ".."), { recursive: true, force: true });
  }
});

test("multiple parents produce computed-multiple-inheritance property confidence", async () => {
  const fixturePath = join(await mkdtemp(join(tmpdir(), "toaststunt-fixture-")), "multi.db");
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await writeFile(fixturePath, fixtureDb([
      objectRecord({
        id: 10,
        name: "Parent A",
        parents: "-",
        children: "#20",
        properties: ["alpha"],
        values: []
      }),
      objectRecord({
        id: 11,
        name: "Parent B",
        parents: "-",
        children: "#20",
        properties: ["beta"],
        values: []
      }),
      objectRecord({
        id: 20,
        name: "Child",
        parents: "#10 #11",
        properties: [],
        values: [
          { index: 0, raw: "\"a\"", owner: "#2", perms: 5 },
          { index: 1, raw: "\"b\"", owner: "#2", perms: 5 }
        ]
      })
    ]), "utf8");

    await extractToastStuntDb({ inputPath: fixturePath, outputDir, overwrite: true });
    const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    const childValues = values.filter((value) => value.object === "#20");
    assert.deepEqual(childValues.map((value) => value.name), ["alpha", "beta"]);
    assert.deepEqual(childValues.map((value) => value.nameConfidence), [
      "computed-multiple-inheritance",
      "computed-multiple-inheritance"
    ]);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
    await rm(join(fixturePath, ".."), { recursive: true, force: true });
  }
});

test("effective property names use object definitions before inherited definitions", async () => {
  const fixturePath = join(await mkdtemp(join(tmpdir(), "toaststunt-fixture-")), "self-first.db");
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await writeFile(fixturePath, fixtureDb([
      objectRecord({
        id: 10,
        name: "Root",
        parents: "-",
        children: "#20",
        properties: ["key", "aliases", "description", "object_size"],
        values: []
      }),
      objectRecord({
        id: 20,
        name: "System",
        parents: "#10",
        properties: ["command_utils"],
        values: [
          { index: 0, raw: "#56", owner: "#2", perms: 5 },
          { index: 1, raw: "\"root-key\"", owner: "#2", perms: 5 }
        ]
      })
    ]), "utf8");

    await extractToastStuntDb({ inputPath: fixturePath, outputDir, overwrite: true });
    const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    const childValues = values.filter((value) => value.object === "#20");
    assert.deepEqual(childValues.map((value) => value.name), ["command_utils", "key"]);
    assert.equal(childValues[0].nameConfidence, "direct");
    assert.equal(childValues[0].value.object, "#56");
  } finally {
    await rm(outputDir, { recursive: true, force: true });
    await rm(join(fixturePath, ".."), { recursive: true, force: true });
  }
});

test("core candidates emit DB-level #0 object refs without resolving code references", async () => {
  const fixturePath = join(await mkdtemp(join(tmpdir(), "toaststunt-fixture-")), "core.db");
  const outputDir = await mkdtemp(join(tmpdir(), "toaststunt-extract-"));
  try {
    await writeFile(fixturePath, [
      "TOASTSTUNT-DB-EXTRACTOR-FIXTURE 1",
      "objects",
      "2",
      objectRecord({
        id: 0,
        name: "System Object",
        parents: "-",
        children: "#20",
        properties: ["string_utils", "some_collection"],
        values: [
          { index: 0, raw: "#20", owner: "#2", perms: 5 },
          { index: 1, raw: "[#1,#2,#3]", owner: "#2", perms: 5 }
        ]
      }),
      [
        "20",
        "String Utils",
        "0",
        "#2",
        "#-1",
        "1",
        "#0",
        "-",
        "-",
        "1",
        "trim|#2|13|0",
        "0",
        "0"
      ].join("\n"),
      "programmed_verbs",
      "1",
      "#20:0",
      "$string_utils:trim(foo);",
      ".",
      ""
    ].join("\n"), "utf8");

    await extractToastStuntDb({ inputPath: fixturePath, outputDir, overwrite: true });

    const coreCandidates = parseJsonl(await readFile(join(outputDir, "core_candidates.jsonl"), "utf8"));
    assert.deepEqual(coreCandidates, [
      {
        kind: "core_candidate",
        symbol: "$string_utils",
        property: "string_utils",
        sourceObject: "#0",
        target: "#20",
        confidence: "object-property-on-root"
      },
      {
        kind: "core_collection_candidate",
        symbol: "$some_collection",
        property: "some_collection",
        sourceObject: "#0",
        objectRefs: ["#1", "#2", "#3"],
        confidence: "collection-property-on-root"
      }
    ]);

    const propertyValues = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    const stringUtils = propertyValues.find((value) => value.object === "#0" && value.name === "string_utils");
    assert.equal(stringUtils.value.type, "object");
    assert.equal(stringUtils.value.object, "#20");
    assert.deepEqual(stringUtils.value.objectRefs, ["#20"]);

    const joinedOutput = [
      await readFile(join(outputDir, "core_candidates.jsonl"), "utf8"),
      await readFile(join(outputDir, "property_values.jsonl"), "utf8"),
      await readFile(join(outputDir, "verbs.jsonl"), "utf8")
    ].join("\n");
    assert.equal(joinedOutput.includes("#20:trim"), false);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
    await rm(join(fixturePath, ".."), { recursive: true, force: true });
  }
});

function parseJsonl(text: string): any[] {
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function fixtureDb(objects: string[]): string {
  return [
    "TOASTSTUNT-DB-EXTRACTOR-FIXTURE 1",
    "objects",
    String(objects.length),
    ...objects,
    "programmed_verbs",
    "0",
    ""
  ].join("\n");
}

function objectRecord(input: {
  id: number;
  name: string;
  parents: string;
  children?: string;
  properties: string[];
  values: Array<{ index: number; raw: string; owner: string; perms: number }>;
}): string {
  return [
    String(input.id),
    input.name,
    "0",
    "#2",
    "#-1",
    "1",
    input.parents,
    input.children ?? "-",
    "-",
    "0",
    String(input.properties.length),
    ...input.properties,
    String(input.values.length),
    ...input.values.flatMap((value) => [String(value.index), value.raw, value.owner, String(value.perms)])
  ].join("\n");
}

test("native inspection, validation and extraction accept spaced and compact recycled headers", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-recycled-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  const outputDir = join(root, "extract");
  const fixture = await readFile(resolve("test/fixtures/native-small.db"), "utf8");
  // Keep the programmed verb after both recycled slots to detect any loss of alignment.
  const checkpoint = fixture.replace("\n2\n#0\n", "\n4\n#0\n")
    .replace("\n0\n1\n#1:0\n", "\n# 2 recycled\n#3 recycled\n0\n1\n#1:0\n");
  await writeFile(inputPath, checkpoint);

  const inspected = await inspectToastStuntDb(inputPath);
  assert.deepEqual(inspected.warnings, []);
  assert.equal(inspected.objectCount, 4);
  assert.equal(inspected.programmedVerbCount, 1);
  const validated = await validateToastStuntDb(inputPath);
  assert.deepEqual(validated.errors, []);
  assert.equal(validated.stats?.recycledObjectCount, 2);
  const result = await extractToastStuntDb({ inputPath, outputDir });
  assert.equal(result.stats.fatalErrorCount, 0);
  assert.equal(result.stats.objectCount, 4);
  assert.equal(result.stats.recycledObjectCount, 2);
  assert.equal(result.stats.verbCodeFileCount, 1);
  const objects = parseJsonl(await readFile(join(outputDir, "objects.jsonl"), "utf8"));
  assert.deepEqual(objects.map(o => [o.id, o.recycled]), [
    ["#0", false], ["#1", false], ["#2", true], ["#3", true]
  ]);
  const verbs = parseJsonl(await readFile(join(outputDir, "verbs.jsonl"), "utf8"));
  assert.equal(verbs[0].id, "#1:0");
  assert.equal((await validateToastStuntDb(outputDir)).valid, true);
  assert.equal(await readFile(inputPath, "utf8"), checkpoint);
});

test("native object table detection accepts either spacing for recycled object zero", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-zero-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  for (const first of ["#0 recycled", "# 0 recycled"]) {
    await writeFile(inputPath, ["** LambdaMOO Database, Format Version 17 **", "0", "1", first, "0", "0", ""].join("\n"));
    assert.equal((await inspectToastStuntDb(inputPath)).objectCount, 1);
    assert.equal((await validateToastStuntDb(inputPath)).valid, true);
  }
});

test("malformed object headers still fail at the offending line", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-bad-header-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  for (const header of ["# 1", "# 1 garbage", "# 1 recycled extra", "#abc recycled"]) {
    await writeFile(inputPath, ["** LambdaMOO Database, Format Version 17 **", "0", "2", "#0 recycled", header, "0", "0", ""].join("\n"));
    assert.match((await inspectToastStuntDb(inputPath)).warnings[0]!, /Expected object id at line 5/);
    const validation = await validateToastStuntDb(inputPath);
    assert.equal(validation.valid, false);
    assert.equal(validation.errors[0]?.line, 5);
  }
});

test("native object batches continue through anonymous objects before verb programs", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-batches-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  const outputDir = join(root, "extract");
  const fixture = await readFile(resolve("test/fixtures/native-small.db"), "utf8");
  const anonymous = (id: number) => [
    `#${id}`, "Anonymous", 0, 1, 1, -1, 0, 0, 4, 0, 4, 0, 4, 0,
    0, 1, "link", 1, 12, 4, 1, 5
  ].join("\n");
  const batches = [2, anonymous(2), anonymous(3), 1, anonymous(4), 0].join("\n");
  await writeFile(inputPath, fixture.replace("\n0\n1\n#1:0\n", `\n${batches}\n1\n#1:0\n`));

  const inspected = await inspectToastStuntDb(inputPath);
  assert.deepEqual(inspected.warnings, []);
  assert.equal(inspected.objectCount, 5);
  assert.equal(inspected.programmedVerbCount, 1);
  const validation = await validateToastStuntDb(inputPath);
  assert.equal(validation.valid, true);
  assert.equal(validation.stats?.objectCount, 5);
  const result = await extractToastStuntDb({ inputPath, outputDir });
  assert.deepEqual(result.errors, []);
  assert.equal(result.stats.objectCount, 5);
  assert.equal(result.stats.verbCodeFileCount, 1);
  const objects = parseJsonl(await readFile(join(outputDir, "objects.jsonl"), "utf8"));
  assert.deepEqual(objects.map(o => o.id), ["#0", "#1", "#2", "#3", "#4"]);
  const values = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
  assert.deepEqual(values.slice(1).map(v => [v.name, v.value.object]), Array(3).fill(["link", "#4"]));
  assert.equal((await validateToastStuntDb(outputDir)).valid, true);
});

test("invalid and truncated native object batches report the failing line", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-batch-error-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  for (const [tail, line] of [["-1", 5], ["bad", 5], ["2\n# 1 recycled", 6]] as const) {
    await writeFile(inputPath, ["** LambdaMOO Database, Format Version 17 **", "0", "1", "#0 recycled", tail, ""].join("\n"));
    assert.equal((await inspectToastStuntDb(inputPath)).objectSectionDetected, false);
    const validation = await validateToastStuntDb(inputPath);
    assert.equal(validation.valid, false);
    assert.equal(validation.errors[0]?.line, line);
    assert.equal(validation.errors[0]?.section, "objects");
  }
});

test("late native errors reach the caller and fail the quiet extraction CLI", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-late-error-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  const outputDir = join(root, "extract");
  const fixture = await readFile(resolve("test/fixtures/native-small.db"), "utf8");
  await writeFile(inputPath, fixture.replace("#1:0\n", "bad-header\n"));
  await assert.rejects(execFileAsync(process.execPath, [
    "dist/src/cli.js", inputPath, "--out", outputDir, "--quiet"
  ]), { code: 1, stderr: /line \d+/ });
  const result = await extractToastStuntDb({ inputPath, outputDir, overwrite: true });
  assert.equal(result.stats.fatalErrorCount, 1);
  assert.match(result.errors![0]!.message, /Invalid programmed verb header/);
  const validation = await validateToastStuntDb(outputDir);
  assert.equal(validation.valid, false);
  assert.deepEqual(validation.errors, result.errors);
  assert.deepEqual(parseJsonl(await readFile(join(outputDir, "errors.jsonl"), "utf8")), result.errors);
  assert.equal((await readdir(outputDir)).includes(".property_values.raw.jsonl"), false);
});

test("reference extraction preserves native slots and root mappings without scalar payloads", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-refs-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  const fixture = await readFile(resolve("test/fixtures/native-small.db"), "utf8");
  const slots = [
    ["message", 2, "private message"], ["unused", 5], ["grid_utils", 12, 1],
    ["members", 4, 3, 1, 1, 10, 1, 2, "private key", 1, 2, 1, 1],
    ["registry", 10, 1, 1, 3, 2, "private value"], ["empty", 4, 0],
    ["PassWord", 4, 1, 1, 9]
  ];
  const block = [slots.length, ...slots.map(s => s[0]), slots.length, ...slots.flatMap(s => [...s.slice(1), 2, 5])];
  await writeFile(inputPath, fixture.replace("\n1\ngrid_utils\n1\n1\n1\n2\n5\n", "\n" + block.join("\n") + "\n"));
  const outputDir = join(root, "refs");
  const full = join(root, "full");
  const result = await extractToastStuntDb({ inputPath, outputDir, propertyValueMode: "references" });
  assert.deepEqual(result.errors, []);
  assert.equal(result.stats.propertyValueCount, 5);
  await extractToastStuntDb({ inputPath, outputDir: full });
  for (const name of ["core_candidates", "verbs", "objects", "properties"]) {
    assert.equal(await readFile(join(outputDir, name + ".jsonl"), "utf8"), await readFile(join(full, name + ".jsonl"), "utf8"));
  }
  const values = await readFile(join(outputDir, "property_values.jsonl"), "utf8");
  assert.doesNotMatch(values, /private|"items"|"entries"|#9/);
  const rows = parseJsonl(values);
  assert.deepEqual(rows.map(row => row.propertyIndex), [2, 3, 4, 5, 6]);
  assert.equal(rows[0].name, "grid_utils");
  assert.equal(rows[0].value.object, "#1");
  assert.deepEqual(rows[1].value.objectRefs, ["#1", "#2"]);
  assert.deepEqual(rows[2].value.objectRefs, ["#3"]);
  assert.deepEqual(rows[3].value.objectRefs, []);
  assert.equal(rows[4].value.redacted, true);
  assert.equal(JSON.parse(await readFile(join(outputDir, "manifest.json"), "utf8")).options.propertyValueMode, "references");
  assert.equal((await validateToastStuntDb(outputDir)).valid, true);
  for (const limits of [{ maxValueDepth: 1 }, { maxCollectionItems: 1 }]) {
    await extractToastStuntDb({ inputPath, outputDir, overwrite: true, propertyValueMode: "references", ...limits });
    const limited = parseJsonl(await readFile(join(outputDir, "property_values.jsonl"), "utf8"));
    assert.deepEqual(limited[1].value.objectRefs, ["#1"]);
    assert.equal(limited[1].value.truncated, "maxCollectionItems" in limits);
  }
});

test("property modes select compatible outputs and reject conflicting options", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-modes-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = resolve("test/fixtures/tiny.db");
  const outputDir = join(root, "output");
  const args = [resolve("dist/src/cli.js"), inputPath, "--out", outputDir, "--overwrite"];
  for (const option of [["--property-mode", "none"], ["--no-property-values"], ["--property-mode", "references"], ["--include-property-values"]]) {
    await execFileAsync(process.execPath, [...args, ...option]);
    const values = await readFile(join(outputDir, "property_values.jsonl"), "utf8");
    const mode = JSON.parse(await readFile(join(outputDir, "manifest.json"), "utf8")).options.propertyValueMode;
    if (option.includes("references")) {
      assert.equal(mode, "references");
      assert.match(values, /grid_utils/);
      assert.doesNotMatch(values, /"items"|"token"/);
    } else if (option.includes("--include-property-values")) {
      assert.equal(mode, "full");
      assert.match(values, /"token"/);
    } else {
      assert.equal(mode, "none");
      assert.equal(values, "");
      assert.equal(await readFile(join(outputDir, "core_candidates.jsonl"), "utf8"), "");
    }
  }
  await assert.rejects(execFileAsync(process.execPath, [...args, "--property-mode", "invalid"]));
  await assert.rejects(execFileAsync(process.execPath, [...args, "--property-mode", "references", "--no-property-values"]));
  await assert.rejects(extractToastStuntDb({ inputPath, outputDir, propertyValueMode: "references", includePropertyValues: false }), /Conflicting/);
});

test("chunked checkpoint input handles split CRLF, UTF-8, long lines and missing final newline", async t => {
  const root = await mkdtemp(join(tmpdir(), "toaststunt-lines-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "lines");
  const { LineReader } = await import("../../src/reader/LineReader.js");
  const prefix = "a".repeat(65535);
  const long = "é".repeat(100000);
  await writeFile(path, prefix + "\r\n\n" + long + "\rfinal");
  const lines = [];
  for await (const line of new LineReader(path)) lines.push(line);
  assert.deepEqual(lines, [prefix, "", long, "final"]);
});

test("nonnegative section counts are required even when values are skipped", async t => {
  const root = await mkdtemp(join(tmpdir(), "toast-count-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  const outputDir = join(root, "extract");
  const db = await readFile(resolve("test/fixtures/native-small.db"), "utf8");
  for (const corrupt of [db.replace("\n1\n#1:0", "\n-1\n#1:0"), db.replace("\n4\n0\n", "\n4\n-1\n")]) {
    await writeFile(inputPath, corrupt);
    assert.equal((await inspectToastStuntDb(inputPath)).objectSectionDetected, false);
    assert.equal((await validateToastStuntDb(inputPath)).valid, false);
    const result = await extractToastStuntDb({ inputPath, outputDir, overwrite: true, propertyValueMode: "references" });
    assert.equal(result.stats.fatalErrorCount, 1);
    assert.match(result.errors![0]!.message, /nonnegative/);
  }
});

test("password redaction and validation follow case-insensitive MOO property names", async t => {
  const root = await mkdtemp(join(tmpdir(), "toast-redact-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputPath = join(root, "checkpoint");
  const outputDir = join(root, "extract");
  await writeFile(inputPath, (await readFile(resolve("test/fixtures/tiny.db"), "utf8")).replace("password", "PassWord"));
  const result = await extractToastStuntDb({ inputPath, outputDir });
  assert.equal(result.stats.passwordPropertiesRedacted, 1);
  assert.doesNotMatch(await readFile(join(outputDir, "property_values.jsonl"), "utf8"), /secret-value/);
  assert.equal((await validateToastStuntDb(outputDir)).valid, true);
  await extractToastStuntDb({ inputPath, outputDir, overwrite: true, redactPasswordProperties: false });
  assert.equal((await validateToastStuntDb(outputDir)).valid, false);
});
