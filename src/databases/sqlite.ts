/**
 * SQLite database adapter
 * Implements MCP tools for SQLite operations
 */

import Database from 'better-sqlite3';
import { QueryResult } from '../types.js';

export class SQLiteAdapter {
  constructor(
    private db: Database.Database,
    private dbName: string,
    private maxRows: number = 1000,
    private timeout: number = 30000
  ) {
    // Set busy timeout
    this.db.pragma(`busy_timeout = ${this.timeout}`);
  }

  /**
   * Describe database schema (tables and columns)
   */
  async describeSchema(): Promise<QueryResult> {
    // Get all tables
    const tables = this.db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type='table' AND name NOT LIKE 'sqlite_%'
      ORDER BY name;
    `).all() as Array<{ name: string }>;

    const schema: unknown[] = [];

    // Get columns for each table
    for (const table of tables) {
      const columns = this.db.pragma(`table_info(${table.name})`) as Array<{
        cid: number;
        name: string;
        type: string;
        notnull: number;
        dflt_value: string | null;
        pk: number;
      }>;

      for (const col of columns) {
        schema.push({
          table_name: table.name,
          column_name: col.name,
          data_type: col.type,
          is_nullable: col.notnull === 0 ? 'YES' : 'NO',
          column_default: col.dflt_value,
          is_primary_key: col.pk === 1
        });
      }
    }

    return {
      rows: schema,
      rowCount: schema.length,
      fields: [
        { name: 'table_name' },
        { name: 'column_name' },
        { name: 'data_type' },
        { name: 'is_nullable' },
        { name: 'column_default' },
        { name: 'is_primary_key' }
      ]
    };
  }

  /**
   * Execute a SELECT query with safety constraints
   */
  async executeQuery(sql: string): Promise<QueryResult> {
    // Validate SQL is read-only
    this.validateReadOnly(sql);

    // Apply row limit
    const limitedSql = this.applyRowLimit(sql);

    // Execute query
    const stmt = this.db.prepare(limitedSql);
    const rows = stmt.all();

    // Get column info
    const columns = stmt.columns();

    return {
      rows,
      rowCount: rows.length,
      fields: columns.map(col => ({ name: col.name, dataType: col.type ?? undefined }))
    };
  }

  /**
   * Validate that SQL is a read-only SELECT statement
   */
  private validateReadOnly(sql: string): void {
    const trimmed = sql.trim().toLowerCase();

    // Must start with SELECT
    if (!trimmed.startsWith('select')) {
      throw new Error('Only SELECT queries are allowed');
    }

    // Check for forbidden keywords
    const forbidden = [
      'insert', 'update', 'delete', 'drop', 'create', 'alter',
      'truncate', 'attach', 'detach', 'pragma'
    ];

    for (const keyword of forbidden) {
      if (trimmed.includes(keyword)) {
        throw new Error(`Forbidden keyword detected: ${keyword}`);
      }
    }
  }

  /**
   * Apply LIMIT clause to prevent excessive row returns
   */
  private applyRowLimit(sql: string): string {
    const trimmed = sql.trim();

    // If query already has LIMIT, validate it
    const limitMatch = trimmed.match(/\bLIMIT\s+(\d+)/i);
    if (limitMatch) {
      const requestedLimit = parseInt(limitMatch[1], 10);
      if (requestedLimit > this.maxRows) {
        throw new Error(`LIMIT ${requestedLimit} exceeds maximum allowed rows: ${this.maxRows}`);
      }
      return trimmed;
    }

    // Add LIMIT clause
    if (trimmed.endsWith(';')) {
      return `${trimmed.slice(0, -1)} LIMIT ${this.maxRows};`;
    }
    return `${trimmed} LIMIT ${this.maxRows}`;
  }

  /**
   * Test database connection
   */
  async ping(): Promise<boolean> {
    try {
      this.db.prepare('SELECT 1').get();
      return true;
    } catch (error) {
      return false;
    }
  }
}
