# SQL Databases MCP

Enterprise-grade database access for AI coding assistants (Claude, Cursor, Windsurf) over stable, always-on Apify Standby endpoints.

**Supported Databases**: PostgreSQL, MySQL, SQLite

## Features

- **Stable Endpoints**: Always-on Standby URLs (no ephemeral run URLs)
- **MCP Streamable HTTP**: Standard transport for remote MCP servers
- **Multi-Database Support**: Connect to multiple PostgreSQL, MySQL, and SQLite databases
- **Security First**: API key authentication, read-only enforcement, secret input protection
- **Audit Logging**: Append-only query logs stored in Apify Datasets
- **Production Ready**: Connection pooling, timeouts, row limits, error sanitization

## Quick Start

### 1. Deploy to Apify

```bash
# Install Apify CLI
npm install -g apify-cli

# Login to Apify
apify login

# Deploy the Actor
apify push
```

### 2. Configure Actor Input

In the Apify Console, configure your Actor input:

```json
{
  "apiKey": "sk_live_your_secure_random_key_here",
  "postgresql": [
    {
      "name": "production",
      "host": "your-postgres-host.com",
      "port": 5432,
      "database": "myapp",
      "user": "readonly_user",
      "password": "********",
      "ssl": true
    }
  ],
  "mysql": [
    {
      "name": "analytics",
      "host": "your-mysql-host.com",
      "port": 3306,
      "database": "analytics",
      "user": "readonly_user",
      "password": "********"
    }
  ],
  "sqlite": [
    {
      "name": "local",
      "filepath": "/data/myapp.db",
      "readonly": true
    }
  ],
  "queryTimeout": 30,
  "maxRows": 1000,
  "logDatasetName": "logs-sql-mcp"
}
```

**Important**: All passwords and the API key are marked as secret inputs and will never appear in logs.

### 3. Enable Standby Mode

1. Go to your Actor's **Settings** → **Standby** tab
2. Enable Standby
3. Copy your Standby hostname (e.g., `https://sql-databases-mcp.apify.actor`)

### 4. Configure MCP Client

Add to your Claude Desktop config (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "sql-databases": {
      "url": "https://your-actor-name.apify.actor/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer sk_live_your_secure_random_key_here"
      }
    }
  }
}
```

For Cursor or Windsurf, check their respective MCP configuration documentation.

## Available Tools

Once configured, your AI assistant will have access to these tools:

### General

- `db.ping` - Test connectivity to all configured databases

### PostgreSQL

For each PostgreSQL connection named `{name}`:
- `postgres.{name}.describe_schema` - Get table and column information
- `postgres.{name}.execute_query` - Execute a SELECT query

### MySQL

For each MySQL connection named `{name}`:
- `mysql.{name}.describe_schema` - Get table and column information
- `mysql.{name}.execute_query` - Execute a SELECT query

### SQLite

For each SQLite connection named `{name}`:
- `sqlite.{name}.describe_schema` - Get table and column information
- `sqlite.{name}.execute_query` - Execute a SELECT query

## Security Features

### Read-Only Enforcement

All queries are validated to be SELECT statements only. The following operations are blocked:
- INSERT, UPDATE, DELETE
- DROP, CREATE, ALTER, TRUNCATE
- GRANT, REVOKE
- File operations (OUTFILE, DUMPFILE, etc.)

### Query Limits

- **Row Limit**: Configurable max rows per query (default: 1000)
- **Timeout**: Configurable query timeout (default: 30 seconds)
- **Auto-LIMIT**: Queries without LIMIT are automatically limited

### Secret Protection

All sensitive data is marked as secret in the input schema:
- API keys
- Database passwords
- Connection strings

Secrets are never logged to Datasets or error messages.

### API Key Authentication

All MCP requests require a valid Bearer token:

```bash
curl -X POST https://your-actor.apify.actor/mcp \
  -H "Authorization: Bearer your-api-key" \
  -H "Content-Type: application/json" \
  -d '{"method": "tools/list"}'
```

## Query Logging

All tool executions are logged to an Apify Dataset for audit purposes.

### Log Entry Format

```json
{
  "timestamp": "2025-11-06T12:34:56.789Z",
  "tool": "postgres.production.execute_query",
  "dbType": "postgresql",
  "dbName": "production",
  "query": "SELECT * FROM users LIMIT 10",
  "rowsReturned": 10,
  "durationMs": 123,
  "success": true
}
```

### Viewing Logs

1. Go to Apify Console → **Storage** → **Datasets**
2. Open dataset: `logs-sql-mcp` (or your configured name)
3. View in descending order to see most recent queries

## Local Development

```bash
# Install dependencies
npm install

