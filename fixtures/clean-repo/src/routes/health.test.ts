import { getHealthStatus } from './health';

export function testHealth(): boolean {
  return getHealthStatus().ok;
}
