import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes, createPrivateKey, createPublicKey } from "node:crypto";
const file = ".local/meno.env";
if (existsSync(file)) {
  console.log("Existing local configuration preserved.");
  process.exit(0);
}
const value = () => randomBytes(32).toString("hex");
const password = randomBytes(24).toString("hex"),
  redisPassword = randomBytes(24).toString("hex");
const seed = randomBytes(32);
const privateKey = createPrivateKey({
  key: Buffer.concat([
    Buffer.from("302e020100300506032b657004220420", "hex"),
    seed,
  ]),
  format: "der",
  type: "pkcs8",
});
const publicKey = createPublicKey(privateKey)
  .export({ type: "spki", format: "der" })
  .subarray(-32)
  .toString("base64url");
const variables = {
  POSTGRES_PASSWORD: password,
  REDIS_PASSWORD: redisPassword,
  DATABASE_URL: `postgres://postgres:${password}@postgres:5432/meno`,
  REDIS_URL: `redis://:${redisPassword}@redis:6379`,
  JWT_SECRET: value(),
  MENO_SECRETS_MASTER_KEY: value(),
  MENO_LICENSE_SIGNING_KEY: seed.toString("hex"),
  MENO_LICENSE_PUBLIC_KEY: publicKey,
  MENO_ADMIN_SESSION_KEY: value(),
  MENO_HTTP_BIND: "0.0.0.0:4318",
  MENO_GRPC_BIND: "0.0.0.0:4319",
  MENO_API_ORIGIN: "http://api:4318",
  MENO_ADMIN_ORIGIN: "http://localhost:3001,https://control.meno.localhost",
  MENO_SAAS_ENABLED: "false",
  MENO_DOMAIN: "meno.localhost",
  MENO_ADMIN_DOMAIN: "control.meno.localhost",
  MENO_API_DOMAIN: "api.meno.localhost",
  MENO_LOCAL_EVALUATION: "1",
  MENO_LOCAL_TOKEN_BROKER: "1",
  MENO_ENV: "development",
  MENO_BIND_HOST: "0.0.0.0",
};
mkdirSync(".local", { recursive: true, mode: 0o700 });
writeFileSync(
  file,
  Object.entries(variables)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n") + "\n",
  { mode: 0o600, flag: "wx" },
);
console.log(
  "Local configuration created with independent random secrets. No provider or payment key is included. Back up .local/ securely; never commit it.",
);
