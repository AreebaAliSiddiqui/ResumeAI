module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm --filter @resumeai/web start',
      startServerReadyPattern: 'Ready in',
      url: ['http://127.0.0.1:3000/'],
      // A single run is unreliable: a busy CI machine alone can cost over 0.1 in performance.
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median' }],
        'categories:accessibility': ['error', { minScore: 0.9 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
        'categories:seo': ['error', { minScore: 0.9 }],
      },
    },
    upload: {
      target: 'temporary-public-storage',
    },
  },
};
