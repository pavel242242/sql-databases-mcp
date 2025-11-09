/**
 * CLI entry point for stdio MCP transport
 * This allows running the MCP server via stdio for local MCP clients like Claude Desktop
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { readFileSync } from 'fs';
import { ConnectionManager } from './databases/connection-manager.js';
import { PostgreSQLAdapter } from './databases/postgres.js';
import { MySQLAdapter } from './databases/mysql.js';
import { SQLiteAdapter } from './databases/sqlite.js';
import { ActorInput, PostgreSQLConfig, MySQLConfig, SQLiteConfig } from './types.js';

/**
 * Load configuration from INPUT.json or environment
 */
function loadConfig(): ActorInput {
  try {
    // Try multiple locations for INPUT.json
    const possiblePaths = [
      'INPUT.json',
      '/Users/chocho/projects/db-mcp/INPUT.json',
      process.env.INPUT_JSON_PATH || '',
    ];

    for (const path of possiblePaths) {
      if (path) {
        try {
          const inputJson = readFileSync(path, 'utf-8');
          return JSON.parse(inputJson);
        } catch {
          // Try next path
        }
      }
    }

    throw new Error('INPUT.json not found in any expected location');
  } catch (error) {
    console.error('Error loading INPUT.json:', error);
    throw new Error('Failed to load INPUT.json. Make sure the file exists and is valid JSON.');
  }
}

/**
 * Initialize database connections
 */
async function initializeConnections(config: ActorInput): Promise<ConnectionManager> {
  const connectionManager = new ConnectionManager();

  // PostgreSQL
  if (config.postgresql && config.postgresql.length > 0) {
    for (const pgConfig of config.postgresql) {
      const dbConfig: PostgreSQLConfig = {
        ...pgConfig,
        type: 'postgresql',
      };
      await connectionManager.initPostgreSQL(dbConfig);
      console.error(`✓ Connected to PostgreSQL: ${pgConfig.name}`);
    }
  }

  // MySQL
  if (config.mysql && config.mysql.length > 0) {
    for (const mysqlConfig of config.mysql) {
      const dbConfig: MySQLConfig = {
        ...mysqlConfig,
        type: 'mysql',
      };
      await connectionManager.initMySQL(dbConfig);
      console.error(`✓ Connected to MySQL: ${mysqlConfig.name}`);
    }
  }

  // SQLite
  if (config.sqlite && config.sqlite.length > 0) {
    for (const sqliteConfig of config.sqlite) {
      const dbConfig: SQLiteConfig = {
        ...sqliteConfig,
        type: 'sqlite',
      };
      connectionManager.initSQLite(dbConfig);
      console.error(`✓ Connected to SQLite: ${sqliteConfig.name}`);
    }
  }

  return connectionManager;
}

/**
 * Main CLI entry point
 */
async function main() {
  console.error('Starting SQL Databases MCP Server (stdio mode)...');

  // Load configuration
  const config = loadConfig();

  // Initialize connections
  const connectionManager = await initializeConnections(config);
  const connections = connectionManager.getConnectionNames();

  // Create MCP server
  const server = new Server(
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

  // Setup handlers
  setupHandlers(server, connectionManager, config);

  // Create stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error('✓ MCP server started in stdio mode');
  console.error(`✓ Connected databases: ${connections.postgresql.length + connections.mysql.length + connections.sqlite.length}`);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.error('\nShutting down...');
    await connectionManager.closeAll();
    process.exit(0);
  });
}

/**
 * Setup MCP request handlers
 */
function setupHandlers(server: Server, connectionManager: ConnectionManager, config: ActorInput): void {
  // List tools
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const connections = connectionManager.getConnectionNames();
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
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      // Parse tool name
      if (name === 'db_ping') {
        return await handlePing(connectionManager);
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
        return await handlePostgreSQLTool(connectionManager, dbName, action, args as Record<string, unknown>, config);
      } else if (dbType === 'mysql') {
        return await handleMySQLTool(connectionManager, dbName, action, args as Record<string, unknown>, config);
      } else if (dbType === 'sqlite') {
        return await handleSQLiteTool(connectionManager, dbName, action, args as Record<string, unknown>, config);
      }

      throw new Error(`Unknown database type: ${dbType}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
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
async function handlePing(connectionManager: ConnectionManager) {
  const connections = connectionManager.getConnectionNames();
  const results: Array<{ db: string; status: string }> = [];

  // Test PostgreSQL connections
  for (const name of connections.postgresql) {
    const pool = connectionManager.getPostgreSQL(name);
    if (pool) {
      const adapter = new PostgreSQLAdapter(pool, name);
      const alive = await adapter.ping();
      results.push({ db: `postgres.${name}`, status: alive ? 'connected' : 'failed' });
    }
  }

  // Test MySQL connections
  for (const name of connections.mysql) {
    const pool = connectionManager.getMySQL(name);
    if (pool) {
      const adapter = new MySQLAdapter(pool, name);
      const alive = await adapter.ping();
      results.push({ db: `mysql.${name}`, status: alive ? 'connected' : 'failed' });
    }
  }

  // Test SQLite connections
  for (const name of connections.sqlite) {
    const db = connectionManager.getSQLite(name);
    if (db) {
      const adapter = new SQLiteAdapter(db, name);
      const alive = await adapter.ping();
      results.push({ db: `sqlite.${name}`, status: alive ? 'connected' : 'failed' });
    }
  }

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
async function handlePostgreSQLTool(
  connectionManager: ConnectionManager,
  dbName: string,
  action: string,
  args: Record<string, unknown>,
  config: ActorInput
) {
  const pool = connectionManager.getPostgreSQL(dbName);
  if (!pool) {
    throw new Error(`PostgreSQL database not found: ${dbName}`);
  }

  const adapter = new PostgreSQLAdapter(
    pool,
    dbName,
    config.maxRows,
    (config.queryTimeout ?? 30) * 1000
  );

  if (action === 'describe_schema') {
    const result = await adapter.describeSchema();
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
async function handleMySQLTool(
  connectionManager: ConnectionManager,
  dbName: string,
  action: string,
  args: Record<string, unknown>,
  config: ActorInput
) {
  const pool = connectionManager.getMySQL(dbName);
  if (!pool) {
    throw new Error(`MySQL database not found: ${dbName}`);
  }

  const adapter = new MySQLAdapter(
    pool,
    dbName,
    config.maxRows,
    (config.queryTimeout ?? 30) * 1000
  );

  if (action === 'describe_schema') {
    const result = await adapter.describeSchema();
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
async function handleSQLiteTool(
  connectionManager: ConnectionManager,
  dbName: string,
  action: string,
  args: Record<string, unknown>,
  config: ActorInput
) {
  const db = connectionManager.getSQLite(dbName);
  if (!db) {
    throw new Error(`SQLite database not found: ${dbName}`);
  }

  const adapter = new SQLiteAdapter(
    db,
    dbName,
    config.maxRows,
    (config.queryTimeout ?? 30) * 1000
  );

  if (action === 'describe_schema') {
    const result = await adapter.describeSchema();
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

// Run the main function
main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
