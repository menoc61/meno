import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { execFileSync } from "node:child_process";
const rl = createInterface({ input: stdin, output: stdout });
const email = (await rl.question("Owner email: ")).trim().toLowerCase();
rl.close();
if (!email.includes("@") || email.length > 254) {
  throw new Error("Enter a valid owner email");
}
if (!stdin.isTTY)
  throw new Error(
    "Run interactively so the password can be entered without echo",
  );
stdout.write("New password (12+ characters, input hidden): ");
stdin.setRawMode(true);
stdin.resume();
let password = "";
await new Promise((resolve, reject) => {
  const input = (chunk) => {
    const chars = chunk.toString();
    if (chars === "\u0003") {
      stdin.off("data", input);
      reject(new Error("Cancelled"));
      return;
    }
    if (chars === "\r" || chars === "\n") {
      stdin.off("data", input);
      resolve();
      return;
    }
    if (chars === "\u007f" || chars === "\b") {
      password = password.slice(0, -1);
      return;
    }
    if (!/[\x00-\x1f]/.test(chars)) password += chars;
  };
  stdin.on("data", input);
}).finally(() => {
  stdin.setRawMode(false);
  stdin.pause();
  stdout.write("\n");
});
if (password.length < 12 || password.length > 1024)
  throw new Error("Password must be 12..1024 characters");
const response = await fetch("http://127.0.0.1:4318/api/v1/auth/register", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
password = "";
if (!response.ok) {
  throw new Error(
    "Could not create owner account. For an existing account use the documented trusted database promotion procedure.",
  );
}
const literal = email.replaceAll("'", "''");
execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    ".local/meno.env",
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "postgres",
    "-d",
    "meno",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    `UPDATE users SET role='admin' WHERE email='${literal}'`,
  ],
  { stdio: "ignore" },
);
console.log(
  "Owner account created. Sign in at http://localhost:3001. No password has been written to disk.",
);
