import { spawn } from "node:child_process";

const cwd = process.cwd();
const env = { ...process.env, NODE_ENV: "development" };

function waitForExit(child) {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

const build = spawn(process.execPath, ["./build.mjs"], {
  cwd,
  env,
  stdio: "inherit",
});
const buildExitCode = await waitForExit(build);

if (buildExitCode !== 0) {
  process.exit(buildExitCode);
}

const server = spawn(
  process.execPath,
  ["--enable-source-maps", "./dist/index.mjs"],
  {
    cwd,
    env,
    stdio: "inherit",
  },
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.kill(signal));
}

server.once("error", (error) => {
  process.stderr.write(`Could not start the API server: ${error.message}\n`);
  process.exitCode = 1;
});
server.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
