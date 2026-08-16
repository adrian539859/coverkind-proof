#!/usr/bin/env node

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, extname } from "node:path";
import sharp from "sharp";

const ROOT = resolve(import.meta.dirname, "..");
const DEMO_DIR = resolve(ROOT, "public/demo");
const SOURCE_PATH = resolve(DEMO_DIR, "mina-original-v2.png");
const API_BASE = "https://yce-api-01.makeupar.com/s2s/v2.0";
const CONCERNS = ["acne", "redness", "age_spot", "dark_circle_v2"];
const SHADE = "#DBA78F";
const PRESETS = {
  control: 0,
  veil: 30,
  balance: 65,
  full: 100,
};

function parseEnv(source) {
  const values = {};
  for (const line of source.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

async function loadApiKey() {
  if (process.env.YOUCAM_API_KEY) return process.env.YOUCAM_API_KEY;
  const env = parseEnv(await readFile(resolve(ROOT, ".env"), "utf8"));
  if (!env.YOUCAM_API_KEY) throw new Error("YOUCAM_API_KEY is missing from .env");
  return env.YOUCAM_API_KEY;
}

async function apiFetch(path, apiKey, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.status >= 400) {
    const message = payload.error_message || payload.error || payload.error_code || response.statusText;
    throw new Error(`${path} failed (${response.status}): ${message}`);
  }
  return payload;
}

async function uploadSource(apiKey, source) {
  const registered = await apiFetch("/file", apiKey, {
    method: "POST",
    body: JSON.stringify({
      files: [
        {
          content_type: "image/png",
          file_name: "coverkind-mina.png",
          file_size: source.byteLength,
        },
      ],
    }),
  });

  const file = registered?.data?.files?.[0];
  const request = file?.requests?.[0];
  if (!file?.file_id || !request?.url) throw new Error("File API did not return file_id and upload URL");

  const uploadResponse = await fetch(request.url, {
    method: request.method || "PUT",
    headers: request.headers || { "Content-Type": "image/png" },
    body: source,
  });
  if (!uploadResponse.ok) throw new Error(`Presigned upload failed (${uploadResponse.status})`);
  return file.file_id;
}

async function startTask(apiKey, kind, body) {
  const payload = await apiFetch(`/task/${kind}`, apiKey, {
    method: "POST",
    body: JSON.stringify(body),
  });
  const taskId = payload?.data?.task_id;
  if (!taskId) throw new Error(`${kind} did not return a task_id`);
  return taskId;
}

async function pollTask(apiKey, kind, taskId, timeoutMs = 150_000) {
  const startedAt = Date.now();
  let attempt = 0;
  while (Date.now() - startedAt < timeoutMs) {
    attempt += 1;
    const payload = await apiFetch(`/task/${kind}/${encodeURIComponent(taskId)}`, apiKey);
    const state = payload?.data?.task_status;
    if (state === "success") return payload;
    if (state === "error" || state === "failed") {
      throw new Error(`${kind} task failed: ${payload?.data?.error_message || payload?.data?.error || "unknown error"}`);
    }
    process.stdout.write(`\r${kind}: ${state || "queued"} · poll ${attempt}`);
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 2_500));
  }
  throw new Error(`${kind} task timed out after ${Math.round(timeoutMs / 1000)} seconds`);
}

function makeupEffects(coverage) {
  const effects = [
    {
      category: "skin_smooth",
      skinSmoothStrength: 0,
      skinSmoothColorIntensity: 0,
    },
  ];
  if (coverage > 0) {
    effects.push({
      category: "foundation",
      palettes: [
        {
          color: SHADE,
          colorIntensity: 90,
          glowIntensity: 8,
          coverageIntensity: coverage,
        },
      ],
    });
  }
  return effects;
}

function extractResultUrl(payload) {
  const results = payload?.data?.results;
  if (typeof results?.url === "string") return results.url;
  if (typeof results?.download_url === "string") return results.download_url;
  if (Array.isArray(results)) {
    const item = results.find((entry) => typeof entry?.url === "string" || typeof entry?.download_url === "string");
    return item?.url || item?.download_url;
  }
  throw new Error("Task succeeded without a result URL");
}

