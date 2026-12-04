/**
 * mollie-webhook.js - Ontvangt betaalstatus-updates van Mollie (server-to-server)
 */

const { finalizePaidPayment } = require('./mollie');

function extractPaymentId(event) {
    const rawBody = event && event.body ? String(event.body) : '';
    if (!rawBody) return '';
    try {
        const parsed = JSON.parse(rawBody);
        if (parsed && typeof parsed.id === 'string') return parsed.id.trim();
    } catch (_) {
        const params = new URLSearchParams(rawBody);
        const id = params.get('id');
        if (id) return id.trim();
    }
    return '';
}

exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, body: 'Method Not Allowed' };
    }

    const paymentId = extractPaymentId(event);
    if (!paymentId || !/^tr_[a-zA-Z0-9]+$/.test(paymentId)) {
        return { statusCode: 400, body: 'Missing or invalid payment id' };
    }

    try {
        await finalizePaidPayment(event, paymentId);
        return { statusCode: 200, body: 'OK' };
    } catch (err) {
        console.error('Mollie webhook fout:', err.message);
        return { statusCode: 500, body: err.message || 'Webhook error' };
    }
};
