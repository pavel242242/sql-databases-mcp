# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is an Apify Actor that provides database access via the Model Context Protocol (MCP). It runs as an always-on Standby service, exposing PostgreSQL, MySQL, and SQLite databases to AI assistants (Claude Desktop, Cursor, Windsurf) through MCP Streamable HTTP transport.

## Development Commands

### Local Development
```bash
# Install dependencies
npm install

# Run in development mode (requires .env with API_KEY)
npm run dev

# Run in Apify development mode (sets APIFY_META_ORIGIN=STANDBY and custom port)
APIFY_META_ORIGIN=STANDBY ACTOR_WEB_SERVER_PORT=4321 npm run dev

# Type check without building
npm run type-check

# Build TypeScript to JavaScript
npm run build

# Run production build
npm start
```

**Note**: This project does not currently have automated tests. When adding new features, manual testing using curl commands (see Testing Locally section) is required.

### Testing Locally
```bash
# Set up environment
echo "API_KEY=dev-test-key" > .env

# Test health endpoint
curl http://localhost:4321/

# Test MCP endpoint with auth
curl -X POST http://localhost:4321/mcp \
  -H "Authorization: Bearer dev-test-key" \
  -H "Content-Type: application/json" \
  -d '{"method": "tools/list", "params": {}}'
```

### Deployment
```bash
# Deploy to Apify (requires Apify CLI: npm install -g apify-cli)
apify push
```

## Architecture

### Core Components

**src/main.ts** - Express server entry point
- Initializes Apify Actor context
- Reads input configuration from Actor.getInput()
- Creates ConnectionManager with database configs
- Sets up health check endpoint (GET /) and MCP endpoint (POST /mcp)
- Handles graceful shutdown on SIGTERM/SIGINT

**src/mcp-server.ts** - MCP protocol implementation
- Wraps MCP SDK Server with StreamableHTTPServerTransport (created via `createTransport()`)
- Handles ListTools requests - dynamically generates tool names based on configured databases
- Handles CallTool requests - routes to database-specific adapters
- Tool naming convention: `{dbtype}.{name}.{action}` (e.g., `postgres.production.execute_query`)
- Logs all tool executions to DatasetLogger
- Transport is mounted at `/mcp` path and integrated with Express middleware

**src/databases/connection-manager.ts** - Database lifecycle manager
- Maintains separate Maps for PostgreSQL pools, MySQL pools, and SQLite connections
- PostgreSQL/MySQL: Creates connection pools (max 10 connections per database)
- SQLite: Opens single read-only connection per file
- Provides `closeAll()` for graceful shutdown

**src/databases/postgres.ts, mysql.ts, sqlite.ts** - Database adapters
- Implement two operations: `describeSchema()` and `executeQuery(sql)`
- Read-only enforcement: Validates queries start with SELECT, blocks INSERT/UPDATE/DELETE/DROP/etc.
- Row limit enforcement: Auto-applies LIMIT clause if missing, validates existing LIMIT doesn't exceed maxRows
- Timeout enforcement: Sets statement_timeout (PostgreSQL) or query timeout (MySQL)

**src/auth/apikey.ts** - Bearer token authentication
- Express middleware that validates `Authorization: Bearer <token>` header
- Compares token against apiKey from Actor input
- Returns 401 if missing or invalid

**src/logging/dataset-logger.ts** - Audit logging
- Logs all tool executions to named Apify Dataset (default: "logs-sql-mcp")
- Captures: timestamp, tool name, database, query, rows returned, duration, success/error
- Sanitizes error messages to prevent credential leaks
- Never throws - logging failures don't interrupt MCP operations

### Data Flow

1. MCP client (Claude Desktop) sends POST request to `/mcp` endpoint with Authorization header
2. ApiKeyAuth middleware validates Bearer token
3. StreamableHTTPServerTransport parses MCP request
4. MCPServer routes to appropriate handler (ListTools or CallTool)
5. For CallTool, parses tool name (e.g., "postgres.production.execute_query")
6. Routes to database adapter (PostgreSQLAdapter, MySQLAdapter, or SQLiteAdapter)
7. Adapter validates query safety, applies limits, executes query
8. DatasetLogger logs execution to Apify Dataset
9. Result returned to MCP client as JSON

### Tool Naming

