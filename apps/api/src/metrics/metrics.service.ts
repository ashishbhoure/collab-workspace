import { Injectable } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/** Prometheus metrics. Each app instance owns its registry (no global state). */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly wsConnections = new Gauge({
    name: 'collab_ws_connections',
    help: 'Current WebSocket connections',
    registers: [this.registry],
  });

  readonly activeDocuments = new Gauge({
    name: 'collab_active_documents',
    help: 'Documents currently loaded in memory',
    registers: [this.registry],
  });

  readonly syncMessages = new Counter({
    name: 'collab_sync_messages_total',
    help: 'Collaboration protocol messages handled',
    labelNames: ['type'],
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry });
  }
}
