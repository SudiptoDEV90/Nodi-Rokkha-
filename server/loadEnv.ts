import fs from 'fs';
import dotenv from 'dotenv';

function loadEnvFileWithBackfill(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const parsed = dotenv.config({ path: filePath, processEnv: {} }).parsed || {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!process.env[key]?.trim() && value.trim()) {
      process.env[key] = value;
    }
  }
}

// Prefer .env.local for local/user overrides, then fall back to .env (non-empty host env vars always win)
loadEnvFileWithBackfill('.env.local');
loadEnvFileWithBackfill('.env');