Tools are dynamically generated based on configured databases:
- `db.ping` - Tests connectivity to all databases
- `{dbtype}.{name}.describe_schema` - Gets table/column information
- `{dbtype}.{name}.execute_query` - Executes SELECT query

Where `{dbtype}` is `postgres`, `mysql`, or `sqlite`, and `{name}` is the connection name from Actor input.

## Security Model

**Read-Only Enforcement**: All adapters validate queries start with SELECT and don't contain forbidden keywords (INSERT, UPDATE, DELETE, DROP, CREATE, ALTER, TRUNCATE, GRANT, REVOKE, INTO OUTFILE, INTO DUMPFILE).

**Row Limits**: Queries without LIMIT automatically get `LIMIT {maxRows}` appended. Queries with LIMIT are validated to not exceed maxRows (default: 1000).

**Query Timeouts**: PostgreSQL uses `SET statement_timeout`, MySQL uses query timeout in connection options (default: 30 seconds).

**API Key Authentication**: All /mcp requests require valid Bearer token matching Actor input apiKey.

**Secret Protection**: Actor input schema marks apiKey and database passwords as "isSecret: true" - they never appear in logs or error messages.

**Error Sanitization**: DatasetLogger strips credentials from error messages before logging.

## Configuration

The Actor reads configuration from Apify Actor input (via Actor.getInput()):

```typescript
{
  apiKey: string;                    // Bearer token for /mcp endpoint
  postgresql?: Array<{               // Optional PostgreSQL connections
    name: string;                    // Connection identifier
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;                // Marked as secret
    ssl?: boolean;
  }>;
  mysql?: Array<{...}>;              // Optional MySQL connections
  sqlite?: Array<{...}>;             // Optional SQLite connections
  queryTimeout?: number;             // Seconds (default: 30)
  maxRows?: number;                  // Max rows per query (default: 1000)
  logDatasetName?: string;           // Dataset name (default: "logs-sql-mcp")
}
```

## Apify-Specific Considerations

**Standby Mode**: Configured in `.actor/actor.json` with `standby.enabled: true`. This keeps the Actor running continuously at a stable URL.

**Port Detection**: The server uses `ACTOR_WEB_SERVER_PORT` or `APIFY_CONTAINER_PORT` environment variables (Apify sets these automatically).

**Dataset Logging**: Uses `Actor.openDataset()` to create/access named datasets. Datasets are append-only and persistent.

**Actor Lifecycle**: Wraps entire application in `Actor.main()` and calls `Actor.waitForStandby()` at the end to keep Actor alive.

## Common Patterns

**Adding a new database type**:
1. Create adapter in `src/databases/{type}.ts` implementing `describeSchema()` and `executeQuery()`
2. Add connection logic to ConnectionManager
3. Add tool generation logic to MCPServer.setupHandlers()
4. Add routing logic to MCPServer CallTool handler
5. Update ActorInput type in src/types.ts
6. Update input_schema.json in .actor/

**Modifying query validation**:
- Edit `validateReadOnly()` in database adapters to add/remove forbidden keywords
- Edit `applyRowLimit()` to change row limiting behavior

**Changing authentication**:
- Replace ApiKeyAuth in src/auth/ with new authentication mechanism
- Update middleware registration in src/main.ts

## TypeScript Configuration

- Uses ES modules (type: "module" in package.json)
- Compiled output: dist/ directory
- All imports use .js extensions (TypeScript ES module requirement)
- Target: ES2020+
- Node.js version: >=18.0.0

## Important Implementation Notes

**MCP Transport Connection**: The `StreamableHTTPServerTransport` from the MCP SDK is not directly attached to the Express app. Instead, `createTransport()` returns a transport instance that handles requests via `transport.handleRequest(req, res)` in the POST /mcp route.

**Actor Input Fallback**: When running locally without Apify Actor input, the code falls back to `process.env.API_KEY` for authentication, making local development easier.

**Connection Testing**: All database adapters implement a `ping()` method that executes a simple query (`SELECT 1`) to verify connectivity. This is used by the `db_ping` tool.

**MCP Tool Naming Convention**: Tool names MUST follow the pattern `^[a-z0-9_]+$` (lowercase letters, numbers, and underscores only). Dots, hyphens, and uppercase letters are NOT allowed and will cause validation errors in MCP clients like Claude Desktop. All tool names use underscores as separators (e.g., `postgres_neon_employees_execute_query`).
