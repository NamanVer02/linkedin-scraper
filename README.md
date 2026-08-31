# LinkedIn Profile API

A reverse-engineered REST API for extracting LinkedIn profile data. Built as part of a hiring challenge to demonstrate API reverse engineering skills.

## 🎯 Project Overview

This project provides a public REST API that accepts LinkedIn profile URLs and returns structured JSON data by reverse-engineering LinkedIn's internal Voyager API. The solution demonstrates:

- **API Reverse Engineering**: Understanding and utilizing LinkedIn's internal APIs
- **Clean Architecture**: Well-structured Node.js/Express application
- **Production-Ready Features**: Rate limiting, caching, logging, error handling
- **Security Best Practices**: Secure credential management, input validation
- **Test Coverage**: Comprehensive unit and integration tests

## 🏗️ Architecture

### Technology Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **HTTP Client**: Axios
- **Validation**: Joi
- **Logging**: Winston
- **Testing**: Jest + Supertest
- **Security**: Helmet, CORS, Rate Limiting

### Project Structure

```
linkedin-scraper/
├── src/
│   ├── index.js                 # Express server entry point
│   ├── config.js                # Configuration management
│   ├── routes/
│   │   └── profile.js           # Profile API endpoint
│   ├── scrapers/
│   │   ├── linkedinClient.js    # LinkedIn Voyager API client
│   │   └── parser.js            # Response parser & normalizer
│   ├── cache/
│   │   └── cache.js             # In-memory cache with TTL
│   └── utils/
│       └── logger.js            # Winston logger configuration
├── tests/
│   ├── parser.test.js           # Parser unit tests
│   └── profile.test.js          # API route integration tests
├── .env.example                 # Environment variables template
├── .gitignore                   # Git ignore rules
└── package.json                 # Dependencies and scripts
```

## 🔍 Reverse Engineering Approach

### LinkedIn's Voyager API

LinkedIn's internal "Voyager" API is used by their frontend applications. Here's how we reverse-engineered it:

1. **Discovery**: Used browser DevTools Network tab to observe LinkedIn's web app making API calls
2. **Authentication**: Identified session-based authentication using `li_at` and `JSESSIONID` cookies
3. **Endpoints**: Mapped profile data endpoints:
   - Profile data: `/identity/profiles/{publicIdentifier}/profileView`
   - Contact info: `/identity/profiles/{publicIdentifier}/profileContactInfo`
4. **Request Headers**: Replicated required headers including `csrf-token`, `User-Agent`, and cookie authentication
5. **Response Structure**: Analyzed the deeply nested JSON structure and extracted relevant fields

### Key Challenges & Solutions

| Challenge | Solution |
|-----------|----------|
| **Nested JSON Structure** | Built a parser that traverses LinkedIn's complex response format and normalizes it into a clean schema |
| **Rate Limiting** | Implemented in-memory caching (24hr TTL) and API rate limiting (100 req/min) |
| **Authentication** | Session cookie-based auth using `li_at` and `JSESSIONID` from a logged-in LinkedIn account |
| **Field Localization** | Handle LinkedIn's `{ localized: "..." }` pattern across all text fields |
| **Optional Fields** | Use optional chaining throughout to gracefully handle missing data |

## 🛡️ Anti-Ban & Stealth Features

To avoid triggering LinkedIn's bot detection systems, the scraper implements several stealth techniques:

### 1. CSRF Token Injection
LinkedIn validates every request against a CSRF token that must match the `JSESSIONID` cookie value. The client automatically extracts and injects this token into every request header, ensuring session integrity matches legitimate browser traffic.

### 2. Human Delay (Jitter)
Machines request instantly; humans click, wait, and load. We introduce random delays between **500-2000ms** before each API call, eliminating the robotic request-response cadence that triggers LinkedIn's rate-limiting systems.

### 3. User-Agent Rotation
Static User-Agents create detectable patterns. The system rotates between **6 common desktop browsers** (Chrome, Safari, Edge, Firefox) across macOS and Windows, mimicking diverse real-world browsing sessions.

### Implementation Details

The `LinkedInClient` class (`src/scrapers/linkedinClient.js`) implements these features:

```javascript
// CSRF token extraction (removes quotes from JSESSIONID)
_getCsrfToken() {
  const jsessionId = this.cookies.JSESSIONID;
  return jsessionId ? jsessionId.replace(/"/g, '') : null;
}

// Human-like delay with jitter
async _humanDelay(min = 500, max = 2000) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, delay));
}

// User-Agent rotation from pool of 6 browsers
_getRandomUserAgent() {
  const userAgents = [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ...', // Chrome macOS
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ...', // Chrome Windows
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 ...', // Safari macOS
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ... Edg/120.0.0.0', // Edge Windows
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0', // Firefox macOS
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0', // Firefox Windows
  ];
  return userAgents[Math.floor(Math.random() * userAgents.length)];
}
```

## 🚀 Setup & Installation

### Prerequisites

