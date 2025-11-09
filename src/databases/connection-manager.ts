/**
 * Unified connection manager for all database types
 * Manages connection pools and lifecycle
 */

import { Pool as PgPool } from 'pg';
import mysql from 'mysql2/promise';
import Database from 'better-sqlite3';
import { PostgreSQLConfig, MySQLConfig, SQLiteConfig } from '../types.js';

export class ConnectionManager {
  private pgPools: Map<string, PgPool> = new Map();
  private mysqlPools: Map<string, mysql.Pool> = new Map();
  private sqliteDbs: Map<string, Database.Database> = new Map();

  /**
   * Initialize PostgreSQL connection pool
   */
  async initPostgreSQL(config: PostgreSQLConfig): Promise<void> {
    if (this.pgPools.has(config.name)) {
      return; // Already initialized
    }

    const pool = new PgPool({
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
      password: config.password,
      ssl: config.ssl ? { rejectUnauthorized: false } : false,
      max: 10, // Maximum pool size
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    // Test connection
    const client = await pool.connect();
    client.release();

    this.pgPools.set(config.name, pool);
  }

  /**
   * Initialize MySQL connection pool
   */
  async initMySQL(config: MySQLConfig): Promise<void> {
    if (this.mysqlPools.has(config.name)) {
      return; // Already initialized
    }

    const pool = mysql.createPool({
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
      password: config.password,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    });

    // Test connection
    await pool.query('SELECT 1');

    this.mysqlPools.set(config.name, pool);
  }

  /**
   * Initialize SQLite connection
   */
  initSQLite(config: SQLiteConfig): void {
    if (this.sqliteDbs.has(config.name)) {
      return; // Already initialized
    }

    const db = new Database(config.filepath, {
      readonly: config.readonly ?? true,
      fileMustExist: true,
    });

    this.sqliteDbs.set(config.name, db);
  }

  /**
   * Get PostgreSQL pool by name
   */
  getPostgreSQL(name: string): PgPool | undefined {
    return this.pgPools.get(name);
  }

  /**
   * Get MySQL pool by name
   */
  getMySQL(name: string): mysql.Pool | undefined {
    return this.mysqlPools.get(name);
  }

  /**
   * Get SQLite database by name
   */
  getSQLite(name: string): Database.Database | undefined {
    return this.sqliteDbs.get(name);
  }

  /**
   * Get all initialized connection names by type
   */
  getConnectionNames(): { postgresql: string[]; mysql: string[]; sqlite: string[] } {
    return {
      postgresql: Array.from(this.pgPools.keys()),
      mysql: Array.from(this.mysqlPools.keys()),
      sqlite: Array.from(this.sqliteDbs.keys()),
    };
  }

  /**
   * Close all connections gracefully
   */
  async closeAll(): Promise<void> {
    // Close PostgreSQL pools
    for (const [name, pool] of this.pgPools) {
      await pool.end();
      this.pgPools.delete(name);
    }

    // Close MySQL pools
    for (const [name, pool] of this.mysqlPools) {
      await pool.end();
      this.mysqlPools.delete(name);
    }

    // Close SQLite databases
    for (const [name, db] of this.sqliteDbs) {
      db.close();
      this.sqliteDbs.delete(name);
    }
  }
}
