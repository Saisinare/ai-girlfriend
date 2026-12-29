// First-time setup: creates .dev.vars with a random secret, then creates the local database tables.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync(".dev.vars")) {
  const secret = randomBytes(24).toString("hex");
  writeFileSync(".dev.vars", readFileSync(".dev.vars.example", "utf8").replace("APP_SECRET=", `APP_SECRET=${secret}`));
  console.log("Created .dev.vars");
}
const wrangler = "node_modules/wrangler/bin/wrangler.js";
execFileSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local"], {
  stdio: "inherit",
  env: { ...process.env, CI: "1" }, // no yes/no question
});
