import { Controller, ExecutionContext, CallHandler, Get, Global, Header, Injectable, Module, NestInterceptor } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { SkipThrottle } from '@nestjs/throttler';
import { Observable, tap } from 'rxjs';
import { MetricsService } from './metrics.service';

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest();
    const res = ctx.switchToHttp().getResponse();
    const end = this.metrics.httpDuration.startTimer();
    // Use the route template (e.g. /workspaces/:id) to keep label cardinality bounded.
    const record = (status: number) =>
      end({ method: req.method, route: req.route?.path ?? 'unmatched', status_code: String(status) });
    return next.handle().pipe(
      tap({
        next: () => record(res.statusCode),
        error: (e) => record(typeof e?.getStatus === 'function' ? e.getStatus() : 500),
      }),
    );
  }
}

@SkipThrottle()
@Controller()
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4')
  scrape() {
    return this.metrics.registry.metrics();
  }
}

@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService, { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor }],
  exports: [MetricsService],
})
export class MetricsModule {}
