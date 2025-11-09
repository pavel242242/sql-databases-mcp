/**
 * Dataset logger for storing MCP query logs in Apify Dataset
 */

import { Actor } from 'apify';
import { QueryLogEntry } from '../types.js';

export class DatasetLogger {
  private datasetName: string;

  constructor(datasetName: string = 'logs-sql-mcp') {
    this.datasetName = datasetName;
  }

  /**
   * Log a query execution to the Dataset
   */
  async logQuery(entry: QueryLogEntry): Promise<void> {
    try {
      // Open or create named dataset
      const dataset = await Actor.openDataset(this.datasetName);

      // Push data to dataset (append-only)
      await dataset.pushData(entry);
    } catch (error) {
      // Never throw - logging failures shouldn't break the MCP server
      console.error('Failed to log query to dataset:', error);
    }
  }

  /**
   * Log a successful query execution
   */
  async logSuccess(
    tool: string,
    dbType: string,
    dbName: string,
    query: string | undefined,
    rowsReturned: number,
    durationMs: number,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    const entry: QueryLogEntry = {
      timestamp: new Date().toISOString(),
      tool,
      dbType,
      dbName,
      query,
      rowsReturned,
      durationMs,
      success: true,
      metadata
    };

    await this.logQuery(entry);
  }

  /**
   * Log a failed query execution
   */
  async logError(
    tool: string,
    dbType: string,
    dbName: string,
    query: string | undefined,
    durationMs: number,
    error: Error | string,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    const entry: QueryLogEntry = {
      timestamp: new Date().toISOString(),
      tool,
      dbType,
      dbName,
      query,
      rowsReturned: 0,
      durationMs,
      success: false,
      error: this.sanitizeError(error),
      metadata
    };

    await this.logQuery(entry);
  }

  /**
   * Sanitize error messages to prevent credential leaks
   */
  private sanitizeError(error: Error | string): string {
    const message = error instanceof Error ? error.message : error;

    // Remove potential credential patterns
    return message
      .replace(/password[=:]\s*['"]?[^'"\s]+['"]?/gi, 'password=***')
      .replace(/user[=:]\s*['"]?[^'"\s]+['"]?/gi, 'user=***')
      .replace(/host[=:]\s*['"]?[^'"\s]+['"]?/gi, 'host=***')
      .replace(/Bearer\s+[^\s]+/gi, 'Bearer ***');
  }
}
