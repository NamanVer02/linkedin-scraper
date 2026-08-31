/**
 * Configuration module
 * Loads and validates environment variables for the LinkedIn API service
 */

require('dotenv').config();

const config = {
  // Server
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',

  // LinkedIn Authentication
  linkedin: {
    liAt: process.env.LINKEDIN_LI_AT,
    jsessionId: process.env.LINKEDIN_JSESSIONID,
    email: process.env.LINKEDIN_EMAIL,
    password: process.env.LINKEDIN_PASSWORD,
  },

  // Rate Limiting
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'),
    max: parseInt(process.env.RATE_LIMIT_MAX || '100'),
  },

  // Caching
  cache: {
    ttlSeconds: parseInt(process.env.CACHE_TTL_SECONDS || '86400'), // 24 hours
  },

  // Logging
  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
};

// Validation - only run in production or development, not in test
function validateConfig() {
  const errors = [];

  // Check for at least one auth method
  const hasSessionAuth =
    config.linkedin.liAt && config.linkedin.jsessionId;
  const hasCredentialAuth =
    config.linkedin.email && config.linkedin.password;

  if (!hasSessionAuth && !hasCredentialAuth) {
    errors.push(
      'LinkedIn authentication required: Either provide LINKEDIN_LI_AT + LINKEDIN_JSESSIONID (session) or LINKEDIN_EMAIL + LINKEDIN_PASSWORD (credentials)'
    );
  }

  if (errors.length > 0) {
    console.error('Configuration validation errors:');
    errors.forEach((err) => console.error(`  - ${err}`));

    // Only exit if not in test environment
    if (process.env.NODE_ENV !== 'test') {
      process.exit(1);
    } else {
      console.warn('Config validation warnings (test environment):', errors);
    }
  }
}

// Run validation on require
validateConfig();

module.exports = config;
