/**
 * mollie.js - Mollie Payments API v2 integratie voor iDEAL ticketverkoop
 */

const fs = require('fs');
const path = require('path');
const { readTicketState, mutateTicketState } = require('./ticket-store');
const { sendPaidOrderEmails } = require('./ticket-email');

function loadShowsConfig() {
    const candidates = [
        path.join(process.cwd(), 'data', 'shows.json'),
        path.join(__dirname, '..', '..', 'data', 'shows.json'),
        path.join(__dirname, 'data', 'shows.json')
    ];
    for (const p of candidates) {
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
    }
    return { shows: [] };
}

function getVisibleShowsMap() {
    const list = Array.isArray(loadShowsConfig().shows) ? loadShowsConfig().shows : [];
    const map = new Map();
    for (const show of list) {
        if (show && show.slug && show.status !== 'hidden' && !show.hidden) {
            map.set(show.slug, show);
        }
    }
    return map;
}

function generateServerRefCode(showSlug) {
    const slugUpper = String(showSlug || 'SHOW')
        .replace(/^show-?/i, '')
        .replace(/[^a-z0-9]/gi, '')
        .toUpperCase()
        .slice(0, 6) || 'SHOW';
    const rand = Math.floor(100 + Math.random() * 900);
    return `WIM-${slugUpper}-${rand}`;
}

function resolveBaseUrl(event) {
    const h = (event && event.headers) || {};
    const host = String(h['x-forwarded-host'] || h.host || h.Host || 'wimpieendedominos.nl').trim();
    const protoHeader = String(h['x-forwarded-proto'] || '').toLowerCase();
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto = protoHeader || (isLocal ? 'http' : 'https');
    return `${proto}://${host}`;
}

