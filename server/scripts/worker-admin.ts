import "dotenv/config";
import {
  listWorkers,
  registerWorker,
  revokeWorker,
  rotateWorkerToken,
} from "../services/workerOrchestrator.js";

async function main() {
  const [, , cmd, ...rest] = process.argv;

  if (cmd === "register") {
    const nameIdx = rest.indexOf("--name");
    const name =
      nameIdx >= 0 && rest[nameIdx + 1]
        ? rest[nameIdx + 1]
        : "windows-local-ai-server";
    const res = await registerWorker(name);
    console.log(
      JSON.stringify(
        {
          ok: true,
          worker: res.worker,
          token: res.token,
          note: "Save this BRIEFREADY_WORKER_TOKEN securely on your Windows laptop. It will not be shown again.",
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "rotate") {
    const workerId = rest[0];
    if (!workerId) throw new Error("Usage: worker-admin rotate <workerId>");
    const res = await rotateWorkerToken(workerId);
    console.log(JSON.stringify({ ok: true, ...res }, null, 2));
    return;
  }

  if (cmd === "revoke") {
    const workerId = rest[0];
    if (!workerId) throw new Error("Usage: worker-admin revoke <workerId>");
    const worker = await revokeWorker(workerId);
    console.log(JSON.stringify({ ok: true, worker }, null, 2));
    return;
  }

  if (cmd === "list") {
    const workers = await listWorkers();
    console.log(JSON.stringify({ ok: true, workers }, null, 2));
    return;
  }

  console.error(
    "Usage: tsx server/scripts/worker-admin.ts <register --name NAME | list | rotate ID | revoke ID>"
  );
  process.exitCode = 1;
}

void main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
