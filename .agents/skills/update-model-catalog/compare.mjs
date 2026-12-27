// Compares src/catalog.ts with the HelloCloud docs table and GET /v1/models.
// Reports differences in model IDs, output limits, accepted reasoning efforts,
// context windows, and input types. Changes no file.
//
// Does not compare the model order or `noneMeansLow`, which the docs state in
// prose only.
//
// Exit codes: 0 no differences, 1 differences, 2 the comparison did not run.

const DOCS_URL = "https://router.hello.ai/docs/models/";
const MODELS_URL = "https://api.router.hello.ai/v1/models";

const ID_HEADER = "モデル ID";
const MAX_TOKENS_HEADER = "出力上限";
const EFFORTS_HEADER = "reasoning_effort";
const KNOWN_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh"];

// Loaded inside the `try` below, so that a broken catalog exits with 2, not 1.
let CATALOG;
let FALLBACK_MODELS;
let isExcludedModelId;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  check(response.ok, `GET ${url} failed with HTTP ${response.status}`);
  return response;
}

const cellText = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Returns `{ id → row }` for the chat models in the docs table. */
function parseDocs(html) {
  const tables = (html.match(/<table[\s\S]*?<\/table>/g) ?? [])
    .map((table) =>
      (table.match(/<tr[\s\S]*?<\/tr>/g) ?? []).map((row) =>
        (row.match(/<t[hd][\s>][\s\S]*?<\/t[hd]>/g) ?? []).map(cellText),
      ),
    )
    .filter(([header]) =>
      [ID_HEADER, MAX_TOKENS_HEADER, EFFORTS_HEADER].every((name) =>
        header?.includes(name),
      ),
    );
  check(
    tables.length === 1,
    `Expected one model table in ${DOCS_URL}, found ${tables.length}`,
  );
  const [[header, ...rows]] = tables;
  check(rows.length > 0, "The docs model table has no rows");

  const models = new Map();
  for (const row of rows) {
    check(
      row.length === header.length,
      `Unexpected docs table row: ${row.join(" | ")}`,
    );
    const cell = (name) => row[header.indexOf(name)];
    const id = cell(ID_HEADER);
    check(/^[\w.-]+$/.test(id), `Unexpected model ID in the docs: ${id}`);
    if (isExcludedModelId(id)) continue;

    const maxTokens = cell(MAX_TOKENS_HEADER);
    check(
      /^\d{1,3}(,\d{3})*$/.test(maxTokens),
      `Unexpected output limit for ${id}: ${maxTokens}`,
    );
    const efforts = cell(EFFORTS_HEADER)
      .split("/")
      .map((e) => e.trim());
    check(
      efforts.every((effort) => KNOWN_EFFORTS.includes(effort)),
      `Unexpected reasoning_effort for ${id}: ${cell(EFFORTS_HEADER)}`,
    );
    check(!models.has(id), `Duplicate model ID in the docs: ${id}`);
    models.set(id, {
      maxTokens: Number(maxTokens.replaceAll(",", "")),
      efforts,
    });
  }
  return models;
}

/** Returns `{ id → entry }` for the chat models in the API response. */
function parseApi(body) {
  check(Array.isArray(body?.data), "Unexpected /v1/models response");
  const models = new Map();
  for (const item of body.data) {
    check(
      typeof item?.id === "string",
      "Expected a string id in every /v1/models entry",
    );
    const output = item.architecture?.output_modalities;
    if (isExcludedModelId(item.id) || output?.includes("text") === false) {
      continue;
    }
    const input = item.architecture?.input_modalities;
    // A model the catalog does not list yet may lack these fields.
    check(
      !FALLBACK_MODELS.some((entry) => entry.id === item.id) ||
        (Number.isInteger(item.context_length) && Array.isArray(input)),
      `Expected an integer context_length and an input_modalities array for ${item.id}`,
    );
    models.set(item.id, {
      contextWindow: item.context_length,
      // pi only knows text and image input.
      input: ["text", "image"].filter((type) => input?.includes(type)),
    });
  }
  check(models.size > 0, "/v1/models lists no chat models");
  return models;
}

const sorted = (values) => [...values].sort().join("/");

function compare(docs, api) {
  const differences = [];
  const fallback = new Map(FALLBACK_MODELS.map((entry) => [entry.id, entry]));
  const ids = new Set([
    ...api.keys(),
    ...docs.keys(),
    ...Object.keys(CATALOG),
    ...fallback.keys(),
  ]);

  for (const id of ids) {
    const places = {
      "/v1/models": api.has(id),
      docs: docs.has(id),
      CATALOG: Object.hasOwn(CATALOG, id),
      FALLBACK_MODELS: fallback.has(id),
    };
    const names = (present) =>
      Object.keys(places)
        .filter((name) => places[name] === present)
        .join(", ");
    if (names(false) !== "") {
      differences.push(
        `${id}: in ${names(true)}; missing from ${names(false)}`,
      );
    }

    const differs = (field, ours, theirs) => {
      if (ours !== theirs) {
        differences.push(`${id}: ${field} is ${ours}, source says ${theirs}`);
      }
    };
    const entry = places.CATALOG ? CATALOG[id] : undefined;
    const row = docs.get(id);
    if (entry && row) {
      differs("maxTokens", entry.maxTokens, row.maxTokens);
      differs(
        "reasoningEfforts",
        sorted(entry.reasoningEfforts),
        sorted(row.efforts),
      );
    }
    const offline = fallback.get(id);
    const live = api.get(id);
    if (offline && live) {
      differs("contextWindow", offline.contextWindow, live.contextWindow);
      differs("input", sorted(offline.input), sorted(live.input));
    }
  }
  return differences;
}

try {
  ({ CATALOG, FALLBACK_MODELS, isExcludedModelId } = await import(
    "../../../src/catalog.ts"
  ));
  const docs = parseDocs(await (await get(DOCS_URL)).text());
  const api = parseApi(await (await get(MODELS_URL)).json());
  const differences = compare(docs, api);
  console.log(
    differences.length === 0
      ? `No differences in IDs or compared values (${api.size} chat models). Model order and noneMeansLow were not compared.`
      : differences.join("\n"),
  );
  process.exitCode = differences.length === 0 ? 0 : 1;
} catch (error) {
  console.error(`Comparison did not run: ${error.message}`);
  if (error.cause) console.error(String(error.cause));
  process.exitCode = 2;
}
