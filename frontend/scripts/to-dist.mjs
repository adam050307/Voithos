// next build (output: "export") writes ./out; the backend serves ../frontend/dist.
import { rmSync, renameSync, existsSync } from "node:fs";
if (!existsSync("out")) { console.error("no ./out folder: did next build fail?"); process.exit(1); }
rmSync("dist", { recursive: true, force: true });
renameSync("out", "dist");
console.log("✓ website built to frontend/dist (served by the backend at http://localhost:8000/)");
