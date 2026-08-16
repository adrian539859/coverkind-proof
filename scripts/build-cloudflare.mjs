import { spawnSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = join(projectRoot, ".open-next");
const openNextCli = join(
  projectRoot,
  "node_modules",
  "@opennextjs",
  "cloudflare",
  "dist",
  "cli",
  "index.js",
);
const localEnvNames = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
];

function parseLocalValues(contents) {
  return contents
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const separator = line.indexOf("=");
      const key = line.slice(0, separator).trim().replace(/^export\s+/, "");
      const rawValue = line.slice(separator + 1).trim();
      const value = rawValue.replace(/^(['"])(.*)\1$/, "$2");
      return { key, value };
    })
    .filter(({ value }) => value.length > 0);
}

function outputFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...outputFiles(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

const hiddenEnvFiles = [];
const localValues = [];

try {
  for (const name of localEnvNames) {
    const source = join(projectRoot, name);
    if (!existsSync(source) || !statSync(source).isFile()) continue;

    localValues.push(...parseLocalValues(readFileSync(source, "utf8")));
    const backup = `${source}.coverkind-build-backup-${process.pid}`;
    if (existsSync(backup)) throw new Error(`Temporary environment backup already exists: ${backup}`);
    renameSync(source, backup);
    hiddenEnvFiles.push({ source, backup });
  }

  const build = spawnSync(process.execPath, [openNextCli, "build"], {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
  });
  if (build.error) throw build.error;
  if (build.status !== 0) process.exitCode = build.status ?? 1;
} finally {
  for (const { source, backup } of hiddenEnvFiles.reverse()) {
    if (existsSync(backup)) renameSync(backup, source);
  }
}

if (process.exitCode) process.exit(process.exitCode);

const leaks = [];
for (const path of outputFiles(outputRoot)) {
  const bytes = readFileSync(path);
  for (const { key, value } of localValues) {
    if (bytes.includes(Buffer.from(value))) {
      leaks.push(`${key} in ${relative(projectRoot, path)}`);
    }
  }
}

if (leaks.length > 0) {
  throw new Error(`Cloudflare build contains local environment values:\n${leaks.join("\n")}`);
}

console.log(`Secret scan passed: ${localValues.length} local values are absent from .open-next.`);
