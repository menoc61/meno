# Decart SDK integration notes

Reviewed 20 November 2026 against the installed `@decartai/sdk@0.2.14` package and the public Decart SDK usage docs. The examples below preserve the browser/client token pattern and keep a permanent API key on a trusted server. SDK/MIT permission is separate from permission to resell or expose the hosted model; see `PROVIDER-LICENSING.md`.

## Realtime Lucy 2.6 (current app path)

The browser dynamically imports `createDecartClient` and `models` and connects `models.realtime("lucy-2.6")`. The SDK's `apiKeyProvider` requests a fresh, short-lived client token from the backend before connect/reconnect. `backend/src/server.rs` mints a 60-second token restricted to Lucy 2.6, the local app origin and a two-minute realtime session. The permanent provider key remains in encrypted server storage or the server secret environment; it must not appear in Vite/Tauri frontend variables, logs, ZIP files or source control.

```ts
import { createDecartClient, models } from "@decartai/sdk";

const model = models.realtime("lucy-2.6");
const stream = await navigator.mediaDevices.getUserMedia({
  // Meno intentionally does not request the microphone in this preview.
  audio: false,
  video: { frameRate: model.fps, width: model.width, height: model.height },
});

const client = createDecartClient({
  apiKeyProvider: async () => {
    const response = await fetch("/api/realtime-token", { method: "POST" });
    if (!response.ok) throw new Error("Could not obtain a temporary session token");
    const { apiKey } = await response.json();
    return apiKey;
  },
});

const realtime = await client.realtime.connect(stream, {
  model,
  onRemoteStream: (editedStream) => { outputVideo.srcObject = editedStream; },
});

await realtime.set({ prompt, enhance: true, image: referenceFile ?? null });
realtime.disconnect();
```

Meno's session code also wires cancellation, connection/quality state and teardown. `set()` replaces prompt/image state atomically; keep prompt and reference together when changing a character. If microphone capture is introduced later, request it only after a separate user action, explain its purpose, and update the privacy notice.

**Current scope:** `/api/realtime-token` is a localhost/personal-development broker and is deliberately not a production multi-user, credit-metered authorization flow. Production startup is blocked. Do not remove that guard or accept paid sessions until the server authenticates a Meno user, checks entitlements/wallet, reserves credits, mints a scoped short-lived token, records the provider job/session, reconciles actual billable usage, and stops/releases/settles accurately.

## Queued Lucy video jobs

The installed SDK supports `models.video("lucy-2.6")` with `queue.submitAndPoll`. Verify the selected model and supported inputs against the current model catalog/account. Queue upload, each poll and result download are billable/credentialed provider activity. The SDK calls `apiKeyProvider` before each HTTP request; the token must remain valid through an upload and each request must be authorized. The current realtime-only localhost token route is not a ready production queue token route.

Trusted-worker shape (do not place this in a browser bundle):

```ts
import { createDecartClient, models } from "@decartai/sdk";
import { readFile } from "node:fs/promises";

const client = createDecartClient({ apiKey: process.env.DECART_API_KEY });
const input = new Blob([await readFile(inputPath)], { type: "video/mp4" });
const reference = referencePath
  ? new Blob([await readFile(referencePath)], { type: "image/jpeg" })
  : undefined;

const result = await client.queue.submitAndPoll({
  model: models.video("lucy-2.6"),
  prompt,
  data: input,
  ...(reference ? { reference_image: reference } : {}),
  signal: abortSignal,
  onStatusChange: (job) => recordProviderStatus(job.job_id, job.status),
});

if (result.status === "completed") await persistAuthorizedResult(result.data);
else await recordProviderFailure(result.error);
```

The final worker must reserve credits before submission, enforce input size/duration/type limits, persist an idempotent job record, reconcile provider status/result/actual costs, release unused reserve on failure, and restrict result download access to its owning Meno account. Do not log prompts, images, API credentials or raw media. Use encrypted/object storage with deletion/retention rules only after the provider DPA/terms and user privacy notice are agreed.

## Verification needed before live use

- Written Decart approval for the exact paid audience, token distribution, realtime sessions and queued output resale.
- Account-confirmed Lucy 2.6 model IDs, rates, cost units, capacity limits and provider consumption events.
- Authenticated multi-user token minting and an auditable Meno reservation/settlement/recovery path.
- Tests for expired/replayed/forged tokens, connect/reconnect, duplicate queue callbacks, timeout, cancellation, provider failure and customer exhaustion.
- A customer contract/privacy notice aligned with the executed API order form and DPA.