- Node.js 18+ and npm
- A LinkedIn account (for authentication cookies)

### 1. Clone & Install

```bash
git clone <repository-url>
cd linkedin-scraper
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Edit `.env` with your configuration:

```env
# Server Configuration
PORT=3000
NODE_ENV=development

# LinkedIn Authentication (use session cookies)
LINKEDIN_LI_AT=your_li_at_cookie_here
LINKEDIN_JSESSIONID=your_jsessionid_cookie_here

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=100

# Caching
CACHE_TTL_SECONDS=86400

# Logging
LOG_LEVEL=info
```

### 3. Extract LinkedIn Session Cookies

To authenticate with LinkedIn's API, you need session cookies from an authenticated browser session:

#### Chrome/Edge DevTools:
1. Log into linkedin.com in your browser
2. Open DevTools (F12 or right-click → Inspect)
3. Go to **Application** tab → **Cookies** → `https://www.linkedin.com`
4. Copy the values of:
   - `li_at` → paste into `LINKEDIN_LI_AT`
   - `JSESSIONID` → paste into `LINKEDIN_JSESSIONID`

#### Firefox DevTools:
1. Log into linkedin.com
2. Open DevTools (F12)
3. Go to **Storage** tab → **Cookies** → `https://www.linkedin.com`
4. Copy the same cookie values

> **⚠️ Security Note**: These cookies provide full access to your LinkedIn account. Never commit them to version control or share them publicly.

### 4. Run the Server

```bash
# Development mode (with nodemon auto-reload)
npm run dev

# Production mode
npm start
```

Server starts at `http://localhost:3000`

### 5. Run Tests

```bash
npm test
```

All 12 tests should pass:
- 7 parser tests (location, experience, education, skills, etc.)
- 4 API route tests (validation, error handling, success cases)

## 📡 API Documentation

### Base URL
```
http://localhost:3000/api
```

### Endpoints

#### `GET /api/health`
Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2026-08-30T12:00:00.000Z",
  "uptime": 123.456,
  "version": "1.0.0"
}
```

#### `GET /api/profile`
Extract LinkedIn profile data by URL.

**Query Parameters:**
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | Yes | LinkedIn profile URL (e.g., `https://www.linkedin.com/in/username/`) |
| `cache` | boolean | No | Use cached data if available (default: `true`) |
| `fields` | string | No | Comma-separated fields to return (e.g., `profile,experience`) |

**Example Request:**
```bash
curl "http://localhost:3000/api/profile?url=https://www.linkedin.com/in/williamhgates/"
```

**Success Response (200):**
```json
{
  "success": true,
  "data": {
    "profile": {
      "id": "williamhgates",
      "firstName": "Bill",
      "lastName": "Gates",
      "fullName": "Bill Gates",
      "headline": "Co-chair, Bill & Melinda Gates Foundation",
      "location": {
        "city": "Seattle",
        "state": "Washington",
        "country": "United States"
      },
      "profileImage": {
        "url": "https://media.licdn.com/dms/image/...",
        "alt": "Bill Gates photo"
      },
      "about": "Co-chair of the Bill & Melinda Gates Foundation...",
      "publicIdentifier": "williamhgates"
    },
    "experience": [
      {
        "id": "...",
        "title": "Co-chair",
        "company": "Bill & Melinda Gates Foundation",
        "location": "Seattle, WA",
        "startDate": { "month": 1, "year": 2000 },
        "endDate": null,
        "isCurrent": true,
        "description": "..."
      }
    ],
    "education": [...],
    "skills": [...],
    "certifications": [...],
    "languages": [...]
  },
  "metadata": {
    "requestId": "req_1234567890_abc123",
    "scrapedAt": "2026-08-30T12:00:00.000Z",
    "cacheHit": false
  }
}
```

**Error Responses:**

| Status | Error | Description |
|--------|-------|-------------|
| 400 | Validation Error | Invalid or missing URL parameter |
| 401 | Authentication Error | LinkedIn session cookies are invalid |
| 404 | Profile Not Found | LinkedIn profile doesn't exist |
| 429 | Rate Limit Exceeded | Too many requests (max 100/min) |
| 500 | Internal Server Error | Server-side error |

**Example Error (400):**
```json
{
  "error": "Validation Error",
  "details": [
    "Must be a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username/)"
  ]
}
```

### Field Filtering

Request specific fields only:

```bash
curl "http://localhost:3000/api/profile?url=...&fields=profile,experience"
```

Returns only `profile` and `experience` sections.

## 🧪 Testing Strategy

### Unit Tests (`tests/parser.test.js`)

Tests the data transformation layer that normalizes LinkedIn's Voyager API responses:

- Complete profile parsing with all fields
- Individual section parsing (location, experience, education, skills, certifications, languages)
- Empty/missing data handling
- Nested object traversal
- Date normalization

### Integration Tests (`tests/profile.test.js`)

Tests the Express API endpoints with mocked dependencies:

