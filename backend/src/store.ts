import { readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Group } from "./types.js";

// Temporary storage until Supabase is set up. Data is lost on serverless hosting.
const file = process.env.DATA_FILE ?? (process.env.VERCEL ? "/tmp/data.json" : "data.json");

function load(): Group[] {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export const groups: Group[] = load();

export function save() {
  writeFileSync(`${file}.tmp`, JSON.stringify(groups, null, 2));
  renameSync(`${file}.tmp`, file);
}
