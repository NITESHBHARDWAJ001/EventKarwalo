import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkDraft, defaultPlan, draftFrom, draftTotal, emptyDraft, planAmounts, refundText, toPayload, type QuoteDraft, type QuoteRules } from './quote-draft';

const rules: QuoteRules = {
  minAdvancePercent: 10, defaultAdvancePercent: 30, maxInstallments: 4, balanceDaysBeforeEvent: 7, bidVisibility: 'off', kycRequired: true, kycApproved: true,
  refundTiers: [{ minDaysBefore: 14, percent: 100 }, { minDaysBefore: 7, percent: 50 }, { minDaysBefore: 0, percent: 0 }],
};
const draft = (over: Partial<QuoteDraft> = {}): QuoteDraft => ({ ...emptyDraft(rules), items: [{ name: 'DJ set', description: '', quantity: '1', unit: 'FIXED', unitPrice: '20000' }, { name: 'Extra hour', description: '', quantity: '2', unit: 'PER_HOUR', unitPrice: '3000' }], ...over });

describe('quotation totals', () => {
  it('adds the lines and takes the discount off', () => {
    assert.equal(draftTotal(draft()), 26000);
    assert.equal(draftTotal(draft({ discount: '1000' })), 25000);
  });
  it('treats a half-typed line as zero instead of breaking', () => {
    assert.equal(draftTotal(draft({ items: [{ name: 'x', description: '', quantity: '', unit: 'EACH', unitPrice: '500' }] })), 0);
  });
});

describe('checking a quotation before it is sent', () => {
  it('accepts a good one', () => assert.equal(checkDraft(draft(), rules), null));
  it('asks for a name, a quantity and a price', () => {
    assert.match(checkDraft(draft({ items: [{ name: '', description: '', quantity: '1', unit: 'EACH', unitPrice: '5' }] }), rules)!, /Name item 1/);
    assert.match(checkDraft(draft({ items: [{ name: 'DJ', description: '', quantity: '0', unit: 'EACH', unitPrice: '5' }] }), rules)!, /quantity/);
    assert.match(checkDraft(draft({ items: [{ name: 'DJ', description: '', quantity: '1', unit: 'EACH', unitPrice: '' }] }), rules)!, /Enter a price/);
  });
  it('refuses a discount bigger than the items, and a zero total', () => {
    assert.match(checkDraft(draft({ discount: '99999' }), rules)!, /discount/);
    assert.match(checkDraft(draft({ items: [{ name: 'Free', description: '', quantity: '1', unit: 'FIXED', unitPrice: '0' }] }), rules)!, /at least ₹1/);
  });
  it('limits how long a quotation stays valid', () => {
    assert.match(checkDraft(draft({ validDays: '120' }), rules)!, /1 to 90 days/);
    assert.equal(checkDraft(draft({ validDays: '' }), rules), null, 'no limit is allowed');
  });
  it('checks the payment plan against the platform limits', () => {
    const plan = (...s: [string, string, string][]) => s.map(([label, percent, daysBeforeEvent]) => ({ label, percent, daysBeforeEvent }));
    assert.equal(checkDraft(draft({ schedule: plan(['Advance', '20', ''], ['Balance', '80', '7']) }), rules), null);
    assert.match(checkDraft(draft({ schedule: plan(['Advance', '40', ''], ['Balance', '50', '7']) }), rules)!, /add up to 90%/);
    assert.match(checkDraft(draft({ schedule: plan(['Advance', '5', ''], ['Balance', '95', '7']) }), rules)!, /at least 10%/);
    assert.match(checkDraft(draft({ schedule: plan(['Advance', '30', ''], ['Balance', '70', '']) }), rules)!, /how many days/);
    assert.match(checkDraft(draft({ schedule: plan(['First', '30', ''], ['Second', '30', '7'], ['Third', '40', '14']) }), rules)!, /closer to the event/);
    assert.match(checkDraft(draft({ schedule: plan(['One', '20', ''], ['Two', '20', '30'], ['Three', '20', '20'], ['Four', '20', '10'], ['Five', '20', '5']) }), rules)!, /At most 4/);
  });
});

describe('what is sent to the server', () => {
  it('turns what was typed into numbers, and trims empty extras', () => {
    const p = toPayload(draft({ discount: '500', inclusions: ['  Setup  ', ''], terms: '   ', validDays: '7' }));
    assert.deepEqual(p.items[0], { name: 'DJ set', description: null, quantity: 1, unit: 'FIXED', unitPrice: 20000 });
    assert.equal(p.discount, 500);
    assert.deepEqual(p.inclusions, ['Setup']);
    assert.equal(p.terms, null);
    assert.ok(p.validUntil && new Date(p.validUntil).getTime() > Date.now() + 6 * 86_400_000);
    assert.deepEqual(p.schedule.map((s) => [s.percent, s.daysBeforeEvent]), [[30, null], [70, 7]]);
  });
  it('never sends a due date for the first payment', () => {
    const p = toPayload(draft({ schedule: [{ label: 'Advance', percent: '50', daysBeforeEvent: '99' }, { label: 'Balance', percent: '50', daysBeforeEvent: '7' }] }));
    assert.equal(p.schedule[0]!.daysBeforeEvent, null);
  });
  it('reopens a sent quotation for editing', () => {
    const back = draftFrom({ items: [{ name: 'DJ', description: null, quantity: 2, unit: 'PER_DAY', unitPrice: 100, lineTotal: 200 }], subtotal: 200, discount: 0, inclusions: ['A'], exclusions: [], terms: null, validUntil: null, schedule: [{ label: 'Full payment', percent: 100, daysBeforeEvent: null }] });
    assert.equal(back.items[0]!.quantity, '2');
    assert.equal(back.validDays, '');
    assert.equal(back.schedule[0]!.daysBeforeEvent, '');
  });
});

describe('payment plans', () => {
  it('splits a total so the parts add up exactly', () => {
    const parts = planAmounts(10001, [33, 33, 34]);
    assert.equal(parts.reduce((a, b) => a + b, 0), 10001);
    assert.deepEqual(planAmounts(1000, [30, 70]), [300, 700]);
  });
  it('builds the platform default', () => {
    assert.deepEqual(defaultPlan(rules).map((s) => s.percent), ['30', '70']);
    assert.equal(defaultPlan({ defaultAdvancePercent: 100, balanceDaysBeforeEvent: 7 }).length, 1);
  });
});

describe('refund wording', () => {
  it('describes each tier in plain words', () => {
    assert.deepEqual(refundText(rules.refundTiers), [
      '14 or more days before the event: 100% back',
      '7 to 13 days before the event: 50% back',
      'Less than 7 days before the event: 0% back',
    ]);
  });
});
