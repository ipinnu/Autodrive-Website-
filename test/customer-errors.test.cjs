const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const loadCustomerErrors = require('./helpers/customer-errors.cjs');

test('Firebase network failures use the action copy unless the browser reports offline', () => {
  const browser = { onLine: true };
  const { errorMessage } = loadCustomerErrors(browser);
  const error = Object.assign(new Error('Firebase: Error (auth/network-request-failed).'), { code: 'auth/network-request-failed' });
  const fallback = 'Couldn’t send your reminder email. Try again.';
  assert.equal(errorMessage(error, fallback), fallback);
  browser.onLine = false;
  assert.equal(errorMessage(error, fallback), 'You’re offline. Reconnect and try again.');
  browser.onLine = true;
  assert.equal(errorMessage(error, fallback), fallback);
});

test('approved validation and auth copy is preserved while unknown details stay hidden', () => {
  const { CustomerError, errorMessage } = loadCustomerErrors();
  assert.equal(errorMessage(new CustomerError('Enter your full name.')), 'Enter your full name.');
  assert.equal(errorMessage({ code: 'auth/invalid-credential', message: 'Provider detail' }), 'Incorrect email or password.');
  assert.equal(errorMessage(new Error('Raw backend details')), 'Please try again later.');
  assert.equal(errorMessage({ code: '__proto__', message: 'Provider detail' }), 'Please try again later.');
});

test('the customer proxy keeps status and hides upstream JSON, HTML and outage details', async () => {
  const source = ts.transpileModule(readFileSync('src/app/api/customer/[...path]/route.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const { readServiceResponse, errorMessage } = loadCustomerErrors();
  for (const [status, body] of [[422, '{"message":"private detail"}'], [502, '<html>proxy detail</html>'], [503, null]]) {
    const route = {};
    runInNewContext(source, {
      exports: route, process, AbortSignal,
      fetch: async () => {
        if (body === null) throw new TypeError('Service unreachable');
        return new Response(body, { status });
      },
      require: (name) => name === '@/lib/bounded-request' ? { readBoundedBody: (request) => request.text() } : require(name),
    });
    const request = new NextRequest('https://example.test/api/customer/checkout/quote', {
      method: 'POST', headers: { Authorization: 'Bearer example' }, body: '{}',
    });
    const response = await route.POST(request, { params: Promise.resolve({ path: ['checkout', 'quote'] }) });
    assert.equal(response.status, status);
    assert.deepEqual(await response.clone().json(), { message: 'Please try again later.' });
    await assert.rejects(readServiceResponse(response), (error) => {
      assert.equal(errorMessage(error, 'Couldn’t load your price. Refresh prices.'), 'Couldn’t load your price. Refresh prices.');
      return true;
    });
  }
});

test('malformed successful responses also use the screen fallback', async () => {
  const { readServiceResponse, errorMessage } = loadCustomerErrors();
  await assert.rejects(readServiceResponse(new Response('<html>proxy detail</html>')), (error) => {
    assert.equal(errorMessage(error, 'Couldn’t upload your document. Try again.'), 'Couldn’t upload your document. Try again.');
    return true;
  });
});

test('plate lookup distinguishes observed Worker errors from network and HTTP failures', async () => {
  const browser = { onLine: true };
  const customerErrors = loadCustomerErrors(browser);
  const plateLookup = {};
  const { outputText } = ts.transpileModule(readFileSync('src/lib/plate-lookup.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let reply;
  let signal;
  runInNewContext(outputText, {
    exports: plateLookup, process, SyntaxError,
    AbortSignal: { timeout: () => signal },
    fetch: () => reply(),
    require: (name) => name === './customer-errors' ? customerErrors : require(name),
  });
  for (const [status, error, copy] of [
    [400, 'invalid_plate', 'Enter a valid plate number.'],
    [404, 'vehicle_not_found', 'No vehicle found. Double-check your plate number.'],
    [400, 'invalid_json', 'Couldn’t send the plate check. Try again.'],
    [404, 'unknown', 'Couldn’t check your plate. Try again later.'],
    [429, null, 'Too many checks. Wait a moment and try again.'],
    [504, null, 'Plate check timed out. Try again.'],
    [502, null, 'Plate check is unavailable. Try again later.'],
    [200, null, 'Plate check is unavailable. Try again later.'],
  ]) {
    signal = new AbortController().signal;
    reply = async () => error
      ? Response.json({ success: false, error, message: 'Upstream detail' }, { status })
      : new Response('<html>Upstream detail</html>', { status });
    await assert.rejects(plateLookup.lookupPlate('ZZZ000ZZ'), { message: copy });
  }

  reply = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(plateLookup.lookupPlate('ZZZ000ZZ'), { message: 'Couldn’t reach the plate checker. Try again.' });
  browser.onLine = false;
  await assert.rejects(plateLookup.lookupPlate('ZZZ000ZZ'), { message: 'You’re offline. Reconnect and try again.' });
  browser.onLine = true;
  signal = AbortSignal.abort();
  await assert.rejects(plateLookup.lookupPlate('ZZZ000ZZ'), { message: 'Plate check timed out. Try again.' });
  signal = new AbortController().signal;
  reply = async () => Response.json({ documents: [{ type: 'Vehicle License', expiryDate: null, status: 'unknown' }] });
  assert.equal((await plateLookup.lookupPlate('ZZZ000ZZ')).documents[0].status, 'unknown');
  reply = async () => Response.json({ documents: [{ type: 'Road Worthiness', status: 'unknown' }] });
  assert.equal((await plateLookup.lookupPlate('ZZZ000ZZ')).documents[0].expiryDate, null);
});
