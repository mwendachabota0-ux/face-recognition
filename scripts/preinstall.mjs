import { rm } from "node:fs/promises";

const userAgent =
  process.env.npm_config_user_agent ?? process.env.NPM_CONFIG_USER_AGENT ?? "";

if (!userAgent.startsWith("pnpm/")) {
  process.stderr.write("Use pnpm instead.\n");
  process.exit(1);
}

await Promise.all([
  rm("package-lock.json", { force: true }),
  rm("yarn.lock", { force: true }),
]);
