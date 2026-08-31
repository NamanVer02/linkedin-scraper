/**
 * LinkedIn Client
 * Handles authentication and API requests to LinkedIn's internal Voyager API
 *
 * NOTE: This uses LinkedIn's unofficial internal "Voyager" API.
 * LinkedIn may change or deprecate endpoints at any time.
 * The `identity/dash/profiles` endpoint replaces the deprecated `identity/profiles/{id}/profileView`.
 *
 * Authentication methods (in priority order):
 *   1. Session cookies (li_at + JSESSIONID) from .env
 *   2. Credential-based login (email + password) from .env — obtains its own session
 */

const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');

// Known decorationId values for the dash/profiles endpoint.
// LinkedIn rotates these — if one fails, we try the next.
// These are ordered from most-complete to least-complete.
const PROFILE_DECORATION_IDS = [
  'com.linkedin.voyager.dash.deco.identity.profile.FullProfileWithEntities-93',
  'com.linkedin.voyager.dash.deco.identity.profile.FullProfileWithEntities-57',
  'com.linkedin.voyager.dash.deco.identity.profile.FullProfileWithEntities-35',
  'com.linkedin.voyager.dash.deco.identity.profile.WebTopCardCore-6',
];

const CONTACT_INFO_DECORATION_IDS = [
  'com.linkedin.voyager.dash.deco.identity.profile.ProfileContactInfo-13',
  'com.linkedin.voyager.dash.deco.identity.profile.ProfileContactInfo-12',
];

// Retry configuration
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1000;

class LinkedInClient {
  constructor() {
    this.baseURL = 'https://www.linkedin.com';
    this.apiURL = 'https://www.linkedin.com/voyager/api';
    this.cookies = {};
    this.authenticated = false;
    this.headers = this._initializeHeaders();
  }

  /**
   * Ensure the client is authenticated before making API calls.
   * Tries session cookies first, falls back to credential login.
   */
  async ensureAuthenticated() {
    if (this.authenticated) return;

    const { liAt, jsessionId, email, password } = config.linkedin;

    // Method 1: Use session cookies if provided
    if (liAt && jsessionId) {
      this.cookies = {
        li_at: liAt,
        JSESSIONID: jsessionId,
      };
      logger.info('Using session cookies for authentication');
      this.authenticated = true;
      return;
    }

    // Method 2: Login with credentials
    if (email && password) {
      logger.info('No valid session cookies found. Logging in with credentials...');
      await this._loginWithCredentials(email, password);
      return;
    }

    throw new Error(
      'No authentication method available. ' +
      'Provide either LINKEDIN_LI_AT + LINKEDIN_JSESSIONID (session cookies) ' +
      'or LINKEDIN_EMAIL + LINKEDIN_PASSWORD (credentials) in your .env file.'
    );
  }

