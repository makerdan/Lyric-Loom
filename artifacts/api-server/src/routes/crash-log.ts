import { Router, type IRouter } from "express";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { requireAuth } from "../middleware/requireAuth";

const router: IRouter = Router();
router.use(requireAuth);

const CRASH_LOG_PATH = resolve(process.cwd(), "../../.local/watchdog-crash.log");

interface CrashEntry {
  timestamp: string;
  command: string;
  reason: string;
  uptimeSeconds: number;
  backoffSeconds: number;
  crashCount: number;
  outputLines?: string[];
}

function parseCrashLog(): CrashEntry[] {
  if (!existsSync(CRASH_LOG_PATH)) return [];
  const raw = readFileSync(CRASH_LOG_PATH, "utf8").trim();
  if (!raw) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line) as CrashEntry;
      } catch {
        return null;
      }
    })
    .filter((entry): entry is CrashEntry => entry !== null);
}

router.get("/crash-log", (_req, res) => {
  const entries = parseCrashLog();
  const recent = entries.slice(-50).reverse();
  res.json({ entries: recent, total: entries.length });
});

export default router;
