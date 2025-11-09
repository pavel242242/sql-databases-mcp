/**
 * PostgreSQL database adapter
 * Implements MCP tools for PostgreSQL operations
 */

import { Pool } from 'pg';
import { QueryResult } from '../types.js';

export class PostgreSQLAdapter {
  constructor(
    private pool: Pool,
    private dbName: string,
    private maxRows: number = 1000,
    private timeout: number = 30000
  ) {}

  /**
   * Describe database schema (tables and columns)
   */
  async describeSchema(): Promise<QueryResult> {
    const query = `
      SELECT
        table_schema,
        table_name,
        column_name,
        data_type,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY table_schema, table_name, ordinal_position;
    `;

    const result = await this.pool.query(query);

    return {
      rows: result.rows,
      rowCount: result.rowCount ?? 0,
      fields: result.fields.map(f => ({ name: f.name, dataType: f.dataTypeID?.toString() }))
    };
  }

  /**
   * Execute a SELECT query with safety constraints
   */
  async executeQuery(sql: string): Promise<QueryResult> {
    // Validate SQL is read-only
    this.validateReadOnly(sql);

    // Execute with timeout
    const client = await this.pool.connect();
    try {
      // Set statement timeout
      await client.query(`SET statement_timeout = ${this.timeout}`);

      // Execute query with row limit
      const limitedSql = this.applyRowLimit(sql);
      const result = await client.query(limitedSql);

      return {
        rows: result.rows,
        rowCount: result.rowCount ?? 0,
        fields: result.fields.map(f => ({ name: f.name, dataType: f.dataTypeID?.toString() }))
      };
    } finally {
      client.release();
    }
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

    // Check for forbidden keywords that might bypass read-only
    const forbidden = [
      'insert', 'update', 'delete', 'drop', 'create', 'alter',
      'truncate', 'grant', 'revoke', 'into outfile', 'into dumpfile'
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

    // If query already has LIMIT, don't override (but validate it's not too high)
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
      await this.pool.query('SELECT 1');
      return true;
    } catch (error) {
      return false;
    }
  }
}
