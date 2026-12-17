import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter(
    (f) =>
      f.isFile() &&
      !["offline.js", "_headers", "_routes.json"].includes(f.name),
  )
  .map((f) => f.parentPath.slice(4) + "/" + f.name)
  .sort();
const hash = createHash("sha256");
for (const path of files) hash.update(readFileSync("dist" + path));
const assets = ["./", ...files.map((path) => "." + path)];
const worker = readFileSync("offline.template.js", "utf8")
  .replace("BUILD_HASH", hash.digest("hex").slice(0, 12))
  .replace("STATIC_ASSETS", JSON.stringify(assets));
writeFileSync("dist/offline.js", worker);
