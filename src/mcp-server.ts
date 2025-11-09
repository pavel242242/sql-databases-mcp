/**
 * MCP Server implementation with Streamable HTTP transport
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { ConnectionManager } from './databases/connection-manager.js';
import { PostgreSQLAdapter } from './databases/postgres.js';
import { MySQLAdapter } from './databases/mysql.js';
import { SQLiteAdapter } from './databases/sqlite.js';
import { DatasetLogger } from './logging/dataset-logger.js';
import { ActorInput } from './types.js';

export class MCPServer {
  private server: Server;
  private connectionManager: ConnectionManager;
  private logger: DatasetLogger;
  private config: ActorInput;

  constructor(config: ActorInput, connectionManager: ConnectionManager) {
    this.config = config;
    this.connectionManager = connectionManager;
    this.logger = new DatasetLogger(config.logDatasetName);

    this.server = new Server(
      {
        name: 'sql-databases-mcp',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  /**
   * Setup MCP protocol handlers
   */
  private setupHandlers(): void {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      const connections = this.connectionManager.getConnectionNames();
      const tools = [];

      // Add ping tool
      tools.push({
        name: 'db_ping',
        description: 'Test database connectivity for all configured databases',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      });

      // PostgreSQL tools
      for (const name of connections.postgresql) {
        const safeName = name.replace(/[^a-z0-9]/gi, '_');
        tools.push(
          {
            name: `postgres_${safeName}_describe_schema`,
            description: `Get schema information (tables and columns) for PostgreSQL database: ${name}`,
            inputSchema: {
              type: 'object',
              properties: {},
            },
          },
          {
            name: `postgres_${safeName}_execute_query`,
            description: `Execute a SELECT query on PostgreSQL database: ${name}`,
            inputSchema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'SQL SELECT query to execute',
                },
              },
              required: ['query'],
            },
          }
        );
      }

      // MySQL tools
      for (const name of connections.mysql) {
        const safeName = name.replace(/[^a-z0-9]/gi, '_');
        tools.push(
          {
            name: `mysql_${safeName}_describe_schema`,
            description: `Get schema information (tables and columns) for MySQL database: ${name}`,
            inputSchema: {
              type: 'object',
              properties: {},
            },
          },
          {
            name: `mysql_${safeName}_execute_query`,
            description: `Execute a SELECT query on MySQL database: ${name}`,
            inputSchema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'SQL SELECT query to execute',
                },
              },
              required: ['query'],
            },
          }
        );
      }

      // SQLite tools
      for (const name of connections.sqlite) {
        const safeName = name.replace(/[^a-z0-9]/gi, '_');
        tools.push(
          {
            name: `sqlite_${safeName}_describe_schema`,
            description: `Get schema information (tables and columns) for SQLite database: ${name}`,
            inputSchema: {
              type: 'object',
              properties: {},
            },
          },
          {
            name: `sqlite_${safeName}_execute_query`,
            description: `Execute a SELECT query on SQLite database: ${name}`,
            inputSchema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'SQL SELECT query to execute',
                },
              },
              required: ['query'],
            },
          }
        );
      }

      return { tools };
    });

    // Execute tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;
      const startTime = Date.now();

      try {
        // Parse tool name (format: "dbtype_name_action" or "db_ping")
        if (name === 'db_ping') {
          return await this.handlePing(startTime);
        }

        const parts = name.split('_');
        if (parts.length < 3) {
          throw new Error(`Invalid tool name format: ${name}`);
        }

        const dbType = parts[0];
        const action = parts[parts.length - 1] === 'query' ? 'execute_query' : parts.slice(-2).join('_');
        const dbName = parts.slice(1, parts.length - (action.includes('_') ? 2 : 1)).join('-');

        // Route to appropriate handler
        if (dbType === 'postgres') {
          return await this.handlePostgreSQLTool(dbName, action, args as Record<string, unknown>, startTime);
        } else if (dbType === 'mysql') {
          return await this.handleMySQLTool(dbName, action, args as Record<string, unknown>, startTime);
        } else if (dbType === 'sqlite') {
          return await this.handleSQLiteTool(dbName, action, args as Record<string, unknown>, startTime);
        }

        throw new Error(`Unknown database type: ${dbType}`);
      } catch (error) {
        const duration = Date.now() - startTime;
        const errorMessage = error instanceof Error ? error.message : String(error);

        // Log error
        await this.logger.logError(
          name,
          name.split('_')[0] ?? 'unknown',
          name.split('_').slice(1, -2).join('-') ?? 'unknown',
          (args as { query?: string })?.query,
          duration,
          errorMessage
        );

        return {
          content: [
            {
              type: 'text',
              text: `Error: ${errorMessage}`,
            },
          ],
        };
      }
    });
  }

  /**
   * Handle ping tool
   */
  private async handlePing(startTime: number) {
    const connections = this.connectionManager.getConnectionNames();
    const results: Array<{ db: string; status: string }> = [];

    // Test PostgreSQL connections
    for (const name of connections.postgresql) {
      const pool = this.connectionManager.getPostgreSQL(name);
      if (pool) {
        const adapter = new PostgreSQLAdapter(pool, name);
        const alive = await adapter.ping();
        results.push({ db: `postgres.${name}`, status: alive ? 'connected' : 'failed' });
      }
    }

    // Test MySQL connections
    for (const name of connections.mysql) {
      const pool = this.connectionManager.getMySQL(name);
      if (pool) {
        const adapter = new MySQLAdapter(pool, name);
        const alive = await adapter.ping();
        results.push({ db: `mysql.${name}`, status: alive ? 'connected' : 'failed' });
      }
    }

    // Test SQLite connections
    for (const name of connections.sqlite) {
      const db = this.connectionManager.getSQLite(name);
      if (db) {
        const adapter = new SQLiteAdapter(db, name);
        const alive = await adapter.ping();
        results.push({ db: `sqlite.${name}`, status: alive ? 'connected' : 'failed' });
      }
    }

    const duration = Date.now() - startTime;
    await this.logger.logSuccess('db.ping', 'all', 'all', undefined, results.length, duration);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(results, null, 2),
        },
      ],
    };
  }

  /**
   * Handle PostgreSQL tool calls
   */
  private async handlePostgreSQLTool(
    dbName: string,
    action: string,
    args: Record<string, unknown>,
    startTime: number
  ) {
    const pool = this.connectionManager.getPostgreSQL(dbName);
    if (!pool) {
      throw new Error(`PostgreSQL database not found: ${dbName}`);
    }

    const adapter = new PostgreSQLAdapter(
      pool,
      dbName,
      this.config.maxRows,
      (this.config.queryTimeout ?? 30) * 1000
    );

    if (action === 'describe_schema') {
      const result = await adapter.describeSchema();
      const duration = Date.now() - startTime;
      await this.logger.logSuccess('postgres.describe_schema', 'postgresql', dbName, undefined, result.rowCount, duration);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.rows, null, 2),
          },
        ],
      };
    } else if (action === 'execute_query') {
      const query = args.query as string;
      if (!query) {
        throw new Error('Missing required parameter: query');
      }

      const result = await adapter.executeQuery(query);
      const duration = Date.now() - startTime;
      await this.logger.logSuccess('postgres.execute_query', 'postgresql', dbName, query, result.rowCount, duration);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.rows, null, 2),
          },
        ],
      };
    }

    throw new Error(`Unknown action: ${action}`);
  }

  /**
   * Handle MySQL tool calls
   */
  private async handleMySQLTool(
    dbName: string,
    action: string,
    args: Record<string, unknown>,
    startTime: number
  ) {
    const pool = this.connectionManager.getMySQL(dbName);
    if (!pool) {
      throw new Error(`MySQL database not found: ${dbName}`);
    }

    const adapter = new MySQLAdapter(
      pool,
      dbName,
      this.config.maxRows,
      (this.config.queryTimeout ?? 30) * 1000
    );

    if (action === 'describe_schema') {
      const result = await adapter.describeSchema();
      const duration = Date.now() - startTime;
      await this.logger.logSuccess('mysql.describe_schema', 'mysql', dbName, undefined, result.rowCount, duration);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.rows, null, 2),
          },
        ],
      };
    } else if (action === 'execute_query') {
      const query = args.query as string;
      if (!query) {
        throw new Error('Missing required parameter: query');
      }

      const result = await adapter.executeQuery(query);
      const duration = Date.now() - startTime;
      await this.logger.logSuccess('mysql.execute_query', 'mysql', dbName, query, result.rowCount, duration);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.rows, null, 2),
          },
        ],
      };
    }

    throw new Error(`Unknown action: ${action}`);
  }

  /**
   * Handle SQLite tool calls
   */
  private async handleSQLiteTool(
    dbName: string,
    action: string,
    args: Record<string, unknown>,
    startTime: number
  ) {
    const db = this.connectionManager.getSQLite(dbName);
    if (!db) {
      throw new Error(`SQLite database not found: ${dbName}`);
    }

    const adapter = new SQLiteAdapter(
      db,
      dbName,
      this.config.maxRows,
      (this.config.queryTimeout ?? 30) * 1000
    );

    if (action === 'describe_schema') {
      const result = await adapter.describeSchema();
      const duration = Date.now() - startTime;
      await this.logger.logSuccess('sqlite.describe_schema', 'sqlite', dbName, undefined, result.rowCount, duration);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.rows, null, 2),
          },
        ],
      };
    } else if (action === 'execute_query') {
      const query = args.query as string;
      if (!query) {
        throw new Error('Missing required parameter: query');
      }

      const result = await adapter.executeQuery(query);
      const duration = Date.now() - startTime;
      await this.logger.logSuccess('sqlite.execute_query', 'sqlite', dbName, query, result.rowCount, duration);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result.rows, null, 2),
          },
        ],
      };
    }

    throw new Error(`Unknown action: ${action}`);
  }

  /**
   * Get the underlying MCP Server instance
   */
  getServer(): Server {
    return this.server;
  }

  /**
   * Create Streamable HTTP transport for Express
   */
  async createTransport(): Promise<StreamableHTTPServerTransport> {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // Disable session management for stateless operation
    });

    // Connect the server to the transport
    await this.server.connect(transport);

    return transport;
  }
}
