/**
 * Cache utility
 * Implements in-memory caching with configurable TTL
 */

const logger = require('../utils/logger');

class Cache {
  constructor(ttlSeconds = 86400) {
    this.store = new Map();
    this.ttl = ttlSeconds * 1000; // Convert to milliseconds
  }

  /**
   * Get cached value if exists and not expired
   */
  get(key) {
    const entry = this.store.get(key);

    if (!entry) {
      logger.debug(`Cache miss for key: ${key}`);
      return null;
    }

    const now = Date.now();
    if (now > entry.expiry) {
      this.store.delete(key);
      logger.debug(`Cache expired for key: ${key}`);
      return null;
    }

    logger.debug(`Cache hit for key: ${key}`);
    return entry.value;
  }

  /**
   * Set value in cache with TTL
   */
  set(key, value) {
    const expiry = Date.now() + this.ttl;
    this.store.set(key, {
      value,
      expiry,
      createdAt: Date.now(),
    });
    logger.debug(`Cache set for key: ${key}`);
  }

  /**
   * Delete value from cache
   */
  delete(key) {
    this.store.delete(key);
    logger.debug(`Cache deleted for key: ${key}`);
  }

  /**
   * Clear all cache entries
   */
  clear() {
    this.store.clear();
    logger.info('Cache cleared');
  }

  /**
   * Get cache stats
   */
  stats() {
    const now = Date.now();
    let validCount = 0;
    let expiredCount = 0;

    for (const [key, entry] of this.store) {
      if (now > entry.expiry) {
        expiredCount++;
      } else {
        validCount++;
      }
    }

    return {
      total: this.store.size,
      valid: validCount,
      expired: expiredCount,
      ttlSeconds: this.ttl / 1000,
    };
  }

  /**
   * Generate cache key from URL (instance method)
   */
  generateKey(profileUrl, fields = null) {
    return Cache.generateKey(profileUrl, fields);
  }

  /**
   * Generate cache key from URL (static method)
   */
  static generateKey(profileUrl, fields = null) {
    const cleanUrl = profileUrl.replace(/\/+$/, ''); // Remove trailing slashes
    let key = `profile:${Buffer.from(cleanUrl).toString('base64')}`;

    if (fields) {
      key += `:fields:${Buffer.from(JSON.stringify(fields)).toString('base64')}`;
    }

    return key;
  }
}

// Export singleton instance
const cache = new Cache(parseInt(process.env.CACHE_TTL_SECONDS || '86400'));

module.exports = cache;