- Input validation (missing URL, invalid URL format, non-LinkedIn URLs)
- Successful profile retrieval
- Error handling (auth failures, rate limits, 404s)
- Response structure validation

### Running Tests

```bash
# Run all tests
npm test

# Run with coverage
npm test -- --coverage

# Run specific test file
npm test -- tests/parser.test.js
```

## 🔒 Security Considerations

### Credentials Management
- **Never commit** `.env` files or credentials to version control
- `.gitignore` excludes all `.env*` files except `.env.example`
- Session cookies provide full account access—rotate them regularly

### Rate Limiting
- 100 requests per minute per IP address
- Prevents abuse and respects LinkedIn's infrastructure
- Returns 429 status when exceeded

### Input Validation
- Joi schema validation on all inputs
- URL format validation (must be valid LinkedIn profile URL)
- Query parameter sanitization

### Security Headers
- Helmet.js for security headers
- CORS configuration for allowed origins
- CSP, X-Frame-Options, etc.

### HTTPS in Production
- Deploy behind HTTPS reverse proxy (nginx, Cloudflare)
- Use environment-specific CORS origins

## 📊 Features

### Caching Layer
- In-memory cache with configurable TTL (default: 24 hours)
- Reduces redundant API calls to LinkedIn
- Cache key generation based on URL + requested fields
- Cache statistics endpoint available

### Structured Logging
- Winston logger with multiple transports
- JSON-formatted logs for structured querying
- Separate error and combined log files
- Request ID tracking for debugging

### Error Handling
- Global error handler with request ID
- Specific error types (auth, rate limit, not found)
- Stack traces in development mode only
- User-friendly error messages

## 🚢 Deployment

### Environment Variables for Production

```env
NODE_ENV=production
PORT=3000
LINKEDIN_LI_AT=<your-production-cookie>
LINKEDIN_JSESSIONID=<your-production-cookie>
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=100
CACHE_TTL_SECONDS=86400
LOG_LEVEL=warn
```

### Deployment Platforms

#### Railway
```bash
railway login
railway init
railway up
```

#### Heroku
```bash
heroku create your-app-name
git push heroku main
heroku config:set LINKEDIN_LI_AT=... LINKEDIN_JSESSIONID=...
```

#### Vercel (Serverless)
Requires minor adjustments for serverless deployment (export handler instead of app.listen).

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Configure production LinkedIn session cookies
- [ ] Set up HTTPS (reverse proxy or platform SSL)
- [ ] Update CORS allowed origins
- [ ] Enable production logging (warn/error level)
- [ ] Set up monitoring (uptime, error tracking)
- [ ] Configure environment-specific rate limits
- [ ] Document public API URL

## 🛠️ Development

### Available Scripts

```bash
npm start       # Start production server
npm run dev     # Start development server with nodemon
npm test        # Run test suite
npm run lint    # Lint code (if configured)
```

### Code Style

- Use async/await over callbacks
- Prefer optional chaining (`?.`) for nested object access
- Use descriptive variable names
- Add JSDoc comments for complex functions
- Follow Express best practices

### Adding New Endpoints

1. Create route handler in `src/routes/`
2. Add validation schema using Joi
3. Implement business logic
4. Add error handling
5. Write tests in `tests/`
6. Update API documentation

## 📝 BMAD Development Process

This project was built using the **BMAD (Breakthrough Method of Agile AI-Driven Development)** framework, which structures development into clear phases:

### Sprint 1: Context & Requirements
- Analyzed hiring challenge requirements
- Defined project scope and constraints
- Documented reverse engineering approach

### Sprint 2: Architecture & Design
- Chose technology stack (Node.js/Express)
- Designed file structure and module boundaries
- Planned authentication and caching strategies

### Sprint 3: Implementation
- Built LinkedIn API client with Voyager endpoints
- Implemented parser for data normalization
- Created Express server with middleware
- Added caching and rate limiting

### Sprint 4: Testing & QA
- Wrote unit tests for parser logic
- Created integration tests for API routes
- Verified error handling and edge cases
- All 12 tests passing ✅

### Sprint 5: Documentation & Deployment
- Comprehensive README with setup guide
- API documentation with examples
- Deployment instructions
- Security best practices

## 🤝 Contributing

This is a hiring challenge submission. For questions or feedback, please contact the repository owner.

## 📄 License

ISC

## ⚠️ Disclaimer

This project is for educational and demonstration purposes. It reverse-engineers LinkedIn's internal APIs, which may violate LinkedIn's Terms of Service. Use at your own risk. The author is not responsible for any misuse or consequences of using this code.

For production use cases, consider:
- LinkedIn's official Marketing Developer Platform API
- RapidAPI LinkedIn scrapers (paid, compliant alternatives)
- Manual data collection with user consent

## 🙏 Acknowledgments

Built with:
- Express.js for the web framework
- Axios for HTTP requests
- Jest for testing
- Winston for logging
- BMAD framework for structured development
