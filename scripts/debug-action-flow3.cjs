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
  // Step 1: Create
  console.log('\n=== STEP 1: Create ===');
  const c = await api('POST', '/actions', {
    connectionId: CONNECTION_ID,
    name: 'debug-test-with-conn-body',
    type: 'run-javascript',
    config: { code: 'module.exports = async () => ({ ok: true })' },
    inputSchema: { type: 'object', properties: {} },
  });
  if (c.status >= 400) { console.error('Create failed:', JSON.stringify(c.data)); process.exit(1); }
  const actionId = c.data.id;
  console.log('Action ID:', actionId, 'State:', c.data.state);

  // Step 2: PUT with connectionId IN THE BODY
  console.log('\n=== STEP 2: PUT with connectionId IN BODY ===');
  const put1 = await api('PUT', `/actions/${actionId}`, {
    connectionId: CONNECTION_ID,
    name: 'debug-test-updated-with-conn',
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
    console.log('connectionId:', put1.data.connectionId ?? '(not in response)');
  }

  // Step 3: Fetch
  console.log('\n=== STEP 3: Fetch after PUT ===');
  const f = await api('GET', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', f.status);
  if (f.status >= 400) {
    console.log('Error:', JSON.stringify(f.data));
  } else {
    console.log('State:', f.data.state);
  }

  // Step 4: PATCH with just config change (no connectionId)
  console.log('\n=== STEP 4: PATCH with just config (no connectionId) ===');
  const patch1 = await api('PATCH', `/actions/${actionId}`, {
    config: { code: 'module.exports = async () => ({ patched: true })' },
  });
  console.log('Status:', patch1.status);
  if (patch1.status >= 400) {
    console.log('Error:', JSON.stringify(patch1.data));
  } else {
    console.log('State:', patch1.data.state);
    console.log('Errors:', JSON.stringify(patch1.data.errors));
  }

  // Step 5: Fetch again
  console.log('\n=== STEP 5: Final fetch ===');
  const f2 = await api('GET', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Status:', f2.status);
  if (f2.status >= 400) {
    console.log('Error:', JSON.stringify(f2.data));
  } else {
    console.log('State:', f2.data.state);
  }

  // Cleanup
  console.log('\n=== CLEANUP ===');
  const del = await api('DELETE', `/actions/${actionId}?connectionId=${CONNECTION_ID}`);
  console.log('Delete:', del.status);
}

main().catch(console.error);
