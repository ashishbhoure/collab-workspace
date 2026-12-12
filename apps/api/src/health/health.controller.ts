import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  /** Liveness probe: process is up. */
  @Get('health')
  health() {
    return { status: 'ok', uptime: process.uptime() };
  }

  /** Readiness probe: extend to check Postgres + Redis once connected. */
  @Get('ready')
  ready() {
    return { status: 'ready' };
  }
}
