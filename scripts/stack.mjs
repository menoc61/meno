import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
if (!existsSync(".local/meno.env")) {
  console.error("Run npm run setup first.");
  process.exit(1);
}
const action = process.argv[2] ?? "up";
const args = ["compose", "--env-file", ".local/meno.env"];
if (action === "up") args.push("up", "-d", "--build");
else if (action === "down") args.push("down");
else if (action === "logs") args.push("logs", "--tail", "100", "-f");
else if (action === "edge") args.push("--profile", "edge", "up", "-d", "--build");
else if (action === "config") args.push("config", "--quiet");
else {
  console.error("Supported actions: up, edge, down, logs, config");
  process.exit(1);
}
const result = spawnSync("docker", args, { stdio: "inherit" });
process.exit(result.status ?? 1);