async function createMolliePayment({ event, show, quantity, buyerName, email, phone, notes }) {
    const apiKey = (process.env.MOLLIE_API_KEY || '').trim();
    if (!apiKey) {
        const err = new Error('Online betalen via Mollie is nog niet geconfigureerd (MOLLIE_API_KEY ontbreekt).');
        err.status = 503;
        throw err;
    }

    const state = await readTicketState(event);
    const cap = Number(show.maxTickets) > 0 ? Math.floor(Number(show.maxTickets)) : 0;
    const sold = Math.max(0, Number((state.counts || {})[show.slug]) || 0);
    if (cap > 0 && sold + quantity > cap) {
        const remaining = Math.max(0, cap - sold);
        const msg = remaining === 0
            ? 'Deze show is helaas uitverkocht.'
            : `Er ${remaining === 1 ? 'is' : 'zijn'} nog maar ${remaining} ${remaining === 1 ? 'kaart' : 'kaarten'} beschikbaar voor deze show.`;
        return { conflict: true, remaining, sold, maxTickets: cap, soldOut: remaining === 0, error: msg };
    }

    const refCode = generateServerRefCode(show.slug);
    const total = Math.round((Number(show.price) || 0) * quantity * 100) / 100;
    const baseUrl = resolveBaseUrl(event);

    const payload = {
        amount: { currency: 'EUR', value: total.toFixed(2) },
        description: `${refCode} ${quantity}x ${show.title} (${show.date})`.slice(0, 255),
        redirectUrl: `${baseUrl}/tickets?order=${encodeURIComponent(refCode)}`,
        metadata: { refCode, showSlug: show.slug, quantity, buyerName, email, phone, notes }
    };
    if (baseUrl.startsWith('https://')) {
        payload.webhookUrl = `${baseUrl}/api/mollie-webhook`;
    }

    const res = await fetch('https://api.mollie.com/v2/payments', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
    const payment = await res.json().catch(() => ({}));
    if (!res.ok || !payment.id || !payment._links?.checkout?.href) {
        throw new Error(payment.detail || `Mollie betaling aanmaken mislukt (${res.status}).`);
    }

    // Sla uitsluitend anonieme order-koppeling op (geen PII op GitHub; teller nog niet ophogen)
    await mutateTicketState(event, (draft) => {
        draft.recentRefs.push({
            refCode,
            paymentId: payment.id,
            slug: show.slug,
            qty: quantity,
            paid: false,
            emailed: false,
            at: new Date().toISOString()
        });
        draft.updatedAt = new Date().toISOString();
    }, `Nieuwe betaalsessie ${refCode} [skip ci]`);

    return { conflict: false, refCode, paymentId: payment.id, checkoutUrl: payment._links.checkout.href };
}

async function fetchMolliePayment(paymentId) {
    const apiKey = (process.env.MOLLIE_API_KEY || '').trim();
    if (!apiKey) {
        const err = new Error('MOLLIE_API_KEY ontbreekt.');
        err.status = 503;
        throw err;
    }
    const res = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(paymentId)}`, {
        headers: { 'Authorization': `Bearer ${apiKey}` }
    });
    const payment = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(payment.detail || `Mollie status ophalen mislukt (${res.status}).`);
    }
    return payment;
}

async function finalizePaidPayment(event, paymentId) {
    const payment = await fetchMolliePayment(paymentId);
    const meta = payment.metadata || {};
    const refCode = String(meta.refCode || '').trim();
    const showSlug = String(meta.showSlug || '').trim();
    const qty = Math.max(1, Number(meta.quantity) || 1);
    const showsMap = getVisibleShowsMap();
    const show = showsMap.get(showSlug) || loadShowsConfig().shows.find(s => s.slug === showSlug) || null;
    const total = Number(payment.amount?.value) || (show ? (Number(show.price) || 0) * qty : 0);

    if (payment.status !== 'paid') {
        return {
            ok: true,
            status: payment.status,
            paid: false,
            refCode,
            showSlug,
            showTitle: show ? show.title : '',
            showDate: show ? show.date : ''
        };
    }

    const mutation = await mutateTicketState(event, (draft) => {
        const existing = draft.recentRefs.find(r => (refCode && r.refCode === refCode) || r.paymentId === payment.id);
        if (existing && existing.paid === true) {
            return {
                abort: true,
                alreadyProcessed: true,
                sold: Math.max(0, Number(draft.counts[showSlug]) || 0),
                emailed: Boolean(existing.emailed)
            };
        }
        const prevSold = Math.max(0, Number(draft.counts[showSlug]) || 0);
        const nextSold = prevSold + qty;
        draft.counts[showSlug] = nextSold;
        if (existing) {
            existing.paid = true;
            existing.qty = qty;
        } else {
            draft.recentRefs.push({
                refCode: refCode || payment.id,
                paymentId: payment.id,
                slug: showSlug,
                qty,
                paid: true,
                emailed: false,
                at: new Date().toISOString()
            });
        }
        draft.updatedAt = new Date().toISOString();
        return { sold: nextSold };
    }, `Betaald ${qty}x ${showSlug} (${refCode || payment.id}) [skip ci]`);

    let emailSent = Boolean(mutation.emailed);
    if (!mutation.aborted && show) {
        const soldNow = mutation.outcome ? mutation.outcome.sold : 0;
        const mailRes = await sendPaidOrderEmails({
            show,
            refCode: refCode || payment.id,
            buyerName: String(meta.buyerName || 'Gast').trim(),
            email: String(meta.email || '').trim(),
            phone: String(meta.phone || '').trim(),
            quantity: qty,
            total,
            notes: String(meta.notes || '').trim(),
            sold: soldNow,
            maxTickets: show.maxTickets || 0
        });
        emailSent = Boolean(mailRes.buyerSent);
        if (emailSent) {
            await mutateTicketState(event, (draft) => {
                const target = draft.recentRefs.find(r => (refCode && r.refCode === refCode) || r.paymentId === payment.id);
                if (target) target.emailed = true;
            }, `Bevestigingsmail verstuurd ${refCode || payment.id} [skip ci]`);
        }
    }

    return {
        ok: true,
        status: 'paid',
        paid: true,
        refCode,
        showSlug,
        showTitle: show ? show.title : '',
        showDate: show ? show.date : '',
        showTime: show ? show.time : '',
        showLocation: show ? [show.location, show.address].filter(Boolean).join(' - ') : '',
        quantity: qty,
        total,
        buyerName: String(meta.buyerName || '').trim(),
        email: String(meta.email || '').trim(),
        emailSent
    };
}

async function getOrderStatusByRef(event, refCode) {
    const cleanRef = String(refCode || '').trim();
    if (!cleanRef) return { notFound: true };
    const state = await readTicketState(event);
    const entry = (state.recentRefs || []).find(r => r.refCode === cleanRef);
    if (!entry || !entry.paymentId) return { notFound: true };
    return finalizePaidPayment(event, entry.paymentId);
}

module.exports = {
    getVisibleShowsMap,
    generateServerRefCode,
    createMolliePayment,
    fetchMolliePayment,
    finalizePaidPayment,
    getOrderStatusByRef
};
