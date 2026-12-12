import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const mod = await Test.createTestingModule({ controllers: [HealthController] }).compile();
    controller = mod.get(HealthController);
  });

  it('reports ok', () => {
    expect(controller.health().status).toBe('ok');
  });

  it('reports ready', () => {
    expect(controller.ready()).toEqual({ status: 'ready' });
  });
});
