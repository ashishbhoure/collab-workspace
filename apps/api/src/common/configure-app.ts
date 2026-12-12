import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';

/** Shared by main.ts and the e2e tests so both run the same pipeline. */
export function configureApp(app: INestApplication) {
  // Behind an ALB / ingress the socket peer is the proxy; trust one hop so rate limiting
  // keys on the real client IP from X-Forwarded-For instead of throttling everyone together.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(helmet());
  app.enableCors({ origin: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks(); // graceful SIGTERM handling for Kubernetes/ECS rollouts
}