# Set up test database credentials in .env
echo "API_KEY=dev-test-key" > .env

# Run in development mode
npm run dev

# Test health endpoint
curl http://localhost:4321/

# Test MCP endpoint (requires database config)
curl -X POST http://localhost:4321/mcp \
  -H "Authorization: Bearer dev-test-key" \
  -H "Content-Type: application/json" \
  -d '{"method": "tools/list", "params": {}}'
```

## Architecture

```
┌─────────────────────────────────────────────────┐
│  AI Assistant (Claude/Cursor/Windsurf)         │
└─────────────────┬───────────────────────────────┘
                  │ MCP Streamable HTTP
                  │ (Authorization: Bearer ...)
┌─────────────────▼───────────────────────────────┐
│  Apify Standby Actor (Always-On)                │
│  ┌───────────────────────────────────────────┐  │
│  │  Express Server (Port 4321)               │  │
│  │  ┌─────────────┐    ┌──────────────────┐ │  │
│  │  │ GET /       │    │ POST /mcp        │ │  │
│  │  │ (Health)    │    │ (MCP Endpoint)   │ │  │
│  │  └─────────────┘    └──────────────────┘ │  │
│  │                            │              │  │
│  │                   ┌────────▼────────┐     │  │
│  │                   │  API Key Auth   │     │  │
│  │                   └────────┬────────┘     │  │
│  │                   ┌────────▼────────┐     │  │
│  │                   │   MCP Server    │     │  │
│  │                   │  (Tool Router)  │     │  │
│  │                   └────────┬────────┘     │  │
│  └─────────────────────────┬──┴────────────┬─┘  │
│              ┌─────────────▼──┐  ┌─────────▼──┐ │
│              │  DB Adapters   │  │  Dataset   │ │
│              │  (PG/MySQL/    │  │  Logger    │ │
│              │   SQLite)      │  │            │ │
│              └────────┬───────┘  └─────┬──────┘ │
└───────────────────────┼──────────────┬─┼────────┘
                        │              │ │
         ┌──────────────┼──────┐       │ │
         │              │      │       │ │
    ┌────▼────┐  ┌─────▼───┐  │       │ │
    │ Postgres│  │  MySQL  │  │       │ │
    └─────────┘  └─────────┘  │       │ │
                     ┌─────────▼───┐   │ │
                     │   SQLite    │   │ │
                     └─────────────┘   │ │
                                   ┌───▼─▼──────┐
                                   │  Apify     │
                                   │  Dataset   │
                                   └────────────┘
```

## File Structure

```
db-mcp/
├── .actor/
│   ├── actor.json              # Standby configuration
│   └── input_schema.json       # Input schema with secrets
├── src/
│   ├── main.ts                 # Express server & startup
│   ├── mcp-server.ts           # MCP SDK integration
│   ├── types.ts                # TypeScript interfaces
│   ├── auth/
│   │   └── apikey.ts           # Bearer token auth
│   ├── databases/
│   │   ├── connection-manager.ts  # Pool management
│   │   ├── postgres.ts         # PostgreSQL adapter
│   │   ├── mysql.ts            # MySQL adapter
│   │   └── sqlite.ts           # SQLite adapter
│   └── logging/
│       └── dataset-logger.ts   # Apify Dataset logger
├── Dockerfile
├── package.json
├── tsconfig.json
└── README.md
```

## Troubleshooting

### Connection Issues

**Problem**: Actor fails to connect to database

**Solutions**:
- Check firewall rules (Apify IPs must be allowed)
- Verify credentials are correct
- Ensure SSL settings match your database requirements
- Check database is accessible from external networks

### Authentication Errors

**Problem**: 401 Unauthorized when calling MCP endpoint

**Solutions**:
- Verify API key in Actor Input matches your client config
- Ensure `Authorization: Bearer <token>` header is included
- Check for typos in the API key

### Query Timeouts

**Problem**: Queries timing out

**Solutions**:
- Increase `queryTimeout` in Actor Input
- Optimize slow queries (add indexes, reduce data scanned)
- Consider reducing `maxRows` limit

## Best Practices

### Database User Permissions

Create dedicated read-only users for MCP access:

**PostgreSQL**:
```sql
CREATE USER readonly_user WITH PASSWORD 'secure_password';
GRANT CONNECT ON DATABASE myapp TO readonly_user;
GRANT USAGE ON SCHEMA public TO readonly_user;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO readonly_user;
```

**MySQL**:
```sql
CREATE USER 'readonly_user'@'%' IDENTIFIED BY 'secure_password';
GRANT SELECT ON myapp.* TO 'readonly_user'@'%';
FLUSH PRIVILEGES;
```

### API Key Generation

Generate a secure random API key:

```bash
# macOS/Linux
openssl rand -base64 32

