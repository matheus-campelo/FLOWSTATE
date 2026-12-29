import { describe, expect, it } from 'vitest';

describe('scaffold smoke test', () => {
  it('runs Vitest in the Node environment', () => {
    const targetFps = 60;
    const frameBudgetMs = 1000 / targetFps;
    expect(frameBudgetMs).toBeLessThanOrEqual(16.7);
  });
});
