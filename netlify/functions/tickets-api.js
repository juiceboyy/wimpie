/**
 * tickets-api.js - Publieke API voor ticketbeschikbaarheid, Mollie checkout en orderstatus
 */

const { readTicketState, computeShowAvailability } = require('./ticket-store');
const { getVisibleShowsMap, createMolliePayment, getOrderStatusByRef } = require('./mollie');

const HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
};

function jsonResponse(statusCode, body) {
    return { statusCode, headers: HEADERS, body: JSON.stringify(body) };
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers: HEADERS, body: '' };
    }

    const query = event.queryStringParameters || {};

    if (event.httpMethod === 'GET') {
        if (String(query.action || '').toLowerCase() === 'status' && query.order) {
            try {
                const statusRes = await getOrderStatusByRef(event, query.order);
                if (statusRes.notFound) {
                    return jsonResponse(404, { error: 'Bestelling niet gevonden.' });
                }
                return jsonResponse(200, statusRes);
            } catch (err) {
                return jsonResponse(err.status || 500, { error: err.message || 'Kon betaalstatus niet controleren.' });
            }
        }

        try {
            const showsMap = getVisibleShowsMap();
            const state = await readTicketState(event);
            const counts = state.counts || {};
            const availability = {};
            for (const [slug, show] of showsMap.entries()) {
                availability[slug] = computeShowAvailability(show, counts[slug]);
            }
            return jsonResponse(200, { ok: true, shows: availability });
        } catch (err) {
            return jsonResponse(500, { error: err.message || 'Kon beschikbaarheid niet ophalen.' });
        }
    }

    if (event.httpMethod !== 'POST') {
        return jsonResponse(405, { error: 'Methode niet toegestaan.' });
    }

    let body = {};
    try {
        body = event.body ? JSON.parse(event.body) : {};
    } catch (_) {
        return jsonResponse(400, { error: 'Ongeldige JSON in verzoek.' });
    }

    const action = String(body.action || '').toLowerCase();
    if (action !== 'create_payment') {
        return jsonResponse(400, { error: `Onbekende actie: ${action}` });
    }

    const showSlug = typeof body.showSlug === 'string' ? body.showSlug.trim() : '';
    const quantity = Number(body.quantity);
    const buyerName = typeof body.buyerName === 'string' ? body.buyerName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 200) : '';

    const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    const hasUrlInName = /https?:\/\//i.test(buyerName);

    if (!showSlug || !Number.isInteger(quantity) || quantity < 1 || quantity > 10 || !buyerName || buyerName.length > 120 || hasUrlInName || !isEmailValid) {
        return jsonResponse(400, { error: 'Vul een geldige show, aantal (1-10), naam en e-mailadres in.' });
    }

    const show = getVisibleShowsMap().get(showSlug);
    if (!show) {
        return jsonResponse(404, { error: 'Show niet gevonden of niet beschikbaar.' });
    }
    if (show.status === 'sold_out') {
        return jsonResponse(409, { error: 'Deze show is helaas uitverkocht.', soldOut: true, remaining: 0 });
    }

    try {
        const result = await createMolliePayment({ event, show, quantity, buyerName, email, phone, notes });
        if (result.conflict) {
            return jsonResponse(409, {
                error: result.error,
                remaining: result.remaining,
                sold: result.sold,
                maxTickets: result.maxTickets,
                soldOut: result.soldOut
            });
        }
        return jsonResponse(200, {
            ok: true,
            refCode: result.refCode,
            paymentId: result.paymentId,
            checkoutUrl: result.checkoutUrl
        });
    } catch (err) {
        return jsonResponse(err.status || 500, { error: err.message || 'Kon betaling niet starten.' });
    }
};
