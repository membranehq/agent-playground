import jwt, { Algorithm } from 'jsonwebtoken';

interface TokenData {
  id: string;
  name: string;
  isAdmin: number;
}

export class IntegrationTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IntegrationTokenError';
  }
}

function getWorkspaceCredentials() {
  const key = process.env.MEMBRANE_WORKSPACE_KEY;
  const secret = process.env.MEMBRANE_WORKSPACE_SECRET;
  if (!key || !secret) {
    throw new IntegrationTokenError('MEMBRANE_WORKSPACE_KEY and MEMBRANE_WORKSPACE_SECRET must be set');
  }
  return { key, secret };
}

export async function generateIntegrationToken(
  userId: string,
  userName: string | null,
): Promise<string> {
  const { key, secret } = getWorkspaceCredentials();

  const tokenData: TokenData = {
    id: userId,
    name: userName || userId,
    isAdmin: 0,
  };

  const options = {
    issuer: key,
    expiresIn: 7200,
    algorithm: 'HS512' as Algorithm,
  };

  return jwt.sign(tokenData, secret, options);
}
