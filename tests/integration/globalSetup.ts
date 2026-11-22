/// <reference types="vite/client" />
import { Client } from "pg";
import { DataSource } from "typeorm";
import type { MigrationInterface } from "typeorm";
import type { TestProject } from "vitest/node";

const migrationModules = import.meta.glob<
  Record<string, new () => MigrationInterface>
>("../../src/db/migrations/*.ts", { eager: true });
const migrations = Object.values(migrationModules).flatMap((module) =>
  Object.values(module)
);

export default async function setup(project: TestProject) {
  const env = { ...process.env, ...project.config.env };
  const database = env.DB_NAME;
  if (!database?.endsWith("_test")) {
    throw new Error(
      `Refusing to reset "${database ?? ""}": the test database name must end in _test`
    );
  }

  const connection = {
    host: env.DB_HOST,
    port: Number(env.DB_PORT ?? 5432),
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD
  };

  await createDatabaseIfMissing(connection, database);

  const dataSource = new DataSource({
    type: "postgres",
    host: connection.host,
    port: connection.port,
    username: connection.user,
    password: connection.password,
    database,
    migrations,
    dropSchema: true
  });
  await dataSource.initialize();
  await dataSource.runMigrations();
  await dataSource.destroy();
}

async function createDatabaseIfMissing(
  connection: { host?: string; port: number; user?: string; password?: string },
  name: string
) {
  const client = new Client({ ...connection, database: "postgres" });
  await client.connect();
  try {
    const exists = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name]
    );
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE "${name}"`);
    }
  } finally {
    await client.end();
  }
}
