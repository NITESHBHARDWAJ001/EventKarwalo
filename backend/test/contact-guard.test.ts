import test from 'node:test';
import assert from 'node:assert/strict';
import { findContactDetails } from '../src/modules/vendors/contact-guard';

test('catches phone numbers in common disguises', () => {
  for (const t of ['call 9876543210', 'ph: +91 98765 43210', '98765-43210', '9 8 7 6 5 4 3 2 1 0', 'nine eight seven six five four three two one zero', '+91-9876543210']) {
    assert.equal(findContactDetails(t), 'phone', t);
  }
});

test('catches emails, links, handles and off-platform hints', () => {
  assert.equal(findContactDetails('mail me at raj@gmail.com'), 'email');
  assert.equal(findContactDetails('raj (at) gmail (dot) com'), 'email');
  assert.equal(findContactDetails('see www.mystudio.in'), 'link');
  assert.equal(findContactDetails('mystudio.com for more'), 'link');
  assert.equal(findContactDetails('follow @raj_photos'), 'handle');
  assert.equal(findContactDetails('ping me on WhatsApp'), 'app');
});

test('catches UPI ids and payment apps', () => {
  assert.equal(findContactDetails('pay me on raj@okaxis'), 'payment');
  assert.equal(findContactDetails('send it by GPay'), 'payment');
  assert.equal(findContactDetails('bank transfer is fine'), 'payment');
});

test('leaves ordinary profile text alone', () => {
  for (const t of [
    'Award-winning wedding photography since 2012', 'Packages from 150000 for a full day', 'Serves 560001, 560002 and 560034',
    '10 years of experience, team of 12', 'Weddings, corporate events & college fests.', 'Rs. 45,000 per event', '2 photographers, 1 videographer',
  ]) assert.equal(findContactDetails(t), null, t);
});
