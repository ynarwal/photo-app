import { execSync, spawn } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { createServer, get as getHttp } from "node:http";
import { get as getHttps } from "node:https";
import { setTimeout as wait } from "node:timers/promises";
import { MIGRATED_STATE, SERVERS, SERVERS_READY_PORT, migrateCommand, serverCommand, serverUrl, stateDir } from "./worker.ts";

const CHECK_EVERY_MS = 250;

function isHealthy(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const answered = (status: number | undefined) => resolve(status === 200);
    const request = url.startsWith("https:")
      ? getHttps(`${url}/health`, { rejectUnauthorized: false }, (response) => answered(response.resume().statusCode))
      : getHttp(`${url}/health`, (response) => answered(response.resume().statusCode));
    request.on("error", () => resolve(false));
  });
}

function startServer(index: number, command: string): void {
  rmSync(stateDir(index), { recursive: true, force: true });
  cpSync(MIGRATED_STATE, stateDir(index), { recursive: true });
  spawn(command, { shell: true, stdio: "inherit" }).on("exit", (code) => {
    console.error(`Test server ${index} stopped with code ${code}.`);
    process.exit(1);
  });
}

async function untilHealthy(url: string): Promise<void> {
  while (!(await isHealthy(url))) await wait(CHECK_EVERY_MS);
}

rmSync(MIGRATED_STATE, { recursive: true, force: true });
execSync(migrateCommand(MIGRATED_STATE), { stdio: "inherit" });
for (const { index, flags, entry } of SERVERS) startServer(index, serverCommand(index, flags, entry));
await Promise.all(SERVERS.map(({ index }) => untilHealthy(serverUrl(index))));
createServer((_, response) => response.end("ready")).listen(SERVERS_READY_PORT);
