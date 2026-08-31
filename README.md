# LinkedIn Profile API

A reverse‑engineered REST API for LinkedIn profile data. This service provides a clean JSON API that extracts profile information by interacting with LinkedIn's internal Voyager API.

## Overview

The LinkedIn Profile API accepts profile URLs and returns structured data about people, including work experience, education, skills, and contact information. It's designed for applications that need programmatic access to LinkedIn profiles.

## Architecture

Built with Node.js and Express, the service uses session‑based authentication to LinkedIn's Voyager API. It implements multiple layers of rate limiting and behavioral mimicry to maintain session integrity and prevent account restrictions.

### Key Features

- **Session Integrity**: CSRF token injection and rotated user‑agent headers
- **Velocity Control**: In‑memory caching and request rate limiting
- **Anti‑Detection**: Human‑like delays and browser fingerprint rotation
- **Error Handling**: Graceful failure modes for API deprecation and access restrictions

## Getting Started

### Environment Setup

Copy the example environment file and configure LinkedIn session cookies:

```bash
cp .env.example .env
```

Set your LinkedIn cookies in the `.env` file:

```env
LINKEDIN_LI_AT=your_li_at_cookie_here
LINKEDIN_JSESSIONID="your_jsessionid_cookie_here"
```

### Installation

```bash
npm install
npm run dev
```

The server starts on `http://localhost:3000`. Visit `/api/health` to confirm it's running.

### API Usage

```bash
curl "http://localhost:3000/api/profile?url=https://www.linkedin.com/in/username/"
```

The API returns normalized profile data including work history, education, skills, and professional details.

## Production Deployment

### Configuration

Set these environment variables in production:

```env
NODE_ENV=production
PORT=3000
# LinkedIn session cookies
LINKEDIN_LI_AT=...
LINKEDIN_JSESSIONID="..."
# Rate limiting (100 requests/minute)
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=100
# Cache duration (24 hours)
CACHE_TTL_SECONDS=86400
```

### Deployment Platforms

- **Railway**: `railway up`
- **Heroku**: `git push heroku main`
- **Vercel**: Requires serverless function configuration

All deployments should run behind HTTPS with a reverse proxy for SSL termination.

## Development with BMAD

This project was developed using the **Breakthrough Method of Agile AI‑Driven Development (BMAD)** framework. BMAD structures development into distinct phases with clear deliverables:

### Sprint 1: Context & Requirements
- Analyzed the hiring challenge requirements
- Documented reverse‑engineering approach for LinkedIn's Voyager API
- Established technical constraints and success criteria

### Sprint 2: Architecture & Design
- Designed Node.js/Express server architecture
- Planned session authentication flow with CSRF token validation
- Structured data normalization pipelines for LinkedIn's complex responses

### Sprint 3: Implementation
- Built LinkedIn API client with Voyager endpoint integration
- Implemented response parser for LinkedIn's nested JSON structure
- Created caching layer with 24‑hour TTL
- Added rate limiting middleware (100 req/min)

### Sprint 4: Testing & Quality Assurance
- Wrote 24 comprehensive unit and integration tests
- Verified anti‑blocking features (CSRF, delay, user‑agent rotation)
- Tested error handling scenarios (401, 404, 410, 429)
- Achieved 100% test pass rate

### Sprint 5: Anti‑Ban & Stealth Enhancements
- **CSRF Token Injection**: Automatic header validation matching session cookies
- **Human Delay**: Randomized 500‑2000ms delays mimicking natural browsing
- **User‑Agent Rotation**: Six desktop browser fingerprints across macOS/Windows
- **Session Integrity**: Complete header replication of LinkedIn frontend requests

### Sprint 6: Documentation & Deployment
- Production‑ready API documentation
- Deployment guides for major platforms
- Security configuration and monitoring recommendations
- Comprehensive audit of all protection layers

BMAD enabled rapid iteration through focused sprints, with each phase building on validated foundations. The framework's emphasis on structured progression ensured comprehensive feature implementation while maintaining code quality.

## Security Considerations

- Session cookies provide full LinkedIn account access — rotate quarterly
- Never commit `.env` files or credentials to version control
- Deploy behind HTTPS with proper CORS configuration
- Monitor for 429 rate‑limit responses and 410 deprecated‑API errors
- Consider the official LinkedIn Marketing API for production use cases

## API Reference

### `GET /api/health`
Health check endpoint returning server status and uptime.

### `GET /api/profile`
Extract LinkedIn profile data.

**Query Parameters:**
- `url` (required): LinkedIn profile URL
- `cache` (optional): Use cached data (default: true)
- `fields` (optional): Comma‑separated fields to return

**Example:**
```bash
curl "http://localhost:3000/api/profile?url=https://www.linkedin.com/in/username/"
```

## Error Responses

- `400`: Invalid URL format or missing parameters
- `401`: LinkedIn authentication failed (check session cookies)
- `404`: Profile not found or doesn't exist
- `410`: LinkedIn API endpoint deprecated (requires update)
- `429`: Rate limit exceeded (100 requests/minute)
- `500`: Internal server error

## License

ISC

---

This project demonstrates API reverse‑engineering techniques. Consider LinkedIn's official Marketing Developer Platform for production applications that comply with platform terms.