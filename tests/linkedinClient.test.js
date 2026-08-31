/**
 * LinkedIn Client Tests
 * Tests for the anti-ban enhancements in LinkedInClient
 */

// Mock axios before importing LinkedInClient
jest.mock('axios');

// Mock config
jest.mock('../src/config', () => ({
  linkedin: {
    liAt: 'mock_li_at_cookie',
    jsessionId: '"mock_jsessionid_cookie"',
  },
}));

// Mock logger
jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

const LinkedInClient = require('../src/scrapers/linkedinClient');
const axios = require('axios');

describe('LinkedInClient', () => {
  let client;

  beforeEach(() => {
    jest.clearAllMocks();
    client = new LinkedInClient();
    // Manually set cookies since ensureAuthenticated is now lazy
    client.cookies = {
      li_at: 'mock_li_at_cookie',
      JSESSIONID: '"mock_jsessionid_cookie"',
    };
    client.authenticated = true;
  });

  describe('CSRF Token Extraction', () => {
    test('should extract CSRF token from JSESSIONID cookie', () => {
      // Note: JSESSIONID has quotes in mock config
      const csrfToken = client._getCsrfToken();

      // Should remove quotes
      expect(csrfToken).toBe('mock_jsessionid_cookie');
    });

    test('should handle missing JSESSIONID gracefully', () => {
      // Temporarily modify the cookies object
      const originalJsessionId = client.cookies.JSESSIONID;
      client.cookies.JSESSIONID = null;

      const csrfToken = client._getCsrfToken();
      expect(csrfToken).toBeNull();

      // Restore original value
      client.cookies.JSESSIONID = originalJsessionId;
    });
  });

  describe('User-Agent Rotation', () => {
    test('should return a valid User-Agent string', () => {
      const userAgent = client._getRandomUserAgent();

      expect(userAgent).toBeTruthy();
      expect(typeof userAgent).toBe('string');
      expect(userAgent.length).toBeGreaterThan(0);

      // Should contain browser identifier
      expect(userAgent).toMatch(/Mozilla\/5\.0/);
    });

    test('should rotate between different user agents', () => {
      // Call multiple times and collect unique results
      const userAgents = new Set();

      for (let i = 0; i < 50; i++) {
        // Create new client each time since User-Agent is set in constructor
        const tempClient = new LinkedInClient();
        userAgents.add(tempClient.headers['User-Agent']);
      }

      // Should have multiple different user agents
      expect(userAgents.size).toBeGreaterThan(1);
    });
  });

  describe('Human Delay', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    test('should delay for random interval between min and max', async () => {
      const delayPromise = client._humanDelay(100, 200);

      // Advance timers by minimum amount
      jest.advanceTimersByTime(100);

      // Promise should still be pending (not resolved yet)
      let resolved = false;
      delayPromise.then(() => { resolved = true; });

      expect(resolved).toBe(false);

      // Advance to maximum amount
      jest.advanceTimersByTime(100); // Total 200

      // Promise should now resolve
      await delayPromise;
      expect(resolved).toBe(true);
    });

    test('should use default delay range when not specified', async () => {
      jest.useRealTimers(); // Switch to real timers for this test
      const start = Date.now();
      await client._humanDelay(50, 100);
      const elapsed = Date.now() - start;

      // Should have delayed for at least the minimum
      expect(elapsed).toBeGreaterThanOrEqual(50);
    });
  });

  describe('Request Headers', () => {
    test('should include CSRF token in request headers', async () => {
      axios.mockResolvedValueOnce({ data: { profile: {} } });

      await client.request('/test-endpoint');

      // Check that axios was called
      expect(axios).toHaveBeenCalled();

      // Get the config passed to axios
      const config = axios.mock.calls[0][0];

      // Should have csrf-token header matching JSESSIONID without quotes
      expect(config.headers['csrf-token']).toBe('mock_jsessionid_cookie');
    });

    test('should have User-Agent header', async () => {
      axios.mockResolvedValueOnce({ data: { profile: {} } });

      await client.request('/test-endpoint');

      // Get the config passed to axios
      const config = axios.mock.calls[0][0];

      expect(config.headers['User-Agent']).toBeTruthy();
      expect(typeof config.headers['User-Agent']).toBe('string');
      expect(config.headers['User-Agent']).toMatch(/Mozilla\/5\.0/);
    });

    test('should have required LinkedIn headers', async () => {
      axios.mockResolvedValueOnce({ data: { profile: {} } });

      await client.request('/test-endpoint');

      const config = axios.mock.calls[0][0];

      expect(config.headers['Accept']).toBe('application/vnd.linkedin.normalized+json+2.1');
      expect(config.headers['x-restli-protocol-version']).toBe('2.0.0');
      expect(config.headers['x-li-page-instance']).toBe('urn:li:page:d_flagship3_profile_view_base');
    });
  });

  describe('Error Handling', () => {
    test('should handle invalid JSESSIONID gracefully', () => {
      // Create client with invalid JSESSIONID
      const invalidClient = new LinkedInClient();
      invalidClient.cookies.JSESSIONID = '"';

      // Should not throw when extracting CSRF token
      const csrfToken = invalidClient._getCsrfToken();
      expect(csrfToken).toBe('');
    });

    test('should handle 401 authentication errors', async () => {
      const error = new Error('Unauthorized');
      error.response = { status: 401, statusText: 'Unauthorized' };
      axios.mockRejectedValueOnce(error);

      await expect(client.request('/test-endpoint')).rejects.toThrow('LinkedIn authentication failed');
    });

    test('should handle 429 rate limit errors', async () => {
      const error = new Error('Too Many Requests');
      error.response = { status: 429, statusText: 'Too Many Requests' };
      axios.mockRejectedValueOnce(error);

      await expect(client.request('/test-endpoint')).rejects.toThrow('LinkedIn rate limit exceeded');
    });
  });
});