  /**
   * Login to LinkedIn using email and password.
   * Obtains its own li_at and JSESSIONID cookies.
   */
  async _loginWithCredentials(email, password) {
    try {
      // Step 1: GET the login page to obtain initial cookies (bcookie, JSESSIONID, etc.)
      logger.info('Step 1: Fetching login page for initial cookies...');
      const loginPageResponse = await axios.get(`${this.baseURL}/login`, {
        headers: {
          'User-Agent': this.headers['User-Agent'],
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        maxRedirects: 5,
        // Don't follow redirects automatically so we can capture cookies
        validateStatus: (status) => status < 400,
      });

      // Extract cookies from Set-Cookie headers
      const initialCookies = this._extractCookiesFromHeaders(loginPageResponse.headers);

      // Extract CSRF token from the login page HTML
      const loginCsrf = this._extractLoginCsrf(loginPageResponse.data);
      if (!loginCsrf) {
        throw new Error('Could not extract CSRF token from LinkedIn login page');
      }

      logger.info('Step 1 complete: Got initial cookies and CSRF token');

      // Add a human delay between steps
      await this._humanDelay(1000, 2500);

      // Step 2: POST credentials to the login endpoint
      logger.info('Step 2: Submitting login credentials...');

      const loginData = new URLSearchParams({
        session_key: email,
        session_password: password,
        loginCsrfParam: loginCsrf,
      });

      const loginResponse = await axios.post(
        `${this.baseURL}/checkpoint/lg/login-submit`,
        loginData.toString(),
        {
          headers: {
            'User-Agent': this.headers['User-Agent'],
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Origin': this.baseURL,
            'Referer': `${this.baseURL}/login`,
            'Cookie': this._buildCookieString(initialCookies),
          },
          maxRedirects: 0,
          // Capture redirect response (302) to extract session cookies
          validateStatus: (status) => status < 400 || status === 302 || status === 303,
        }
      );

      // Extract session cookies from the login response
      const sessionCookies = this._extractCookiesFromHeaders(loginResponse.headers);
      const allCookies = { ...initialCookies, ...sessionCookies };

      // Verify we got the li_at cookie (indicates successful login)
      if (!allCookies.li_at) {
        // Check if we hit a checkpoint (2FA, CAPTCHA, etc.)
        const responseUrl = loginResponse.headers.location || '';
        if (responseUrl.includes('checkpoint') || responseUrl.includes('challenge')) {
          throw new Error(
            'LinkedIn requires additional verification (CAPTCHA or 2FA). ' +
            'Please log in manually in your browser and provide session cookies instead.'
          );
        }
        throw new Error(
          'Login failed — no session cookie received. ' +
          'Credentials may be incorrect, or LinkedIn blocked the login attempt.'
        );
      }

      // Store the cookies
      this.cookies = {
        li_at: allCookies.li_at,
        JSESSIONID: allCookies.JSESSIONID || allCookies.jsessionid || '',
      };

      // If we still don't have a JSESSIONID, we need to fetch one
      if (!this.cookies.JSESSIONID) {
        logger.info('No JSESSIONID from login, fetching from voyager...');
        await this._fetchJsessionId();
      }

      this.authenticated = true;
      logger.info('Login successful! Session cookies obtained.');

    } catch (error) {
      if (error.message.includes('Login failed') || error.message.includes('verification')) {
        throw error;
      }
      logger.error('Credential-based login failed:', { error: error.message });
      throw new Error(`LinkedIn login failed: ${error.message}`);
    }
  }

  /**
   * Fetch a JSESSIONID by making a request to the LinkedIn homepage with li_at
   */
  async _fetchJsessionId() {
    try {
      const response = await axios.get(`${this.baseURL}/voyager/api/me`, {
        headers: {
          'User-Agent': this.headers['User-Agent'],
          'Cookie': `li_at=${this.cookies.li_at}`,
          'Accept': 'application/vnd.linkedin.normalized+json+2.1',
        },
        maxRedirects: 3,
        validateStatus: () => true, // Accept any status to capture cookies
      });

      const cookies = this._extractCookiesFromHeaders(response.headers);
      if (cookies.JSESSIONID) {
        this.cookies.JSESSIONID = cookies.JSESSIONID;
        logger.info('JSESSIONID obtained from voyager endpoint');
      }
    } catch (error) {
      logger.warn('Could not fetch JSESSIONID:', error.message);
    }
  }

  /**
   * Extract cookies from response Set-Cookie headers
   */
  _extractCookiesFromHeaders(headers) {
    const cookies = {};
    const setCookieHeaders = headers['set-cookie'];

    if (!setCookieHeaders) return cookies;

    const cookieArray = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];

    for (const cookieStr of cookieArray) {
      // Parse "name=value; Path=...; ..."
      const firstPart = cookieStr.split(';')[0];
      const eqIndex = firstPart.indexOf('=');
      if (eqIndex > 0) {
        const name = firstPart.substring(0, eqIndex).trim();
        let value = firstPart.substring(eqIndex + 1).trim();
        // Remove surrounding quotes if present
        value = value.replace(/^"|"$/g, '');
        cookies[name] = value;
      }
    }

    return cookies;
  }

  /**
   * Extract CSRF token from the LinkedIn login page HTML
   */
  _extractLoginCsrf(html) {
    if (!html) return null;

    // Look for data-csrf="ajax:..."
    const dataCsrfMatch = html.match(/data-csrf="([^"]+)"/);
    if (dataCsrfMatch) return dataCsrfMatch[1];

