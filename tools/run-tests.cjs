// Node 20 does not expand quoted test globs. Discover the same files on every version.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const files = fs.readdirSync(path.join(root, "test"))
  .filter((name) => name.endsWith(".test.js") && !name.startsWith("."))
  .sort()
  .map((name) => path.join("test", name));

if (files.length === 0) {
  console.error("No test files found matching test/*.test.js");
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--test", ...process.argv.slice(2), ...files], {
  cwd: root,
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
if (result.signal) {
  process.kill(process.pid, result.signal);
} else {
  process.exit(result.status === null ? 1 : result.status);
}
