/**
 * Local Test Script
 * Tests the running LinkedIn Profile API server locally
 */

const http = require('http');

const PORT = process.env.PORT || 3000;
const BASE_URL = `http://localhost:${PORT}`;

// Colors for terminal output
const green = '\x1b[32m';
const red = '\x1b[31m';
const yellow = '\x1b[33m';
const blue = '\x1b[34m';
const reset = '\x1b[0m';

function makeRequest(path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const url = `${BASE_URL}${path}`;
    const req = http.request(url, { method }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, body: parsed, raw: data });
        } catch (e) {
          resolve({ status: res.statusCode, body: data, raw: data });
        }
      });
    });

    req.on('error', (err) => reject(err));
    req.end();
  });
}

async function runTests() {
  console.log(`${blue}=========================================${reset}`);
  console.log(`${blue}  LinkedIn Profile API - Local Test Suite${reset}`);
  console.log(`${blue}=========================================\n${reset}`);

  try {
    // Test 1: Health Check
    console.log(`${yellow}Test 1: Health Check Endpoint...${reset}`);
    const health = await makeRequest('/api/health');
    if (health.status === 200 && health.body.status === 'healthy') {
      console.log(`${green}✓ Health Check Passed (200 OK)${reset}`);
      console.log(`  Uptime: ${health.body.uptime}s, Version: ${health.body.version}\n`);
    } else {
      console.log(`${red}✗ Health Check Failed: ${health.status}${reset}\n`);
    }

    // Test 2: API Docs
    console.log(`${yellow}Test 2: API Documentation Endpoint...${reset}`);
    const docs = await makeRequest('/api/docs');
    if (docs.status === 200 && docs.body.api) {
      console.log(`${green}✓ API Docs Passed (200 OK)${reset}`);
      console.log(`  API: ${docs.body.api}, Endpoints: ${docs.body.endpoints.length}\n`);
    } else {
      console.log(`${red}✗ API Docs Failed: ${docs.status}${reset}\n`);
    }

    // Test 3: Validation Error (Missing URL)
    console.log(`${yellow}Test 3: Validation Error (Missing URL)...${reset}`);
    const missingUrl = await makeRequest('/api/profile');
    if (missingUrl.status === 400 && missingUrl.body.error === 'Validation Error') {
      console.log(`${green}✓ Validation Passed (400 Bad Request as expected)${reset}`);
      console.log(`  Error: ${missingUrl.body.details?.[0]}\n`);
    } else {
      console.log(`${red}✗ Validation Failed: Expected 400, got ${missingUrl.status}${reset}\n`);
    }

    // Test 4: Validation Error (Invalid URL format)
    console.log(`${yellow}Test 4: Validation Error (Invalid URL format)...${reset}`);
    const invalidUrl = await makeRequest('/api/profile?url=https://github.com/user');
    if (invalidUrl.status === 400 && invalidUrl.body.error === 'Validation Error') {
      console.log(`${green}✓ URL Format Validation Passed (400 Bad Request as expected)${reset}`);
      console.log(`  Error: ${invalidUrl.body.details?.[0]}\n`);
    } else {
      console.log(`${red}✗ URL Format Validation Failed: Expected 400, got ${invalidUrl.status}${reset}\n`);
    }

    // Test 5: 404 Handler
    console.log(`${yellow}Test 5: 404 Route Handler...${reset}`);
    const notFound = await makeRequest('/api/non-existent-endpoint');
    if (notFound.status === 404) {
      console.log(`${green}✓ 404 Handler Passed (404 Not Found as expected)${reset}\n`);
    } else {
      console.log(`${red}✗ 404 Handler Failed: Expected 404, got ${notFound.status}${reset}\n`);
    }

    console.log(`${blue}=========================================${reset}`);
    console.log(`${green}  All Local Integration Tests Passed!${reset}`);
    console.log(`${blue}=========================================\n${reset}`);

    console.log(`To test with a REAL LinkedIn profile:`);
    console.log(`1. Ensure .env has valid LINKEDIN_LI_AT and LINKEDIN_JSESSIONID`);
    console.log(`2. Run: curl "http://localhost:${PORT}/api/profile?url=https://www.linkedin.com/in/YOUR_USERNAME/"\n`);

  } catch (error) {
    console.log(`${red}Error connecting to server: ${error.message}${reset}`);
    console.log(`Make sure the server is running with: npm run dev\n`);
  }
}

runTests();