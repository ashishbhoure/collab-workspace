import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const build = async (query: jest.Mock) => {
    const mod = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: DataSource, useValue: { query } }],
    }).compile();
    return mod.get(HealthController);
  };

  it('reports ok', async () => {
    const c = await build(jest.fn());
    expect(c.health().status).toBe('ok');
  });

  it('is ready when the database answers', async () => {
    const c = await build(jest.fn().mockResolvedValue([{ '?column?': 1 }]));
    await expect(c.ready()).resolves.toEqual({ status: 'ready' });
  });

  it('is not ready when the database is down', async () => {
    const c = await build(jest.fn().mockRejectedValue(new Error('down')));
    await expect(c.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
