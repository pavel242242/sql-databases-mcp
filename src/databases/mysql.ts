/**
 * MySQL database adapter
 * Implements MCP tools for MySQL operations
 */

import mysql from 'mysql2/promise';
import { QueryResult } from '../types.js';

export class MySQLAdapter {
  constructor(
    private pool: mysql.Pool,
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
        TABLE_SCHEMA,
        TABLE_NAME,
        COLUMN_NAME,
        DATA_TYPE,
        IS_NULLABLE,
        COLUMN_DEFAULT,
        COLUMN_KEY
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
      ORDER BY TABLE_NAME, ORDINAL_POSITION;
    `;

    const [rows, fields] = await this.pool.query(query);

    return {
      rows: rows as unknown[],
      rowCount: Array.isArray(rows) ? rows.length : 0,
      fields: Array.isArray(fields) ? fields.map(f => ({ name: f.name })) : []
    };
  }

  /**
   * Execute a SELECT query with safety constraints
   */
  async executeQuery(sql: string): Promise<QueryResult> {
    // Validate SQL is read-only
    this.validateReadOnly(sql);

    // Get connection from pool
    const connection = await this.pool.getConnection();
    try {
      // Set query timeout (in seconds)
      await connection.query(`SET SESSION max_execution_time = ${this.timeout}`);

      // Execute query with row limit
      const limitedSql = this.applyRowLimit(sql);
      const [rows, fields] = await connection.query(limitedSql);

      return {
        rows: rows as unknown[],
        rowCount: Array.isArray(rows) ? rows.length : 0,
        fields: Array.isArray(fields) ? fields.map(f => ({ name: f.name })) : []
      };
    } finally {
      connection.release();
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

    // Check for forbidden keywords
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
      await this.pool.query('SELECT 1');
      return true;
    } catch (error) {
      return false;
    }
  }
}
