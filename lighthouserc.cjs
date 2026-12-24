module.exports = {
  ci: {
    collect: {
      startServerCommand: 'corepack pnpm --filter @resumeai/web start',
      startServerReadyPattern: 'Ready in',
      url: ['http://127.0.0.1:3000/'],
      numberOfRuns: 1,
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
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
