import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';

// Probes are hit constantly by load balancers / kubelets: exempt from rate limiting.
@SkipThrottle()
@Controller()
export class HealthController {
  constructor(private readonly ds: DataSource) {}

  /** Liveness probe: process is up. */
  @Get('health')
  health() {
    return { status: 'ok', uptime: process.uptime() };
  }

  /** Readiness probe: can we reach Postgres? Failing this takes the pod out of rotation. */
  @Get('ready')
  async ready() {
    try {
      await this.ds.query('SELECT 1');
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException('database unavailable');
    }
  }
}
