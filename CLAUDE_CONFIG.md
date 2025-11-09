# Claude Desktop Configuration Guide

This guide shows you how to configure Claude Desktop to connect to your SQL Databases MCP Actor.

## Prerequisites

1. Your Actor is deployed to Apify with Standby enabled
2. You have your Standby URL (e.g., `https://sql-databases-mcp.apify.actor`)
3. You have configured your API key in the Actor Input

## Configuration Location

### macOS

```
~/Library/Application Support/Claude/claude_desktop_config.json
```

### Windows

```
%APPDATA%\Claude\claude_desktop_config.json
```

### Linux

```
~/.config/Claude/claude_desktop_config.json
```

## Configuration Format

Add this to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "sql-databases": {
      "url": "https://YOUR-ACTOR-NAME.apify.actor/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer YOUR-API-KEY-HERE"
      }
    }
  }
}
```

## Step-by-Step Instructions

### 1. Get Your Standby URL

1. Go to Apify Console
2. Open your Actor
3. Go to the **Standby** tab
4. Copy the Standby URL (it should end with `.apify.actor`)

### 2. Get Your API Key

1. In Apify Console, go to your Actor
2. Open the **Settings** or **Input** tab
3. Copy the API key you configured in the `apiKey` field

### 3. Create/Edit Configuration File

**If the file doesn't exist yet:**

```bash
# macOS/Linux
mkdir -p ~/Library/Application\ Support/Claude
touch ~/Library/Application\ Support/Claude/claude_desktop_config.json
```

**Edit the file:**

```bash
# macOS
open ~/Library/Application\ Support/Claude/claude_desktop_config.json

# Linux
nano ~/.config/Claude/claude_desktop_config.json
```

### 4. Add Configuration

Replace `YOUR-ACTOR-NAME` with your actual Actor Standby hostname and `YOUR-API-KEY-HERE` with your API key:

```json
{
  "mcpServers": {
    "sql-databases": {
      "url": "https://sql-databases-mcp.apify.actor/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer sk_live_abc123xyz789"
      }
    }
  }
}
```

### 5. Restart Claude Desktop

Quit Claude Desktop completely and reopen it.

## Verification

### Test in Claude Desktop

Once configured, try asking Claude:

```
What database tools do you have available?
```

Claude should respond with a list of tools like:
- `db.ping` - Test connectivity
- `postgres.{name}.describe_schema` - Get PostgreSQL schema
- `postgres.{name}.execute_query` - Execute PostgreSQL queries
- Similar tools for MySQL and SQLite

### Example Queries

```
Can you show me the schema of the production database?
```

```
Run a query to get the count of users in the production database
```

```
What tables are available in the analytics MySQL database?
```

## Multiple MCP Servers

You can configure multiple MCP servers in the same file:

```json
{
  "mcpServers": {
    "sql-databases": {
      "url": "https://sql-databases-mcp.apify.actor/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer sk_live_abc123"
      }
    },
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/files"]
    }
  }
}
```

## Troubleshooting

### "No MCP servers found"

- Check that the file path is correct
- Ensure the JSON is valid (use a JSON validator)
- Restart Claude Desktop after making changes

### "Connection failed" or "Unauthorized"

- Verify your Standby URL is correct
- Check that your API key matches the one in Actor Input
- Ensure the Actor is deployed and Standby is enabled
- Test the endpoint manually:
  ```bash
  curl https://your-actor.apify.actor/ -H "Authorization: Bearer your-key"
  ```

### "Tools not appearing"

- Make sure you have databases configured in Actor Input
- Check Actor logs in Apify Console for errors
- Verify the Actor is running (Standby should show as active)

## Security Notes

- Never commit your `claude_desktop_config.json` to version control
- Keep your API key secret
- Rotate API keys periodically
- Use different API keys for different environments (dev/prod)

## Additional Resources

- [MCP Documentation](https://modelcontextprotocol.io/)
- [Apify Standby Guide](https://docs.apify.com/platform/actors/running/standby)
- [Claude Desktop MCP Setup](https://docs.anthropic.com/claude/docs/model-context-protocol)
