/**
 * API Key authentication middleware for MCP endpoints
 */

import { Request, Response, NextFunction } from 'express';

export class ApiKeyAuth {
  private apiKey: string;

  constructor(apiKey: string) {
    if (!apiKey || apiKey.trim() === '') {
      throw new Error('API key is required');
    }
    this.apiKey = apiKey;
  }

  /**
   * Express middleware to validate Bearer token
   */
  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const authHeader = req.headers.authorization;

      if (!authHeader) {
        res.status(401).json({
          error: 'Unauthorized',
          message: 'Missing Authorization header'
        });
        return;
      }

      const parts = authHeader.split(' ');
      if (parts.length !== 2 || parts[0] !== 'Bearer') {
        res.status(401).json({
          error: 'Unauthorized',
          message: 'Invalid Authorization header format. Expected: Bearer <token>'
        });
        return;
      }

      const token = parts[1];
      if (token !== this.apiKey) {
        res.status(401).json({
          error: 'Unauthorized',
          message: 'Invalid API key'
        });
        return;
      }

      // Authentication successful
      next();
    };
  }

  /**
   * Validate API key directly (for non-Express contexts)
   */
  validate(token: string): boolean {
    return token === this.apiKey;
  }
}
