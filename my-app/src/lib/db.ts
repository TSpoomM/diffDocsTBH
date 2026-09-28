import mysql, { type Pool } from "mysql2/promise";

declare global {
  var dbPool: Pool | undefined;
}

const requiredEnv = (name: string) => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

const createDbPool = () =>
  mysql.createPool({
    host: requiredEnv("DB_HOST"),
    user: requiredEnv("DB_USER"),
    password: requiredEnv("DB_PASSWORD"),
    database: requiredEnv("DB_NAME"),
    port: Number(process.env.DB_PORT ?? 3306),
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT ?? 10),
  });

export const dbPool = globalThis.dbPool ?? createDbPool();

if (process.env.NODE_ENV !== "production") {
  globalThis.dbPool = dbPool;
}
