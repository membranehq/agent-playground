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
  // Step 1: Create action instance
  console.log('\n=== STEP 1: Create action instance ===');
  const createResult = await api('POST', '/actions', {
    connectionId: CONNECTION_ID,
    name: 'debug-test-no-qp',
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

  // Step 2: PUT WITHOUT connectionId in query — just action ID
  console.log('\n=== STEP 2: PUT /actions/{id} (NO connectionId in query) ===');
  const put1 = await api('PUT', `/actions/${actionId}`, {
    name: 'debug-test-no-qp-updated',
    type: 'run-javascript',
    config: { code: 'module.exports = async () => ({ updated: true })' },
    inputSchema: { type: 'object', properties: { foo: { type: 'string' } } },
  });
  console.log('Status:', put1.status);
  if (put1.status >= 400) {
    console.log('Error:', JSON.stringify(put1.data, null, 2));
  } else {
    console.log('State:', put1.data.state);
    console.log('Errors:', JSON.stringify(put1.data.errors));
  }

  // Step 3: Fetch
  console.log('\n=== STEP 3: Fetch after PUT ===');
  const fetch1 = await api('GET', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', fetch1.status);
  if (fetch1.status >= 400) {
    console.log('Error:', JSON.stringify(fetch1.data, null, 2));
  } else {
    console.log('State:', fetch1.data.state);
    console.log('Errors:', JSON.stringify(fetch1.data.errors));
  }

  // Step 4: PATCH instead of PUT
  console.log('\n=== STEP 4: PATCH /actions/{id} ===');
  const patch1 = await api('PATCH', `/actions/${actionId}`, {
    name: 'debug-test-patched',
    config: { code: 'module.exports = async () => ({ patched: true })' },
  });
  console.log('Status:', patch1.status);
  if (patch1.status >= 400) {
    console.log('Error:', JSON.stringify(patch1.data, null, 2));
  } else {
    console.log('State:', patch1.data.state);
    console.log('Errors:', JSON.stringify(patch1.data.errors));
  }

  // Cleanup
  console.log('\n=== CLEANUP ===');
  const del = await api('DELETE', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Delete status:', del.status);
}

main().catch(console.error);
