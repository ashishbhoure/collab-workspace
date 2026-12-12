export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  return 'dev-only-secret';
}

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? 'postgresql://collab:collab@localhost:5432/collab';
}