    // Look for the loginCsrfParam hidden input
    const csrfMatch = html.match(/name="loginCsrfParam"\s+value="([^"]+)"/);
    if (csrfMatch) return csrfMatch[1];

    // Alternative: look for csrfToken in script tags or attributes
    const altMatch = html.match(/csrfToken['"]\s*:\s*['"]([^'"]+)['"]/);
    if (altMatch) return altMatch[1];

    const dataTokenMatch = html.match(/data-login-csrf="([^"]+)"/);
    if (dataTokenMatch) return dataTokenMatch[1];

    return null;
  }

  /**
   * Build cookie string from a cookies object
   */
  _buildCookieString(cookies) {
    return Object.entries(cookies)
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
  }

  /**
   * Initialize default headers for LinkedIn API requests
   */
  _initializeHeaders() {
    return {
      'User-Agent': this._getRandomUserAgent(),
      'Accept': 'application/vnd.linkedin.normalized+json+2.1',
      'Accept-Language': 'en-US,en;q=0.9',
      'x-li-lang': 'en_US',
      'x-restli-protocol-version': '2.0.0',
      'x-li-page-instance': 'urn:li:page:d_flagship3_profile_view_base',
      'x-li-track': JSON.stringify({
        clientVersion: '1.13.8720',
        mpVersion: '1.13.8720',
        osName: 'web',
        timezoneOffset: -5.5,
        deviceFormFactor: 'DESKTOP',
        mpName: 'voyager-web',
      }),
    };
  }

  /**
   * Get a random User-Agent from a pool of common desktop browsers
   */
  _getRandomUserAgent() {
    const userAgents = [
      // Chrome on macOS
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      // Chrome on Windows
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      // Safari on macOS
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
      // Edge on Windows
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
      // Firefox on macOS
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0',
      // Firefox on Windows
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    ];

    return userAgents[Math.floor(Math.random() * userAgents.length)];
  }

  /**
   * Extract CSRF token from JSESSIONID cookie
   * LinkedIn requires the csrf-token header to match the JSESSIONID value (without quotes)
   */
  _getCsrfToken() {
    const jsessionId = this.cookies.JSESSIONID;
    // Remove quotes if present
    return jsessionId ? jsessionId.replace(/"/g, '') : null;
  }

  /**
   * Add human-like delay (jitter) before making requests
   * Randomized delay between min and max milliseconds
   */
  async _humanDelay(min = 500, max = 2000) {
    const delay = Math.floor(Math.random() * (max - min + 1)) + min;
    logger.debug(`Adding human delay: ${delay}ms`);
    return new Promise(resolve => setTimeout(resolve, delay));
  }

  /**
   * Build cookie string for requests
   */
  _getCookieString() {
    return Object.entries(this.cookies)
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
  }

  /**
   * Sleep helper for retry backoff
   */
  async _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Make authenticated request to LinkedIn Voyager API with retry logic
   */
  async request(endpoint, options = {}) {
    // Ensure we're authenticated before making any API call
    await this.ensureAuthenticated();

    // Add human-like delay before making the request
    await this._humanDelay();

    const url = `${this.apiURL}${endpoint}`;
    const csrfToken = this._getCsrfToken();

    const requestConfig = {
      url,
      method: options.method || 'GET',
      headers: {
        ...this.headers,
        'Cookie': this._getCookieString(),
        ...(csrfToken && { 'csrf-token': csrfToken }),
        ...(options.headers || {}),
      },
      params: options.params || {},
      maxRedirects: 5,
    };

    let lastError = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        logger.info(`Making request to LinkedIn API: ${endpoint} (attempt ${attempt}/${MAX_RETRIES})`);
        const response = await axios(requestConfig);
        return response.data;
      } catch (error) {
        lastError = error;
        const status = error.response?.status;

        logger.warn(`LinkedIn API request failed (attempt ${attempt}/${MAX_RETRIES}): ${error.message}`, {
          endpoint,
          status,
          statusText: error.response?.statusText,
        });

        // Don't retry on auth failures, rate limits, or permanent errors
        if (status === 401) {
          // Session may have expired — try re-authenticating with credentials
          if (config.linkedin.email && config.linkedin.password) {
            logger.info('Session expired (401). Attempting re-authentication with credentials...');
            this.authenticated = false;
            try {
              await this._loginWithCredentials(config.linkedin.email, config.linkedin.password);
              // Update the request config with new cookies
              requestConfig.headers['Cookie'] = this._getCookieString();
              const newCsrf = this._getCsrfToken();
              if (newCsrf) requestConfig.headers['csrf-token'] = newCsrf;
              continue; // Retry with new session
            } catch (reAuthError) {
              logger.error('Re-authentication failed:', reAuthError.message);
            }
          }
          throw new Error('LinkedIn authentication failed. Session cookies expired. Please update li_at and JSESSIONID in .env, or provide valid email/password credentials.');
        }

        if (status === 403) {
          throw new Error('LinkedIn has blocked this request (403 Forbidden). Your account may have been flagged for automated activity. Try using fresh session cookies.');
        }

        if (status === 429) {
          throw new Error('LinkedIn rate limit exceeded. Please try again later.');
        }

        if (status === 410) {
          throw new Error(`LinkedIn endpoint deprecated (410 Gone): ${endpoint}. The API endpoint has been permanently removed by LinkedIn.`);
        }

        // Handle redirect loops — usually means session cookies are expired
        if (error.code === 'ERR_FR_TOO_MANY_REDIRECTS' || error.message.includes('redirect')) {
          // Try re-authenticating with credentials if available
          if (config.linkedin.email && config.linkedin.password && !this._reAuthAttempted) {
            this._reAuthAttempted = true;
            logger.info('Redirect loop detected. Attempting re-authentication with credentials...');
            this.authenticated = false;
            try {
              await this._loginWithCredentials(config.linkedin.email, config.linkedin.password);
              requestConfig.headers['Cookie'] = this._getCookieString();
              const newCsrf = this._getCsrfToken();
              if (newCsrf) requestConfig.headers['csrf-token'] = newCsrf;
              continue; // Retry with new session
            } catch (reAuthError) {
              logger.error('Re-authentication failed:', reAuthError.message);
            }
          }
          throw new Error('LinkedIn session cookies are expired (redirect loop). Please update your .env with fresh cookies or valid email/password credentials.');
        }

        // Retry on transient errors (5xx, network errors)
        if (attempt < MAX_RETRIES) {
          const backoffMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1) + Math.random() * 500;
          logger.info(`Retrying in ${Math.round(backoffMs)}ms...`);
          await this._sleep(backoffMs);
        }
      }
    }

    // All retries exhausted
    logger.error(`LinkedIn API request failed after ${MAX_RETRIES} attempts: ${lastError.message}`, {
      endpoint,
      status: lastError.response?.status,
      statusText: lastError.response?.statusText,
    });
    throw lastError;
  }

  /**
   * Extract public identifier from LinkedIn profile URL
   * Examples:
   *   https://www.linkedin.com/in/username/ -> username
   *   https://www.linkedin.com/in/username -> username
   */
  extractPublicIdentifier(profileUrl) {
    try {
      const url = new URL(profileUrl);
      const pathParts = url.pathname.split('/').filter(Boolean);

      // Expected format: /in/{publicIdentifier}
      if (pathParts[0] === 'in' && pathParts[1]) {
        return pathParts[1];
      }

      throw new Error('Invalid LinkedIn profile URL format');
    } catch (error) {
      throw new Error(`Failed to parse LinkedIn URL: ${error.message}`);
    }
  }

  /**
   * Fetch profile data by public identifier using the dash/profiles endpoint.
   * Tries multiple decorationId values since LinkedIn rotates them.
   */
  async getProfile(publicIdentifier) {
    let lastError = null;

    for (const decorationId of PROFILE_DECORATION_IDS) {
      try {
        logger.info(`Trying profile fetch with decorationId: ${decorationId}`);

        const data = await this.request('/identity/dash/profiles', {
          params: {
            q: 'memberIdentity',
            memberIdentity: publicIdentifier,
            decorationId,
          },
        });

        logger.info(`Profile fetched successfully with decorationId: ${decorationId}`);
        return data;
      } catch (error) {
        lastError = error;

        // If it's a 410, the decorationId may be deprecated — try the next one
        if (error.message.includes('410') || error.message.includes('deprecated')) {
          logger.warn(`decorationId ${decorationId} appears deprecated, trying next...`);
          continue;
        }

        // If it's a 400 (bad request), the decorationId may be invalid — try next
        if (error.response?.status === 400) {
          logger.warn(`decorationId ${decorationId} returned 400, trying next...`);
          continue;
        }

        // For other errors (auth, rate limit, etc.), don't try more decorationIds
        throw error;
      }
    }

    // All decorationIds failed
    logger.error('All profile decorationId variants failed');
    throw new Error(
      `Failed to fetch LinkedIn profile for "${publicIdentifier}". ` +
      `All known API endpoints/decorationIds have been exhausted. ` +
      `LinkedIn may have updated their internal API. ` +
      `Last error: ${lastError?.message || 'unknown'}`
    );
  }

  /**
   * Fetch profile contact info using the dash endpoint
   */
  async getContactInfo(publicIdentifier) {
    let lastError = null;

    for (const decorationId of CONTACT_INFO_DECORATION_IDS) {
      try {
        logger.info(`Trying contact info fetch with decorationId: ${decorationId}`);

        const data = await this.request('/identity/dash/profiles', {
          params: {
            q: 'memberIdentity',
            memberIdentity: publicIdentifier,
            decorationId,
          },
        });

        logger.info(`Contact info fetched successfully with decorationId: ${decorationId}`);
        return data;
      } catch (error) {
        lastError = error;

        if (error.message.includes('410') || error.response?.status === 400) {
          logger.warn(`Contact info decorationId ${decorationId} failed, trying next...`);
          continue;
        }

        throw error;
      }
    }

    logger.warn('All contact info decorationId variants failed');
    throw new Error(
      `Failed to fetch contact info for "${publicIdentifier}". ` +
      `Last error: ${lastError?.message || 'unknown'}`
    );
  }

  /**
   * Validate that session is authenticated
   */
  async validateSession() {
    try {
      // Make a simple request to check if cookies are valid
      await this.request('/me');
      logger.info('LinkedIn session validated successfully');
      return true;
    } catch (error) {
      logger.error('LinkedIn session validation failed', { error: error.message });
      return false;
    }
  }
}

module.exports = LinkedInClient;
