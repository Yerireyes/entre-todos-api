import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/database/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  strict: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://entretodos:entretodos@localhost:5432/entretodos',
  },
});
