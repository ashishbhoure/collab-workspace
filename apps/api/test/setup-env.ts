process.env.RATE_LIMIT = '100000';
process.env.AUTH_RATE_LIMIT = '100000';
process.env.JWT_SECRET = 'test-secret';
process.env.REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
process.env.PERSIST_DEBOUNCE_MS = '100';
process.env.ROOM_IDLE_MS = '200';