async function downloadImage(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download result (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

async function normalizePng(buffer, outputPath) {
  await sharp(buffer).resize(960, 960, { fit: "fill" }).png({ compressionLevel: 9 }).toFile(outputPath);
}

async function makeConcernOverlay(maskBuffer, outputPath) {
  const { data, info } = await sharp(maskBuffer)
    .resize(960, 960, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alphaIsUseful = data.filter((_, index) => index % 4 === 3 && data[index] < 250).length > info.width * info.height * 0.01;
  const overlay = Buffer.alloc(info.width * info.height * 4);

  for (let pixel = 0; pixel < info.width * info.height; pixel += 1) {
    const source = pixel * 4;
    const luminance = Math.round(data[source] * 0.2126 + data[source + 1] * 0.7152 + data[source + 2] * 0.0722);
    const maskAlpha = alphaIsUseful ? data[source + 3] : luminance;
    overlay[source] = 255;
    overlay[source + 1] = 92;
    overlay[source + 2] = 69;
    overlay[source + 3] = Math.round(maskAlpha * 0.72);
  }

  await sharp(overlay, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
}

async function makeChangeOverlay(controlPath, resultPath, outputPath) {
  const control = await sharp(controlPath).ensureAlpha().raw().toBuffer();
  const result = await sharp(resultPath).ensureAlpha().raw().toBuffer();
  const overlay = Buffer.alloc(960 * 960 * 4);

  for (let pixel = 0; pixel < 960 * 960; pixel += 1) {
    const index = pixel * 4;
    const delta = Math.sqrt(
      (control[index] - result[index]) ** 2 +
        (control[index + 1] - result[index + 1]) ** 2 +
        (control[index + 2] - result[index + 2]) ** 2,
    );
    const alpha = Math.max(0, Math.min(185, Math.round((delta - 7) * 5.2)));
    overlay[index] = delta > 25 ? 255 : 200;
    overlay[index + 1] = delta > 25 ? 92 : 243;
    overlay[index + 2] = delta > 25 ? 69 : 107;
    overlay[index + 3] = alpha;
  }

  await sharp(overlay, { raw: { width: 960, height: 960, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
}

async function makeDisplayAssets() {
  const sources = {
    "original-v2": "original-v2",
    control: "control",
    veil: "veil",
    balance: "balance",
    full: "full",
  };
  for (const [sourceName, outputName] of Object.entries(sources)) {
    await sharp(resolve(DEMO_DIR, `mina-${sourceName}.png`))
      .webp({ quality: 88, smartSubsample: true })
      .toFile(resolve(DEMO_DIR, `mina-${outputName}.webp`));
  }
}

async function main() {
  await mkdir(resolve(DEMO_DIR, "masks"), { recursive: true });
  if (process.argv.includes("--overlays-only")) {
    const rednessMask = await readFile(resolve(DEMO_DIR, "masks/redness.png"));
    await makeConcernOverlay(rednessMask, resolve(DEMO_DIR, "mina-concern.png"));
    await makeChangeOverlay(
      resolve(DEMO_DIR, "mina-control.png"),
      resolve(DEMO_DIR, "mina-veil.png"),
      resolve(DEMO_DIR, "mina-change.png"),
    );
    await makeChangeOverlay(
      resolve(DEMO_DIR, "mina-control.png"),
      resolve(DEMO_DIR, "mina-balance.png"),
      resolve(DEMO_DIR, "mina-change-balance.png"),
    );
    await makeChangeOverlay(
      resolve(DEMO_DIR, "mina-control.png"),
      resolve(DEMO_DIR, "mina-full.png"),
      resolve(DEMO_DIR, "mina-change-full.png"),
    );
    await makeDisplayAssets();
    console.log("Local concern and change overlays refreshed without using API units.");
    return;
  }
  const apiKey = await loadApiKey();
  const source = await readFile(SOURCE_PATH);
  console.log("Preparing CoverKind demo with one uploaded synthetic portrait.");
  const fileId = await uploadSource(apiKey, source);
  console.log("Source uploaded. Starting Skin Analysis and controlled VTO tasks.");

  const skinTaskId = await startTask(apiKey, "skin-analysis", {
    src_file_id: fileId,
    dst_actions: CONCERNS,
    miniserver_args: { enable_mask_overlay: false },
    format: "json",
  });

  const makeupTaskIds = {};
  for (const [name, coverage] of Object.entries(PRESETS)) {
    makeupTaskIds[name] = await startTask(apiKey, "makeup-vto", {
      src_file_id: fileId,
      effects: makeupEffects(coverage),
      version: "1.0",
    });
  }

  const skinResult = await pollTask(apiKey, "skin-analysis", skinTaskId);
  process.stdout.write("\n");
  const makeupResults = {};
  for (const [name, taskId] of Object.entries(makeupTaskIds)) {
    makeupResults[name] = await pollTask(apiKey, "makeup-vto", taskId);
    process.stdout.write("\n");
  }

  const outputs = skinResult?.data?.results?.output || [];
  const concernManifest = {};
  for (const output of outputs) {
    if (!CONCERNS.includes(output?.type)) continue;
    const maskUrl = output?.mask_urls?.[0];
    if (!maskUrl) continue;
    const maskBuffer = await downloadImage(maskUrl);
    const maskPath = resolve(DEMO_DIR, "masks", `${output.type}.png`);
    await normalizePng(maskBuffer, maskPath);
    concernManifest[output.type] = {
      rawScore: output.raw_score,
      uiScore: output.ui_score,
      mask: `/demo/masks/${output.type}.png`,
    };
  }

  const selectedMask = concernManifest.redness?.mask || Object.values(concernManifest)[0]?.mask;
  if (!selectedMask) throw new Error("Skin Analysis returned no downloadable masks");
  const selectedMaskBuffer = await readFile(resolve(ROOT, "public", selectedMask.slice(1)));
  await makeConcernOverlay(selectedMaskBuffer, resolve(DEMO_DIR, "mina-concern.png"));

  for (const [name, result] of Object.entries(makeupResults)) {
    const image = await downloadImage(extractResultUrl(result));
    await normalizePng(image, resolve(DEMO_DIR, `mina-${name}.png`));
  }

  await makeChangeOverlay(
    resolve(DEMO_DIR, "mina-control.png"),
    resolve(DEMO_DIR, "mina-veil.png"),
    resolve(DEMO_DIR, "mina-change.png"),
  );
  await makeChangeOverlay(
    resolve(DEMO_DIR, "mina-control.png"),
    resolve(DEMO_DIR, "mina-balance.png"),
    resolve(DEMO_DIR, "mina-change-balance.png"),
  );
  await makeChangeOverlay(
    resolve(DEMO_DIR, "mina-control.png"),
    resolve(DEMO_DIR, "mina-full.png"),
    resolve(DEMO_DIR, "mina-change-full.png"),
  );
  await makeDisplayAssets();

  const manifest = {
    generatedAt: new Date().toISOString(),
    subject: { name: "Mina", synthetic: true, source: "/demo/mina-original-v2.png" },
    analysis: {
      engine: "skin-analysis-v2.1",
      taskId: skinTaskId,
      selected: concernManifest.redness ? "redness" : Object.keys(concernManifest)[0],
      concerns: concernManifest,
    },
    makeup: {
      engine: "makeup-vto-v1.0",
      product: "foundation",
      shade: SHADE,
      smoothing: 0,
      brightness: 0,
      presets: Object.fromEntries(
        Object.entries(PRESETS).map(([name, coverage]) => [name, { coverage, image: `/demo/mina-${name}.png` }]),
      ),
    },
    units: 13,
    limitations: [
      "Concern masks audit the result and do not control makeup placement.",
      "Image-change heuristics do not measure concealment efficacy.",
      "Smoothing and brightness controls were explicitly set to zero; the rendering engine may still balance light.",
    ],
  };

  await writeFile(resolve(DEMO_DIR, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log("Prepared demo complete:");
  console.log("  original + control + veil + balance + full");
  console.log("  four raw masks + concern overlay + change overlay");
  console.log("  public/demo/manifest.json");
}

main().catch((error) => {
  console.error(`Demo preparation failed: ${error.message}`);
  process.exitCode = 1;
});
