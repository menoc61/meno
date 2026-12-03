import { cp, mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeNpmLicenseFiles } from "./collect-third-party-license-files.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const target = resolve(root, "dist/notices");
await mkdir(resolve(target, "licenses"), { recursive: true });
await cp(resolve(root, "THIRD_PARTY_NOTICES.md"), resolve(target, "THIRD_PARTY_NOTICES.md"));
await cp(resolve(root, "docs/licenses"), resolve(target, "licenses"), { recursive: true });
await cp(resolve(root, ".agents/skills/stageshow/LICENSE"), resolve(target, "licenses/stageshow-MIT.txt"));
await writeNpmLicenseFiles(root, resolve(target, "licenses"));
const notice = await readFile(resolve(target, "THIRD_PARTY_NOTICES.md"), "utf8");
if (!notice.includes("Third-party notices")) throw new Error("Third-party notice source is empty or invalid");
