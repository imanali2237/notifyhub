export type ServiceStatus = 'up' | 'down';

export interface HealthReport {
  status: 'ok' | 'error';
  version: string;
  services: Record<'postgres' | 'mongo' | 'redis', ServiceStatus>;
}
