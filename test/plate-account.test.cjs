const customerErrors = require('./helpers/customer-errors.cjs')();
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const compile = (path) => ts.transpileModule(readFileSync(path, 'utf8'), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const plateAccount = compile('src/app/renew/from-plate/page.tsx');
const paymentVerification = compile('src/components/GuestPaymentVerification.tsx');

function mount({ valid = true, accepts = true, draft = true, existing, guest = false, legacy = false, paymentDraftId } = {}) {
  const events = [];
  const states = [], refs = [];
  let stateIndex = 0, refIndex = 0, form, initialized = false;
  const saved = guest
    ? { email: 'customer@example.test', guestRenewal: { plate: 'ABC123DE', documents: ['Vehicle License'], paymentDraftId } }
    : { email: 'customer@example.test', plateDraft: { plate: 'ABC123DE', fullName: 'Test Customer', intent: 'renew' } };
  const auth = { currentUser: { uid: 'previous-user' }, authStateReady: async () => {} };
  const user = { uid: 'verified-user', email: saved.email, emailVerified: true };
  const exports = {};
  const element = (tag, props) => { if (tag === 'form') form = props; };
  runInNewContext(guest && !legacy ? paymentVerification : plateAccount, {
    exports, URLSearchParams,
    window: { history: { replaceState() {} }, location: { href: 'https://example.test/renew/from-plate', search: guest ? '?draft=abc&guest=1' : '?draft=abc', replace: (url) => events.push(url) } },
    require: (name) => ({
      react: {
        useEffect: (effect) => { if (!initialized) { initialized = true; effect(); } },
        useState: (initial) => {
          const i = stateIndex++;
          if (!(i in states)) states[i] = initial;
          return [states[i], (v) => { states[i] = v; }];
        },
        useRef: (initial) => refs[refIndex++] ?? (refs[refIndex - 1] = { current: initial }),
      },
      'react/jsx-runtime': { jsx: element, jsxs: element },
      'firebase/auth': {
        isSignInWithEmailLink: () => valid,
        signOut: async () => { events.push('sign out'); auth.currentUser = null; },
        setPersistence: async () => {},
        signInWithEmailLink: async (_auth, email) => {
          events.push('verify link');
          if (!accepts || email !== saved.email) throw Object.assign(new Error('Used link'), { code: 'auth/invalid-action-code' });
          auth.currentUser = user;
          return { user };
        },
      },
      'firebase/firestore': {
        doc: (_db, collection, uid) => collection + '/' + uid,
        runTransaction: (_db, callback) => callback({
          get: async () => ({ exists: () => Boolean(existing), data: () => existing }),
          set: (ref) => events.push(ref),
        }),
      },
      'next/link': {},
      '@/lib/customer': {
        client: () => ({ auth, db: {} }),
        registrationAgent: async () => 'agent', registrationData: () => ({ role: 'buyer' }), track: async () => {},
      },
      '@/lib/customer-errors': customerErrors,
      '@/lib/guest-payment-draft': { rememberVerifiedGuestPayment: (uid, draft) => events.push('payment ' + uid + ' ' + draft) },
      '@/lib/guest-renewal': {
        saveVerifiedGuestRenewal: async (verified, selection) => {
          assert.equal(verified.uid, auth.currentUser?.uid);
          assert.equal(verified.emailVerified, true);
          assert.equal(selection.fullName, undefined);
          events.push('save ' + selection.plate);
        },
      },
      '@/lib/email-link': {
        readEmailDraft: () => draft ? saved : undefined, clearEmailDraft() {}, clearVerifiedPlate() {},
        rememberVerifiedPlate: (uid) => { events.push('remember ' + uid); return true; },
        requestEmailLink: async () => { events.push('send link'); },
      },
    })[name],
  });
  function render() { stateIndex = 0; refIndex = 0; exports.default({ draftId: 'abc' }); }
  render();
  return { events, settled: () => new Promise(setImmediate), async submit(email) {
    if (email) states[0] = email;
    render();
    form.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
  } };
}

test('a saved session cannot open an account before Firebase verifies the link', async () => {
  const { events, submit } = mount();
  assert.deepEqual(events, []);
  await submit();
  assert.deepEqual(events, ['sign out', 'verify link', 'users/verified-user', 'remember verified-user', '/renew/onboarding']);
});
test('an expired or used link cannot create a profile or reveal an account', async () => {
  const { events, submit } = mount({ accepts: false });
  await submit();
  assert.deepEqual(events, ['sign out', 'verify link']);
});
test('a returning customer keeps their profile and resumes adding the checked car', async () => {
  const { events, submit } = mount({ existing: { role: 'buyer', buyerOnboardingCompleted: true } });
  await submit();
  assert.deepEqual(events, ['sign out', 'verify link', 'remember verified-user', '/renew/add-vehicle']);
});
test('another browser requires the email and opens ordinary onboarding without a draft', async () => {
  const { events, submit } = mount({ draft: false });
  await submit('customer@example.test');
  assert.deepEqual(events, ['sign out', 'verify link', '/renew']);
});
test('a bare callback URL just offers an email link', async () => {
  const { events, submit } = mount({ valid: false, draft: false });
  await submit('customer@example.test');
  assert.deepEqual(events, ['send link']);
});

test('email fallback resumes the guest renewal only after Firebase verifies the email', async () => {
  const valid = mount({ guest: true });
  await valid.settled();
  assert.deepEqual(valid.events, ['sign out', 'verify link', 'save ABC123DE', '/renew/orders']);

  const expired = mount({ guest: true, accepts: false });
  await expired.settled();
  assert.deepEqual(expired.events, ['sign out', 'verify link']);
});

test('website fallback restores delivery details at verified payment checkout', async () => {
  const { events, settled } = mount({ guest: true, paymentDraftId: 'prepared-checkout' });
  await settled();
  assert.deepEqual(events, ['sign out', 'verify link', 'save ABC123DE', 'payment verified-user prepared-checkout', '/renew/checkout']);
});

test('an existing guest email link goes to checkout instead of a contact form', () => {
  const { events } = mount({ guest: true, legacy: true });
  assert.deepEqual(events, ['/renew/checkout/guest?draft=abc&guest=1']);
});
