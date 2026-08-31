/**
 * LinkedIn Profile API Server
 * Main entry point for the LinkedIn reverse-engineered API service
 */

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const config = require('./config');
const logger = require('./utils/logger');
const profileRoute = require('./routes/profile');

const app = express();

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false, // Disable CSP for API endpoints
}));
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? ['https://your-deployed-domain.com']
    : ['http://localhost:3000', 'http://localhost:5173'],
  credentials: true,
}));

// Logging middleware
app.use(morgan('combined', { stream: { write: message => logger.info(message.trim()) } }));

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: { error: 'Rate limit exceeded. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply rate limiting to all API routes
app.use('/api', apiLimiter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0',
  });
});

// API documentation endpoint (will be enhanced later)
app.get('/api/docs', (req, res) => {
  res.json({
    api: 'LinkedIn Profile API',
    description: 'Reverse-engineered LinkedIn Profile scraper API',
    endpoints: [
      {
        path: '/api/profile',
        method: 'GET',
        description: 'Fetch LinkedIn profile data by URL',
        parameters: [
          { name: 'url', type: 'string', required: true, description: 'LinkedIn profile URL' },
          { name: 'cache', type: 'boolean', required: false, description: 'Use cache (default: true)' },
          { name: 'fields', type: 'string', required: false, description: 'Comma-separated fields to return' },
        ],
        example: '/api/profile?url=https://www.linkedin.com/in/username/',
      },
      {
        path: '/api/health',
        method: 'GET',
        description: 'Health check endpoint',
      },
    ],
  });
});

// Profile route
app.use('/api', profileRoute);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.url}`,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  res.status(statusCode).json({
    error: statusCode === 500 ? 'Internal Server Error' : 'Error',
    message,
    requestId: req.id || generateRequestId(),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
});

function generateRequestId() {
  return `req_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
}

// Start server
if (require.main === module) {
  const PORT = config.port || 3000;

  app.listen(PORT, () => {
    logger.info(`LinkedIn Profile API server running on port ${PORT}`);
    logger.info(`Environment: ${config.nodeEnv}`);
    logger.info(`Health check: http://localhost:${PORT}/api/health`);
    logger.info(`API Docs: http://localhost:${PORT}/api/docs`);
  });
}

module.exports = app;
