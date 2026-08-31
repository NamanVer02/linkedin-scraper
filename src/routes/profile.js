/**
 * Profile Route
 * Handles GET /api/profile endpoint for fetching LinkedIn profile data
 */

const express = require('express');
const router = express.Router();
const Joi = require('joi');

const LinkedInClient = require('../scrapers/linkedinClient');
const { parseProfile } = require('../scrapers/parser');
const cache = require('../cache/cache');
const logger = require('../utils/logger');

// Input validation schema
const profileQuerySchema = Joi.object({
  url: Joi.string()
    .uri()
    .pattern(/^https?:\/\/(www\.)?linkedin\.com\/in\/[\w-]+\/?$/)
    .required()
    .messages({
      'string.empty': 'LinkedIn profile URL is required',
      'string.uri': 'Must be a valid URL',
      'string.pattern.base': 'Must be a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username/)',
    }),
  cache: Joi.boolean().default(true),
  fields: Joi.string().optional(),
});

/**
 * GET /api/profile
 * Fetch LinkedIn profile data by URL
 */
router.get('/profile', async (req, res, next) => {
  try {
    // Validate query parameters
    const { error, value } = profileQuerySchema.validate(req.query, {
      abortEarly: false,
    });

    if (error) {
      return res.status(400).json({
        error: 'Validation Error',
        details: error.details.map((d) => d.message),
      });
    }

    const { url, cache: useCache, fields } = value;

    // Check cache first if enabled
    const cacheKey = cache.generateKey(url, fields);
    if (useCache) {
      const cachedData = cache.get(cacheKey);
      if (cachedData) {
        logger.info(`Serving cached data for URL: ${url}`);
        return res.json({
          ...cachedData,
          metadata: {
            ...cachedData.metadata,
            cacheHit: true,
          },
        });
      }
    }

    // Initialize LinkedIn client
    const client = new LinkedInClient();

    // Extract public identifier from URL
    const publicIdentifier = client.extractPublicIdentifier(url);
    logger.info(`Extracting profile for publicIdentifier: ${publicIdentifier}`);

    // Fetch raw profile data from LinkedIn
    const rawProfileData = await client.getProfile(publicIdentifier);

    // Fetch contact info (optional)
    let contactInfo = null;
    try {
      contactInfo = await client.getContactInfo(publicIdentifier);
    } catch (contactError) {
      logger.warn(`Could not fetch contact info: ${contactError.message}`);
    }

    // Parse and normalize profile data
    const parsedProfile = parseProfile({
      data: rawProfileData,
      contactInfo,
    });

    // Filter fields if requested
    let responseData = parsedProfile;
    if (fields) {
      const requestedFields = fields.split(',').map((f) => f.trim());
      responseData = filterFields(parsedProfile, requestedFields);
    }

    // Cache the response if caching is enabled
    if (useCache) {
      cache.set(cacheKey, responseData);
    }

    // Return the normalized profile data
    return res.json(responseData);
  } catch (error) {
    logger.error('Profile extraction failed:', error);

    // Handle specific LinkedIn errors
    if (error.message.includes('authentication failed') || error.message.includes('session cookies')) {
      return res.status(401).json({
        error: 'Authentication Error',
        message: error.message || 'LinkedIn authentication failed. Please check backend credentials.',
      });
    }

    if (error.message.includes('rate limit')) {
      return res.status(429).json({
        error: 'Rate Limit Exceeded',
        message: 'LinkedIn rate limit exceeded. Please try again later.',
      });
    }

    if (error.message.includes('410') || error.message.includes('deprecated') || error.message.includes('exhausted')) {
      return res.status(502).json({
        error: 'Upstream API Unavailable',
        message: error.message || 'LinkedIn has deprecated the API endpoint used by this service. The scraper may need updating.',
      });
    }

    if (error.message.includes('403') || error.message.includes('Forbidden') || error.message.includes('blocked')) {
      return res.status(403).json({
        error: 'Access Blocked',
        message: error.message || 'LinkedIn has blocked this request. Your account may be flagged for automated activity.',
      });
    }

    if (error.message.includes('404') || error.message.includes('not found')) {
      return res.status(404).json({
        error: 'Profile Not Found',
        message: 'The requested LinkedIn profile was not found.',
      });
    }

    // Pass to global error handler
    next(error);
  }
});

/**
 * Filter profile data to only return requested fields
 */
function filterFields(data, fields) {
  if (!fields || fields.length === 0) return data;

  const filtered = {
    success: data.success,
    data: {},
    metadata: data.metadata,
  };

  fields.forEach((field) => {
    if (data.data[field] !== undefined) {
      filtered.data[field] = data.data[field];
    }
  });

  return filtered;
}

module.exports = router;
