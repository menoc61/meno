import { cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeNpmLicenseFiles } from "./collect-third-party-license-files.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const destination = resolve(root, "web/public/notices");
await mkdir(resolve(destination, "licenses"), { recursive: true });
await cp(resolve(root, "THIRD_PARTY_NOTICES.md"), resolve(destination, "THIRD_PARTY_NOTICES.md"));
await cp(resolve(root, "docs/licenses"), resolve(destination, "licenses"), { recursive: true });
await cp(resolve(root, ".agents/skills/stageshow/LICENSE"), resolve(destination, "licenses/stageshow-MIT.txt"));
await writeNpmLicenseFiles(root, resolve(destination, "licenses"));
