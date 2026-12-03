import { createApp } from '../server.ts';

let appPromise: ReturnType<typeof createApp> | null = null;

export default async function handler(req: unknown, res: unknown) {
  if (!appPromise) {
    appPromise = createApp();
  }
  const app = await appPromise;
  return (app as (r: unknown, s: unknown) => unknown)(req, res);
}
