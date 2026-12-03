import { access, copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, dirname, join } from "node:path";

const licenseFileName = /^(?:licen[cs]e|copying|notice)(?:[-_.][a-z0-9._-]+)?$/i;
const safeName = (value) => value.replaceAll(/[^a-z0-9._-]+/gi, "_");
const exists = async (path) => access(path).then(() => true, () => false);

async function listPackageLicenseFiles(packagePath) {
  const names = await readdir(packagePath, { withFileTypes: true }).catch(() => []);
  return names.filter((entry) => entry.isFile() && licenseFileName.test(entry.name))
    .map((entry) => entry.name).sort((a, b) => a.localeCompare(b));
}

export async function collectNpmLicenseFiles(root, components) {
  const lock = JSON.parse(await readFile(resolve(root, "package-lock.json"), "utf8"));
  const lockPackages = new Map();
  for (const [lockPath, pkg] of Object.entries(lock.packages ?? {})) {
    if (!lockPath.includes("node_modules/")) continue;
    const name = pkg.name ?? lockPath.slice(lockPath.lastIndexOf("node_modules/") + "node_modules/".length);
    if (!pkg.version || pkg.dev === true) continue;
    lockPackages.set(`${name}@${pkg.version}`, resolve(root, lockPath));
  }
  const requested = components?.length
    ? components.map((component) => ({ name: component.name, version: component.version }))
    : [...lockPackages.keys()].map((key) => {
        const at = key.lastIndexOf("@");
        return { name: key.slice(0, at), version: key.slice(at + 1) };
      });
  const unique = new Map(requested.map((pkg) => [`${pkg.name}@${pkg.version}`, pkg]));
  const packages = [];
  for (const { name, version } of unique.values()) {
    const packagePath = lockPackages.get(`${name}@${version}`);
    if (!packagePath || !(await exists(packagePath))) {
      packages.push({ name, version, license: null, files: [], missing: "package is not present in node_modules" });
      continue;
    }
    const packageJson = JSON.parse(await readFile(resolve(packagePath, "package.json"), "utf8"));
    const folder = `${safeName(name)}@${version}`;
    const files = await listPackageLicenseFiles(packagePath);
    packages.push({
      name,
      version,
      license: typeof packageJson.license === "string" ? packageJson.license : null,
      packagePath,
      folder,
      files: files.map((file) => ({ source: resolve(packagePath, file), path: `npm/${folder}/${file}` })),
      ...(files.length ? {} : { missing: "package contains no root LICENSE, COPYING, or NOTICE file" }),
    });
  }
  return packages;
}

export async function writeNpmLicenseFiles(root, destination, components) {
  const packages = await collectNpmLicenseFiles(root, components);
  const manifestPackages = [];
  for (const pkg of packages) {
    const files = [];
    for (const file of pkg.files) {
      const target = resolve(destination, file.path);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(file.source, target);
      files.push(file.path.replaceAll("\\", "/"));
    }
    manifestPackages.push({
      name: pkg.name,
      version: pkg.version,
      license: pkg.license,
      files,
      ...(pkg.missing ? { missing: pkg.missing } : {}),
    });
  }
  const manifest = { source: "package-lock.json and installed package license files", packages: manifestPackages };
  await mkdir(resolve(destination, "npm"), { recursive: true });
  await writeFile(resolve(destination, "npm/index.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifestPackages;
}

function parseCargoLock(lock) {
  return lock.split(/^\[\[package\]\]\s*$/m).slice(1).map((block) => {
    const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const version = /^version\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const source = /^source\s*=\s*"([^"]+)"/m.exec(block)?.[1] ?? "path";
    const checksum = /^checksum\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const dependencyBlock = /^dependencies\s*=\s*\[([\s\S]*?)^\]/m.exec(block)?.[1] ?? "";
    const dependencies = [...dependencyBlock.matchAll(/^\s*"([^"]+)"\s*,?\s*$/gm)].map((match) => match[1]);
    return name && version ? { name, version, source, checksum, dependencies } : null;
  }).filter((pkg) => pkg !== null);
}

export async function writeCargoLicenseFiles(root, destination) {
  const entries = parseCargoLock(await readFile(resolve(root, "native/tauri-app/Cargo.lock"), "utf8"));
  const cargoHome = process.env.CARGO_HOME ?? join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".cargo");
  const registryRoot = resolve(cargoHome, "registry/src");
  const registryNames = await readdir(registryRoot).catch(() => []);
  const localRoots = [resolve(root, "native/tauri-app"), resolve(root, "native/crates")];
  const packages = [];
  for (const pkg of entries) {
    let packagePath;
    if (pkg.source === "path") {
      const candidates = [];
      for (const localRoot of localRoots) {
        const children = await readdir(localRoot, { withFileTypes: true }).catch(() => []);
        for (const child of children) {
          if (child.isDirectory()) candidates.push(join(localRoot, child.name));
        }
      }
      candidates.unshift(resolve(root, "native/tauri-app"));
      for (const candidate of candidates) {
        const manifest = await readFile(resolve(candidate, "Cargo.toml"), "utf8").catch(() => "");
        if (/^name\s*=\s*"([^"]+)"/m.exec(manifest)?.[1] === pkg.name) {
          packagePath = candidate;
          break;
        }
      }
    } else if (pkg.source.startsWith("registry+")) {
      for (const registryName of registryNames) {
        const candidate = resolve(registryRoot, registryName, `${pkg.name}-${pkg.version}`);
        if (await exists(candidate)) { packagePath = candidate; break; }
      }
    }
    const manifestText = packagePath ? await readFile(resolve(packagePath, "Cargo.toml"), "utf8").catch(() => "") : "";
    const license = /^license\s*=\s*"([^"]+)"/m.exec(manifestText)?.[1] ?? null;
    const folder = `${safeName(pkg.name)}@${pkg.version}`;
    const sourceFiles = packagePath ? await listPackageLicenseFiles(packagePath) : [];
    const files = [];
    for (const file of sourceFiles) {
      const relPath = `rust/${folder}/${file}`;
      const target = resolve(destination, relPath);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(resolve(packagePath, file), target);
      files.push(relPath);
    }
    packages.push({
      name: pkg.name,
      version: pkg.version,
      source: pkg.source,
      license,
      checksum: pkg.checksum ?? null,
      files,
      ...(!files.length ? { missing: packagePath ? "package contains no root LICENSE, COPYING, or NOTICE file" : "package source is not cached locally" } : {}),
    });
  }
  const manifest = { source: "Cargo.lock and locally available Cargo package license files", packages };
  await mkdir(resolve(destination, "rust"), { recursive: true });
  await writeFile(resolve(destination, "rust/index.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return packages;
}
