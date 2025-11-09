/**
 * SQL Databases MCP Actor - Main Entry Point
 * Apify Standby-hosted MCP server for PostgreSQL, MySQL, and SQLite
 */

import express from 'express';
import { Actor } from 'apify';
import { ConnectionManager } from './databases/connection-manager.js';
import { MCPServer } from './mcp-server.js';
import { ApiKeyAuth } from './auth/apikey.js';
import { ActorInput, PostgreSQLConfig, MySQLConfig, SQLiteConfig } from './types.js';

const VERSION = '1.0.0';

/**
 * Get web server port from environment
 * Apify uses different env var names depending on context
 */
function getPort(): number {
  const port =
    process.env.ACTOR_WEB_SERVER_PORT ||
    process.env.APIFY_CONTAINER_PORT ||
    process.env.PORT ||
    '4321';

  return parseInt(port, 10);
}

/**
 * Main Actor entry point
 */
Actor.main(async () => {
  console.log('Starting SQL Databases MCP Actor...');

  // Get Actor input
  const input = (await Actor.getInput<ActorInput>()) || {
    apiKey: process.env.API_KEY || 'development-key',
  };

  // Validate API key
  if (!input.apiKey) {
    throw new Error('API key is required in Actor input');
  }

  // Initialize connection manager
  const connectionManager = new ConnectionManager();

  // Initialize database connections
  console.log('Initializing database connections...');

  // PostgreSQL
  if (input.postgresql && input.postgresql.length > 0) {
    for (const pgConfig of input.postgresql) {
      try {
        const config: PostgreSQLConfig = {
          ...pgConfig,
          type: 'postgresql',
        };
        await connectionManager.initPostgreSQL(config);
        console.log(`✓ Connected to PostgreSQL: ${pgConfig.name}`);
      } catch (error) {
        console.error(`✗ Failed to connect to PostgreSQL ${pgConfig.name}:`, error);
        throw error;
      }
    }
  }

  // MySQL
  if (input.mysql && input.mysql.length > 0) {
    for (const mysqlConfig of input.mysql) {
      try {
        const config: MySQLConfig = {
          ...mysqlConfig,
          type: 'mysql',
        };
        await connectionManager.initMySQL(config);
        console.log(`✓ Connected to MySQL: ${mysqlConfig.name}`);
      } catch (error) {
        console.error(`✗ Failed to connect to MySQL ${mysqlConfig.name}:`, error);
        throw error;
      }
    }
  }

  // SQLite
  if (input.sqlite && input.sqlite.length > 0) {
    for (const sqliteConfig of input.sqlite) {
      try {
        const config: SQLiteConfig = {
          ...sqliteConfig,
          type: 'sqlite',
        };
        connectionManager.initSQLite(config);
        console.log(`✓ Connected to SQLite: ${sqliteConfig.name}`);
      } catch (error) {
        console.error(`✗ Failed to connect to SQLite ${sqliteConfig.name}:`, error);
        throw error;
      }
    }
  }

  const connections = connectionManager.getConnectionNames();
  const totalConnections =
    connections.postgresql.length +
    connections.mysql.length +
    connections.sqlite.length;

  if (totalConnections === 0) {
    console.warn('⚠ No database connections configured');
  } else {
    console.log(`✓ Total databases connected: ${totalConnections}`);
  }

  // Initialize MCP server
  const mcpServer = new MCPServer(input, connectionManager);
  console.log('✓ MCP server initialized');

  // Initialize API key authentication
  const auth = new ApiKeyAuth(input.apiKey);
  console.log('✓ API key authentication configured');

  // Create Express app
  const app = express();
  app.use(express.json());

  // Health check endpoint (no auth required)
  app.get('/', (req, res) => {
    res.json({
      status: 'ok',
      version: VERSION,
      server: 'sql-databases-mcp',
      databases: {
        postgresql: connections.postgresql,
        mysql: connections.mysql,
        sqlite: connections.sqlite,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // MCP endpoint (requires auth)
  const transport = await mcpServer.createTransport();

  // When running on Apify Standby, authentication is handled by Apify OAuth
  // so we don't need our own auth middleware
  const isApifyStandby = !!process.env.APIFY_IS_AT_HOME;
  const mcpMiddleware = isApifyStandby ? [] : [auth.middleware()];

  // MCP Streamable HTTP transport handler for POST requests
  const mcpHandler = async (req: any, res: any) => {
    try {
      // Pass req.body since express.json() already parsed it
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('MCP request error:', error);
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  app.post('/mcp', ...mcpMiddleware, mcpHandler);

  // Per MCP spec, return 405 Method Not Allowed for GET requests
  // (SSE streaming not supported on this endpoint)
  app.get('/mcp', (req, res) => {
    res.status(405).set('Allow', 'POST').send('Method Not Allowed');
  });

  // Start server
  const port = getPort();
  const server = app.listen(port, () => {
    console.log(`\n🚀 SQL Databases MCP Actor is running!`);
    console.log(`   Port: ${port}`);
    console.log(`   Health: http://localhost:${port}/`);
    console.log(`   MCP endpoint: POST http://localhost:${port}/mcp`);

    // In Standby mode, log the expected public URL
    if (process.env.ACTOR_STANDBY_URL) {
      console.log(`   Public URL: ${process.env.ACTOR_STANDBY_URL}/mcp`);
    }

    console.log(`\n📊 Connected databases: ${totalConnections}`);
    if (connections.postgresql.length > 0) {
      console.log(`   PostgreSQL: ${connections.postgresql.join(', ')}`);
    }
    if (connections.mysql.length > 0) {
      console.log(`   MySQL: ${connections.mysql.join(', ')}`);
    }
    if (connections.sqlite.length > 0) {
      console.log(`   SQLite: ${connections.sqlite.join(', ')}`);
    }

    console.log(`\n🔐 Authentication: Bearer token required`);
    console.log(`\nReady to accept MCP requests!`);
  });

  // Graceful shutdown
  const shutdown = async () => {
    console.log('\nShutting down gracefully...');

    // Stop accepting new connections
    server.close(() => {
      console.log('✓ HTTP server closed');
    });

    // Close database connections
    await connectionManager.closeAll();
    console.log('✓ Database connections closed');

    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  // Keep Actor alive in Standby mode
  if (typeof (Actor as any).waitForStandby === 'function') {
    await (Actor as any).waitForStandby();
  } else {
    // Keep process alive
    await new Promise(() => {});
  }
});
