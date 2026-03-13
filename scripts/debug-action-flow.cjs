const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const { readdirSync } = require('fs');
const { resolve } = require('path');

dotenv.config({ path: resolve(__dirname, '..', '.env.local') });

const WORKSPACE_KEY = process.env.MEMBRANE_WORKSPACE_KEY;
const WORKSPACE_SECRET = process.env.MEMBRANE_WORKSPACE_SECRET;
const API_URI = process.env.MEMBRANE_API_URI || 'https://api.getmembrane.com';

const dirs = readdirSync(resolve(__dirname, '..', 'opencode-customers/workspaces'));
const customerId = dirs[0] || 'debug-user';

const tenantToken = jwt.sign(
  { id: customerId, name: customerId, isAdmin: 0 },
  WORKSPACE_SECRET,
  { issuer: WORKSPACE_KEY, expiresIn: 7200, algorithm: 'HS512' }
);

const CONNECTION_ID = '69affbb80f532acf9deb0fe5';

const headers = {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${tenantToken}`,
};

async function api(method, path, body) {
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);
  const resp = await fetch(`${API_URI}${path}`, opts);
  const text = await resp.text();
  try { return { status: resp.status, data: JSON.parse(text) }; }
  catch { return { status: resp.status, data: text }; }
}

async function main() {
  console.log('Customer ID:', customerId);
  console.log('Connection ID:', CONNECTION_ID);
  console.log('API URI:', API_URI);

  // Step 1: Create action instance with connectionId
  console.log('\n=== STEP 1: Create action instance ===');
  const createResult = await api('POST', '/actions', {
    connectionId: CONNECTION_ID,
    name: 'debug-test-action',
    type: 'run-javascript',
    config: { code: 'module.exports = async () => ({ ok: true })' },
    inputSchema: { type: 'object', properties: {} },
  });
  console.log('Status:', createResult.status);

  if (createResult.status >= 400) {
    console.error('Create failed:', JSON.stringify(createResult.data, null, 2));
    process.exit(1);
  }

  const actionId = createResult.data.id;
  console.log('Action ID:', actionId);
  console.log('State:', createResult.data.state);
  console.log('connectionId in response:', createResult.data.connectionId ?? '(not in response)');

  // Step 2: Fetch it back
  console.log('\n=== STEP 2: Fetch action (with connectionId query) ===');
  const fetch1 = await api('GET', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', fetch1.status);
  console.log('State:', fetch1.data.state);
  console.log('Errors:', JSON.stringify(fetch1.data.errors));

  // Step 3: PUT with connectionId in query (like membrane-replace-action does)
  console.log('\n=== STEP 3: PUT /actions/{id}?connectionId=... (with connectionId in query) ===');
  const put1 = await api('PUT', `/actions/${actionId}?connectionId=${CONNECTION_ID}`, {
    name: 'debug-test-action-updated',
    type: 'run-javascript',
    config: { code: 'module.exports = async () => ({ updated: true })' },
    inputSchema: { type: 'object', properties: { foo: { type: 'string' } } },
  });
  console.log('Status:', put1.status);
  console.log('State:', put1.data.state);
  console.log('Errors:', JSON.stringify(put1.data.errors));

  // Step 4: Fetch after PUT
  console.log('\n=== STEP 4: Fetch after PUT (with connectionId query) ===');
  const fetch2 = await api('GET', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', fetch2.status);
  console.log('State:', fetch2.data.state);
  console.log('Errors:', JSON.stringify(fetch2.data.errors));

  // Step 5: PUT without connectionId in query
  console.log('\n=== STEP 5: PUT /actions/{id} (NO connectionId) ===');
  const put2 = await api('PUT', `/actions/${actionId}`, {
    name: 'debug-test-action-v3',
    type: 'run-javascript',
    config: { code: 'module.exports = async () => ({ v3: true })' },
    inputSchema: { type: 'object', properties: {} },
  });
  console.log('Status:', put2.status);
  if (put2.status >= 400) {
    console.log('Error:', JSON.stringify(put2.data, null, 2));
  } else {
    console.log('State:', put2.data.state);
    console.log('Errors:', JSON.stringify(put2.data.errors));
  }

  // Step 6: Final fetch
  console.log('\n=== STEP 6: Final fetch ===');
  const fetch3 = await api('GET', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', fetch3.status);
  if (fetch3.status >= 400) {
    console.log('Error:', JSON.stringify(fetch3.data, null, 2));
  } else {
    console.log('State:', fetch3.data.state);
    console.log('Errors:', JSON.stringify(fetch3.data.errors));
  }

  // Cleanup
  console.log('\n=== CLEANUP: Delete test action ===');
  const del = await api('DELETE', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', del.status);
}

main().catch(console.error);
