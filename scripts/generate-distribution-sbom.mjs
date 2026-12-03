import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeCargoLicenseFiles } from "./collect-third-party-license-files.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const output = resolve(root, "dist/notices/sbom");
await mkdir(output, { recursive: true });

function run(command, args) {
  const result = process.platform === "win32"
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", `${command} ${args.join(" ")}`], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
    : spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.error?.message ?? result.stderr}`);
  }
  return result.stdout;
}

const npmCommand = "npm";
const npmSbom = JSON.parse(run(npmCommand, ["sbom", "--sbom-format", "cyclonedx", "--omit", "dev"]));
await writeFile(resolve(output, "npm.cdx.json"), `${JSON.stringify(npmSbom, null, 2)}\n`);

const lock = await readFile(resolve(root, "native/tauri-app/Cargo.lock"), "utf8");
const entries = lock.split(/^\[\[package\]\]\s*$/m).slice(1).map((block) => {
  const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
  const version = /^version\s*=\s*"([^"]+)"/m.exec(block)?.[1];
  const source = /^source\s*=\s*"([^"]+)"/m.exec(block)?.[1] ?? "path";
  const checksum = /^checksum\s*=\s*"([^"]+)"/m.exec(block)?.[1];
  const dependencyBlock = /^dependencies\s*=\s*\[([\s\S]*?)^\]/m.exec(block)?.[1] ?? "";
  const dependencies = [...dependencyBlock.matchAll(/^\s*"([^"]+)"\s*,?\s*$/gm)].map((match) => match[1]);
  return name && version ? { name, version, source, checksum, dependencies } : null;
}).filter((entry) => entry !== null);
const cargoLicenses = await writeCargoLicenseFiles(root, resolve(root, "dist/notices/licenses"));
const licenseByPackage = new Map(cargoLicenses.map((pkg) => [`${pkg.name}@${pkg.version}`, pkg.license]));
const componentRef = (pkg) => `pkg:cargo/${encodeURIComponent(pkg.name)}@${pkg.version}${pkg.source === "path" ? "" : `?source=${encodeURIComponent(pkg.source)}`}`;
const components = entries.map((pkg) => ({
  type: "library",
  name: pkg.name,
  version: pkg.version,
  "bom-ref": componentRef(pkg),
  purl: componentRef(pkg),
  ...(pkg.checksum ? { hashes: [{ alg: "SHA-256", content: pkg.checksum }] } : {}),
  ...(licenseByPackage.get(`${pkg.name}@${pkg.version}`) ? { licenses: [{ expression: licenseByPackage.get(`${pkg.name}@${pkg.version}`) }] } : {}),
}));
const byNameAndVersion = new Map(entries.map((pkg) => [`${pkg.name}@${pkg.version}`, pkg]));
const byNameVersionAndSource = new Map(entries.map((pkg) => [`${pkg.name}@${pkg.version}@${pkg.source}`, pkg]));
const byName = new Map();
for (const pkg of entries) byName.set(pkg.name, [...(byName.get(pkg.name) ?? []), pkg]);
const dependencies = entries.map((pkg) => ({
  ref: componentRef(pkg),
  dependsOn: pkg.dependencies.map((dependency) => {
    const match = /^(.+?)\s+(\d+\.\d+\.\d+[^ ]*)(?:\s+\((.+)\))?$/.exec(dependency);
    if (match) return byNameVersionAndSource.get(`${match[1]}@${match[2]}@${match[3] ?? "path"}`)
      ?? byNameAndVersion.get(`${match[1]}@${match[2]}`);
    return byName.get(dependency)?.[0];
  }).filter(Boolean).map(componentRef),
}));
const appPackage = entries.find((pkg) => pkg.name === "meno-desktop");
const cargoSbom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  serialNumber: `urn:uuid:${randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    ...(appPackage ? { component: { type: "application", name: appPackage.name, version: appPackage.version, "bom-ref": componentRef(appPackage) } } : {}),
    tools: { components: [{ type: "application", name: "Cargo", version: "metadata" }] },
  },
  components: components.filter((component) => component.name !== appPackage?.name),
  dependencies,
};
await writeFile(resolve(output, "rust.cdx.json"), `${JSON.stringify(cargoSbom, null, 2)}\n`);
