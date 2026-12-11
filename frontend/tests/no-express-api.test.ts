import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sourceDirectory = resolve(process.cwd(), 'src');

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.isFile() && /\.(?:ts|tsx|js|jsx)$/.test(entry.name) ? [path] : [];
  }));
  return nested.flat();
}

describe('frontend independente do Express', () => {
  it('frontend_has_no_express_api_or_localhost_calls', async () => {
    const violations: string[] = [];
    for (const path of await sourceFiles(sourceDirectory)) {
      const source = await readFile(path, 'utf8');
      const checks = [
        ['/api route', /\/api(?:\/|['"`?])/],
        ['localhost backend', /localhost:3000/i],
        ['legacy API environment', /(?:VITE_API_URL|NEXT_PUBLIC_API_URL)/],
        ['server-only environment', /(?:DATABASE_URL|SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY)/],
        ['raw fetch', /\bfetch\s*\(/],
      ] as const;
      for (const [label, pattern] of checks) {
        if (pattern.test(source)) violations.push(`${path}: ${label}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
