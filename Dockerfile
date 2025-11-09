# Use official Node.js LTS image
FROM node:20-alpine

# Install build dependencies for native modules (better-sqlite3)
RUN apk add --no-cache python3 make g++

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install dependencies
RUN npm ci --production=false

# Copy source code
COPY src ./src
COPY .actor ./.actor

# Build TypeScript
RUN npm run build

# Remove dev dependencies to reduce image size
RUN npm prune --production

# Expose web server port (default 4321, overridden by Apify env var)
EXPOSE 4321

# Set environment
ENV NODE_ENV=production

# Start the Actor
CMD ["npm", "start"]
