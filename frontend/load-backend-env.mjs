import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Locate the single root environment file.
const frontendDirectory = dirname(fileURLToPath(import.meta.url));
const environmentFile = resolve(frontendDirectory, "..", ".env");

// Read only the Django API URL; do not load Django secrets into Next.js.
const environmentContents = readFileSync(environmentFile, "utf8");
const match = environmentContents.match(
  /^\s*DJANGO_API_BASE_URL\s*=\s*(.*?)\s*$/m
);

if (!match) {
  throw new Error("DJANGO_API_BASE_URL is missing from the root .env file.");
}

// Remove optional surrounding quotes.
const backendUrl = match[1].replace(/^(['"])(.*)\1$/, "$2");
const parsedUrl = new URL(backendUrl);

if (!["http:", "https:"].includes(parsedUrl.protocol)) {
  throw new Error("DJANGO_API_BASE_URL must use HTTP or HTTPS.");
}

// Respect an explicitly supplied process environment override.
process.env.DJANGO_API_BASE_URL ??= parsedUrl.origin.replace(/\/+$/, "");