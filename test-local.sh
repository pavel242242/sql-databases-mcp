#!/bin/bash
# Test script for SQL Databases MCP Actor (local development)

set -e

API_KEY="${API_KEY:-development-key}"
BASE_URL="${BASE_URL:-http://localhost:4321}"

echo "🧪 Testing SQL Databases MCP Actor"
echo "=================================="
echo "Base URL: $BASE_URL"
echo ""

# Test 1: Health check
echo "✓ Test 1: Health check (GET /)"
response=$(curl -s "$BASE_URL/")
echo "$response" | jq '.'
echo ""

# Test 2: MCP endpoint without auth (should fail with 401)
echo "✓ Test 2: MCP endpoint without auth (expecting 401)"
http_code=$(curl -s -o /dev/null -w "%{http_code}" \
  -X POST "$BASE_URL/mcp" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')

if [ "$http_code" = "401" ]; then
  echo "✓ Correctly rejected unauthorized request (401)"
else
  echo "✗ Expected 401, got $http_code"
fi
echo ""

# Test 3: MCP endpoint with auth - list tools
echo "✓ Test 3: MCP list tools (with auth)"
response=$(curl -s \
  -X POST "$BASE_URL/mcp" \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')

if echo "$response" | jq -e '.result.tools' > /dev/null 2>&1; then
  echo "✓ Successfully listed tools:"
  echo "$response" | jq '.result.tools[] | .name' | head -10
  tool_count=$(echo "$response" | jq '.result.tools | length')
  echo "Total tools: $tool_count"
else
  echo "✗ Failed to list tools"
  echo "$response" | jq '.'
fi
echo ""

# Test 4: Call db.ping tool
echo "✓ Test 4: Call db.ping tool"
response=$(curl -s \
  -X POST "$BASE_URL/mcp" \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc":"2.0",
    "id":2,
    "method":"tools/call",
    "params":{
      "name":"db.ping",
      "arguments":{}
    }
  }')

if echo "$response" | jq -e '.result' > /dev/null 2>&1; then
  echo "✓ db.ping succeeded:"
  echo "$response" | jq '.result.content[0].text' | jq '.'
else
  echo "✗ db.ping failed"
  echo "$response" | jq '.'
fi
echo ""

echo "=================================="
echo "✓ All tests completed!"
