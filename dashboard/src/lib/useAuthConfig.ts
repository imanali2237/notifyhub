import { useEffect, useState } from 'react';
import { api } from './api';
import type { AuthConfig } from './types';

/** GET /v1/auth/config, or null while loading (and if the server is unreachable). */
export function useAuthConfig(): AuthConfig | null {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<AuthConfig>('/v1/auth/config', { signal: controller.signal })
      .then(setConfig)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return config;
}
