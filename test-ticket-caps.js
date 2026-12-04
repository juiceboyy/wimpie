#!/usr/bin/env node
/**
 * test-ticket-caps.js - Automated tests for ticket caps, Mollie iDEAL flow & Brevo emails
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const adminApi = require('./netlify/functions/admin-api').handler;
const ticketsApi = require('./netlify/functions/tickets-api').handler;
const mollieWebhook = require('./netlify/functions/mollie-webhook').handler;
const { validateShows, validateTicketCountUpdate } = require('./netlify/functions/admin-validators');
const { resolveLocalStatePath, resolveEnvironmentKey, STATE_BRANCH } = require('./netlify/functions/ticket-store');
const { buildBuyerPaidEmail, buildAdminPaidEmail } = require('./netlify/functions/ticket-email');

const LOCAL_EVENT = { headers: { host: 'localhost:3000' } };

function cleanLocalStateFiles() {
    ['test', 'production'].forEach(envKey => {
        const p = resolveLocalStatePath(envKey);
        if (fs.existsSync(p)) fs.unlinkSync(p);
    });
}

async function runTests() {
    console.log('--- Starting Mollie Ticketing & Cap Test Suite ---');
    const originalEnv = { ...process.env };
    const originalFetch = global.fetch;
    process.env.ADMIN_PIN = 'test-secret-pin-123';
    process.env.GITHUB_REPO = 'juiceboyy/wimpie';
    process.env.GITHUB_BRANCH = 'test';
    delete process.env.GITHUB_TOKEN;
    delete process.env.CONTEXT;
    delete process.env.MOLLIE_API_KEY;
    delete process.env.BREVO_API_KEY;
    cleanLocalStateFiles();

    try {
        // 1. Check shows.json caps & environment isolation
        console.log('1. Testing shows.json initial caps and environment key resolution...');
        const showsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'shows.json'), 'utf-8'));
        const showJan = showsData.shows.find(s => s.slug === 'show-8-januari');
        const showFeb = showsData.shows.find(s => s.slug === 'show-6-februari');
        assert.strictEqual(showJan.maxTickets, 100);
        assert.strictEqual(showFeb.maxTickets, 60);
        assert.strictEqual(resolveEnvironmentKey({ headers: { host: 'localhost:3000' } }), 'test');
        assert.strictEqual(resolveEnvironmentKey({ headers: { host: 'wimpieendedominos.nl' } }), 'production');

        // 2. Test validator rules
        console.log('2. Testing admin-validators for maxTickets and ticket counts...');
        assert.strictEqual(validateShows({ shows: [{ slug: 'a', title: 'T', date: 'D', price: 5, maxTickets: 100 }] }), null);
        assert.ok(validateShows({ shows: [{ slug: 'a', title: 'T', date: 'D', price: 5, maxTickets: -1 }] }));
        assert.strictEqual(validateTicketCountUpdate({ slug: 'show-8-januari', sold: 0 }), null);
        assert.ok(validateTicketCountUpdate({ slug: 'show-8-januari', sold: -2 }));

        // 3. Test Mollie create_payment, canceled webhook, paid webhook, idempotency & Brevo emails
        console.log('3. Testing Mollie payment order: pay first, then count + Brevo emails...');
        process.env.MOLLIE_API_KEY = 'test_mollie_key';
        process.env.BREVO_API_KEY = 'xkeysib_fake_key';

        const mockPayments = new Map();
        const brevoSent = [];
        let paymentSeq = 0;

        global.fetch = async (url, opts = {}) => {
            if (url === 'https://api.mollie.com/v2/payments' && opts.method === 'POST') {
                paymentSeq++;
                const reqBody = JSON.parse(opts.body);
                const id = `tr_mock${paymentSeq}`;
                const payment = {
                    id,
                    status: 'open',
                    amount: reqBody.amount,
                    metadata: reqBody.metadata,
                    _links: { checkout: { href: `https://www.mollie.com/checkout/select-method/${id}` } }
                };
                mockPayments.set(id, payment);
                return { ok: true, status: 201, json: async () => payment };
            }
            if (url.startsWith('https://api.mollie.com/v2/payments/')) {
                const id = url.split('/').pop();
                const p = mockPayments.get(id);
                if (!p) return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) };
                return { ok: true, status: 200, json: async () => p };
            }
            if (url === 'https://api.brevo.com/v3/smtp/email') {
                brevoSent.push(JSON.parse(opts.body));
                return { ok: true, status: 201, json: async () => ({ messageId: `<msg-${brevoSent.length}>` }) };
            }
            return { ok: false, status: 500, json: async () => ({}) };
        };

        let res = await ticketsApi({
            ...LOCAL_EVENT,
            httpMethod: 'POST',
            body: JSON.stringify({
                action: 'create_payment',
                showSlug: 'show-8-januari',
                quantity: 2,
                buyerName: 'Ro Halfhide',
                email: 'ro@example.com',
                phone: '0612345678',
                notes: '1 rolstoel'
            })
        });
        assert.strictEqual(res.statusCode, 200);
        const created = JSON.parse(res.body);
        assert.ok(created.checkoutUrl.includes('mollie.com/checkout/'));
        assert.strictEqual(brevoSent.length, 0, 'Must NOT send emails before payment is paid');

        // Verify counter is still 0 while payment is open
        res = await ticketsApi({ ...LOCAL_EVENT, httpMethod: 'GET' });
        assert.strictEqual(JSON.parse(res.body).shows['show-8-januari'].sold, 0, 'Must NOT increment sold before payment');

        // Canceled payment webhook -> no count, no email
        mockPayments.get(created.paymentId).status = 'canceled';
        res = await mollieWebhook({ ...LOCAL_EVENT, httpMethod: 'POST', body: `id=${created.paymentId}` });
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(brevoSent.length, 0, 'Canceled payment must not send emails');
        res = await ticketsApi({ ...LOCAL_EVENT, httpMethod: 'GET', queryStringParameters: { action: 'status', order: created.refCode } });
        assert.strictEqual(JSON.parse(res.body).paid, false);

        // Paid payment webhook -> count +2, sends buyer + admin email
        mockPayments.get(created.paymentId).status = 'paid';
        res = await mollieWebhook({ ...LOCAL_EVENT, httpMethod: 'POST', body: `id=${created.paymentId}` });
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(brevoSent.length, 2, 'Paid webhook must send buyer + admin email');
        assert.strictEqual(brevoSent[0].to[0].email, 'ro@example.com');
        assert.strictEqual(brevoSent[1].to[0].email, 'wimpieweg@gmail.com');
        assert.ok(!brevoSent[0].htmlContent.includes('—'), 'No em-dashes in buyer email');

        // Second webhook + return status check -> completely idempotent
        await mollieWebhook({ ...LOCAL_EVENT, httpMethod: 'POST', body: `id=${created.paymentId}` });
        res = await ticketsApi({ ...LOCAL_EVENT, httpMethod: 'GET', queryStringParameters: { action: 'status', order: created.refCode } });
        const statusData = JSON.parse(res.body);
        assert.strictEqual(statusData.paid, true);
        assert.strictEqual(statusData.quantity, 2);
        assert.strictEqual(brevoSent.length, 2, 'Idempotent check must not re-send emails');

        res = await ticketsApi({ ...LOCAL_EVENT, httpMethod: 'GET' });
        assert.strictEqual(JSON.parse(res.body).shows['show-8-januari'].sold, 2, 'Sold must be counted once as 2');

        // 4. Test cap enforcement on create_payment (100 cap)
        console.log('4. Testing cap enforcement and lowStock...');
        res = await adminApi({
            ...LOCAL_EVENT,
            httpMethod: 'POST',
            headers: { ...LOCAL_EVENT.headers, 'x-admin-pin': 'test-secret-pin-123' },
            body: JSON.stringify({ action: 'set_ticket_count', slug: 'show-8-januari', sold: 98 })
        });
        assert.strictEqual(res.statusCode, 200);
        res = await ticketsApi({ ...LOCAL_EVENT, httpMethod: 'GET' });
        const avail = JSON.parse(res.body).shows['show-8-januari'];
        assert.strictEqual(avail.remaining, 2);
        assert.strictEqual(avail.lowStock, true);

        res = await ticketsApi({
            ...LOCAL_EVENT,
            httpMethod: 'POST',
            body: JSON.stringify({ action: 'create_payment', showSlug: 'show-8-januari', quantity: 3, buyerName: 'Te Laat', email: 'laat@example.com' })
        });
        assert.strictEqual(res.statusCode, 409, 'Exceeding cap must return 409 before creating Mollie payment');

        // 5. Test email templates & GitHub branch auto-create + 409 retry
        console.log('5. Testing email templates & GitHub 409 SHA retry...');
        const buyerMail = buildBuyerPaidEmail({ show: showJan, refCode: 'WIM-TEST-1', buyerName: 'Ro <Test>', quantity: 1, total: 7.5, notes: '' });
        const adminMail = buildAdminPaidEmail({ show: showJan, refCode: 'WIM-TEST-1', buyerName: 'Ro', email: 'ro@example.com', phone: '', quantity: 1, total: 7.5, notes: '', sold: 5, maxTickets: 100 });
        assert.ok(buyerMail.htmlContent.includes('Ro &lt;Test&gt;') && adminMail.htmlContent.includes('5 / 100'));

        process.env.GITHUB_TOKEN = 'ghp_fake_test_token';
        let putAttempts = 0;
        let branchCreated = false;
        let storedFileContent = null;

        global.fetch = async (url, opts = {}) => {
            if (url === 'https://api.mollie.com/v2/payments' && opts.method === 'POST') {
                return { ok: true, status: 201, json: async () => ({ id: 'tr_gh1', _links: { checkout: { href: 'https://www.mollie.com/checkout/tr_gh1' } } }) };
            }
            if (url.includes(`/git/ref/heads/${STATE_BRANCH}`)) {
                return branchCreated
                    ? { ok: true, status: 200, json: async () => ({ object: { sha: 'base-sha' } }) }
                    : { ok: false, status: 404, text: async () => 'Not Found' };
            }
            if (url.includes('/git/ref/heads/test')) {
                return { ok: true, status: 200, json: async () => ({ object: { sha: 'base-sha-123' } }) };
            }
            if (url.endsWith('/git/refs') && opts.method === 'POST') {
                branchCreated = true;
                return { ok: true, status: 201, json: async () => ({ ref: `refs/heads/${STATE_BRANCH}` }) };
            }
            if (url.includes('/contents/.ticket-state/') && (!opts.method || opts.method === 'GET')) {
                if (!storedFileContent) return { ok: false, status: 404, text: async () => 'Not Found' };
                return { ok: true, status: 200, json: async () => ({ content: storedFileContent, sha: 'sha-1' }) };
            }
            if (url.includes('/contents/.ticket-state/') && opts.method === 'PUT') {
                putAttempts++;
                if (putAttempts === 1) {
                    storedFileContent = Buffer.from(JSON.stringify({ counts: { 'show-8-januari': 5 }, recentRefs: [] })).toString('base64');
                    return { ok: false, status: 409, text: async () => 'Conflict' };
                }
                const sent = JSON.parse(opts.body);
                assert.ok(sent.message.includes('[skip ci]'));
                return { ok: true, status: 200, json: async () => ({ content: { sha: 'sha-2' } }) };
            }
            return { ok: false, status: 500, json: async () => ({}) };
        };

        res = await ticketsApi({
            ...LOCAL_EVENT,
            httpMethod: 'POST',
            body: JSON.stringify({ action: 'create_payment', showSlug: 'show-8-januari', quantity: 2, buyerName: 'GH Test', email: 'gh@example.com' })
        });
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(branchCreated, true);
        assert.strictEqual(putAttempts, 2);

        console.log('--- All Mollie Ticketing & Cap Tests Passed! ---');
    } finally {
        global.fetch = originalFetch;
        cleanLocalStateFiles();
        process.env = originalEnv;
    }
}

runTests().catch(err => {
    console.error('Mollie ticketing test suite failed:', err);
    process.exit(1);
});
