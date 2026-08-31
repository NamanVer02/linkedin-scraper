/**
 * API Route Tests
 * Tests for the Express endpoints
 */

const request = require('supertest');
const express = require('express');
const profileRoute = require('../src/routes/profile');

// Mock cache
jest.mock('../src/cache/cache', () => ({
  generateKey: jest.fn().mockReturnValue('mock_key'),
  get: jest.fn(),
  set: jest.fn(),
}));

// Mock LinkedIn API client
jest.mock('../src/scrapers/linkedinClient', () => {
  return jest.fn().mockImplementation(() => {
    return {
      extractPublicIdentifier: jest.fn().mockReturnValue('mockuser'),
      getProfile: jest.fn().mockResolvedValue({
        profile: {
          publicIdentifier: 'mockuser',
          firstName: 'Mock',
          lastName: 'User',
          headline: { localized: 'Mock Headline' },
        },
      }),
      getContactInfo: jest.fn().mockResolvedValue({}),
      // New anti-ban methods
      _getRandomUserAgent: jest.fn().mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'),
      _getCsrfToken: jest.fn().mockReturnValue('mock-csrf-token'),
      _humanDelay: jest.fn().mockResolvedValue(undefined),
    };
  });
});

const app = express();
app.use(express.json());
app.use('/api', profileRoute);
app.use((err, req, res, next) => {
  res.status(err.statusCode || 500).json({ error: err.message });
});

describe('API Routes', () => {
  describe('GET /api/profile', () => {
    test('should return 400 if URL is missing', async () => {
      const response = await request(app).get('/api/profile');
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Error');
    });

    test('should return 400 if URL is invalid format', async () => {
      const response = await request(app).get('/api/profile?url=invalid_url');
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Error');
    });

    test('should return 400 if URL is not a LinkedIn profile format', async () => {
      const response = await request(app).get('/api/profile?url=https://github.com/user');
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation Error');
    });

    test('should return 200 with profile data for valid LinkedIn URL', async () => {
      const validUrl = 'https://www.linkedin.com/in/mockuser/';
      const response = await request(app).get(`/api/profile?url=${validUrl}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.profile.firstName).toBe('Mock');
      expect(response.body.data.profile.lastName).toBe('User');
    });
  });
});