# Or use a password manager
```

### Connection Pooling

The Actor automatically manages connection pools:
- PostgreSQL: 10 connections per database
- MySQL: 10 connections per database
- SQLite: Single connection per file (thread-safe)

## Monitoring

### Health Check

```bash
curl https://your-actor.apify.actor/
```

Returns:
```json
{
  "status": "ok",
  "version": "1.0.0",
  "server": "sql-databases-mcp",
  "databases": {
    "postgresql": ["production"],
    "mysql": ["analytics"],
    "sqlite": ["local"]
  },
  "timestamp": "2025-11-06T12:34:56.789Z"
}
```

### Query Logs

Access logs via Apify API:

```bash
curl "https://api.apify.com/v2/datasets/logs-sql-mcp/items?token=YOUR_APIFY_TOKEN&limit=100&desc=1"
```

## Current Deployment Status

### ✅ Production Ready

The SQL Databases MCP Actor is **fully operational** and deployed on Apify Standby:

- **Build**: 1.0.11 (latest)
- **Status**: Running 24/7 on Apify Standby
- **Connection**: Successfully connected to Claude Desktop via mcp-remote
- **Tools**: 3 database tools available (db_ping, postgres_neon_employees_describe_schema, postgres_neon_employees_execute_query)
- **Authentication**: OAuth via Apify + optional Bearer token for local development

### Deployment Architecture

```
Claude Desktop
    ↓ (mcp-remote with OAuth)
Apify Standby Actor
    ↓ (Streamable HTTP)
MCP Server (Express + MCP SDK)
    ↓ (Connection Pool)
