/**
 * Type definitions for SQL Databases MCP Actor
 */

export interface DatabaseConfig {
  name: string;
  type: 'postgresql' | 'mysql' | 'sqlite';
}

export interface PostgreSQLConfig extends DatabaseConfig {
  type: 'postgresql';
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
}

export interface MySQLConfig extends DatabaseConfig {
  type: 'mysql';
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface SQLiteConfig extends DatabaseConfig {
  type: 'sqlite';
  filepath: string;
  readonly?: boolean;
}

export interface ActorInput {
  apiKey: string;
  postgresql?: Array<Omit<PostgreSQLConfig, 'type'>>;
  mysql?: Array<Omit<MySQLConfig, 'type'>>;
  sqlite?: Array<Omit<SQLiteConfig, 'type'>>;
  queryTimeout?: number;
  maxRows?: number;
  logDatasetName?: string;
}

export interface QueryLogEntry {
  timestamp: string;
  tool: string;
  dbType: string;
  dbName: string;
  query?: string;
  rowsReturned?: number;
  durationMs: number;
  success: boolean;
  error?: string;
  metadata?: Record<string, unknown>;
}

export interface QueryResult {
  rows: unknown[];
  rowCount: number;
  fields?: Array<{ name: string; dataType?: string }>;
}