PostgreSQL Database (Neon)
```

### How to Use

The Actor is already configured in Claude Desktop. You can:

1. **Query the database schema**:
   ```
   "Show me the database schema for neon-employees"
   ```

2. **Execute queries**:
   ```
   "Query the neon-employees database and show me the first 10 rows from the employees table"
   ```

3. **Test connectivity**:
   ```
   "Ping all database connections"
   ```

## Development Journey & Lessons Learned

### Initial Challenge: 60-Second Timeout

**Problem**: After OAuth authentication succeeded, all MCP requests to the Apify Standby Actor would timeout after exactly 60 seconds.

**Investigation Process**:
1. Verified health check endpoint worked fine (GET /)
2. Confirmed OAuth authentication was completing successfully
3. Noticed the timeout occurred specifically on the `initialize` MCP request
4. Used Codex to analyze the request flow

**Root Cause**:
The Express.js middleware `express.json()` was consuming the entire request body stream and storing it in `req.body`. However, our MCP transport handler was calling:
```typescript
await transport.handleRequest(req, res);  // ❌ Missing parsed body
```

The MCP SDK's `StreamableHTTPServerTransport.handleRequest()` method then tried to read the request body using `getRawBody(req)`, but the stream was already drained by the JSON middleware. This caused the handler to wait indefinitely for data that would never arrive, eventually timing out.

**Solution**:
Pass the already-parsed body to the transport:
```typescript
await transport.handleRequest(req, res, req.body);  // ✅ Correct
```

**Lesson**: When using Express middleware that consumes request streams (like `express.json()`), always pass the parsed body to any downstream handlers that expect to read the request.

### Second Challenge: Double Authentication

**Problem**: After fixing the timeout, requests were failing with 401 Unauthorized errors.

**Root Cause**:
We implemented Bearer token authentication middleware for local development:
```typescript
app.post('/mcp', auth.middleware(), mcpHandler);
```

However, when running on Apify Standby, the platform already handles authentication via OAuth. Our additional Bearer token check was rejecting legitimate requests that had been authenticated by Apify.

**Solution**:
Detect when running on Apify and skip our custom auth middleware:
```typescript
const isApifyStandby = !!process.env.APIFY_IS_AT_HOME;
const mcpMiddleware = isApifyStandby ? [] : [auth.middleware()];
app.post('/mcp', ...mcpMiddleware, mcpHandler);
```

**Lesson**: When deploying to platforms with built-in authentication, make your custom auth conditional based on the environment.

### Third Challenge: SSE Stream 404 Errors

**Problem**: After successful connection and tool listing, we saw repeated errors:
```
Error from remote server: StreamableHTTPError: Failed to open SSE stream: Not Found
```

**Investigation**:
Examined [Apify's official actors-mcp-server](https://github.com/apify/apify-mcp-server) implementation to see how they handle this.

**Discovery**:
The MCP Streamable HTTP specification defines two modes of operation:
1. **POST-only mode**: Client sends all requests via POST, server responds directly
2. **POST + SSE mode**: Client sends requests via POST, server can push notifications via GET (SSE stream)

Apify's implementation explicitly returns 405 Method Not Allowed for GET /mcp:
```typescript
app.get(Routes.MCP, async (_req: Request, res: Response) => {
    // We don't support GET requests for this server
    // The spec requires returning 405 Method Not Allowed in this case
    res.status(405).set('Allow', 'POST').send('Method Not Allowed');
});
```

**Solution**:
Implemented the same approach:
```typescript
app.get('/mcp', (req, res) => {
  res.status(405).set('Allow', 'POST').send('Method Not Allowed');
});
```

**Lesson**: The MCP Streamable HTTP transport is flexible - SSE streaming is optional. Returning 405 for unsupported methods is the correct way to indicate this to clients, which will then fall back to POST-only mode.

### Fourth Challenge: Tool Naming Validation

**Problem**: Earlier in development, we encountered "tool definition regexp pattern error" in Claude Desktop.

**Root Cause**:
Our tool names used dots:
```typescript
name: "db.ping"
name: "postgres.production.describe_schema"
```

Claude Desktop validates tool names against the pattern `^[a-z0-9_]+$` (lowercase letters, numbers, underscores only).

**Solution**:
Changed all tool names to use underscores:
```typescript
name: "db_ping"
name: "postgres_production_describe_schema"
```

**Lesson**: Always check client-side validation requirements when designing API contracts. The MCP specification is flexible, but individual clients may have stricter requirements.

### Key Takeaways

1. **Stream Consumption**: Middleware that reads request bodies (JSON parsers, body parsers) consume the stream. Always pass parsed data to downstream handlers.

2. **Platform Authentication**: Cloud platforms often provide authentication. Make your custom auth conditional to avoid double-authentication issues.

3. **Specification Flexibility**: The MCP Streamable HTTP spec supports both POST-only and POST+SSE modes. Implement what you need and reject the rest with proper HTTP status codes.

4. **Client Validation**: Different MCP clients may have stricter validation than the spec. Test with your target clients early.

5. **Reference Implementations**: When stuck, examine official reference implementations (like Apify's actors-mcp-server). They often reveal best practices not obvious from specs alone.

6. **Debugging Tools**: Using tools like `mcp-inspector` and `codex` can help identify issues that aren't immediately obvious from logs alone.

### Comparison with Apify's Official Implementation

Key differences from [@apify/actors-mcp-server](https://github.com/apify/apify-mcp-server):

| Feature | Our Implementation | Apify's Implementation |
|---------|-------------------|----------------------|
| **Session Management** | Stateless (new transport per request) | Stateful (session tracking with mcp-session-id) |
| **SSE Support** | Not supported (405) | Separate /sse endpoint for legacy clients |
| **Transport** | Single /mcp endpoint (POST-only) | Multiple endpoints (/mcp, /sse, /message) |
| **Use Case** | Direct database access | Apify Actor orchestration |
| **Authentication** | Bearer token (local) / OAuth (Apify) | OAuth only |

**Why Different?**
Our implementation is simpler because we don't need server-initiated notifications. Database queries are request/response only. Apify's implementation needs SSE for Actor status updates and long-running operations.

## Roadmap

- [ ] Web UI for connection management and log viewing
- [ ] Session management for improved performance
- [ ] Advanced monitoring dashboard
- [ ] Query result caching
- [ ] Support for more database types (MongoDB, Redis, etc.)
- [ ] Streaming large result sets

## License

MIT

## Support

For issues and questions:
- GitHub Issues: [your-repo-url]
- Apify Documentation: https://docs.apify.com/
- MCP Specification: https://modelcontextprotocol.io/
