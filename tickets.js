/**
 * tickets.js - Interactieve ticketmodule met cap-controle en Mollie iDEAL checkout
 */

const ui = typeof window !== 'undefined' && window.ticketsUi
    ? window.ticketsUi
    : (typeof require === 'function' ? require('./tickets-ui') : {});

function initTicketsModule() {
    const dataEl = document.getElementById('shows-data');
    const form = document.getElementById('ticket-reservation-form');
    if (!dataEl || !form) return;

    let shows = [];
    try {
        const parsed = JSON.parse(dataEl.textContent || '{}');
        shows = Array.isArray(parsed.shows) ? parsed.shows : [];
    } catch (e) {
        console.error('Kon shows-data niet parsen:', e);
        return;
    }

    const showMap = new Map(shows.map(s => [s.slug, s]));
    const availabilityMap = new Map();
    const showSelect = document.getElementById('ticket-show-select');
    const qtyInput = document.getElementById('ticket-qty');
    const qtyMinus = document.getElementById('ticket-qty-minus');
    const qtyPlus = document.getElementById('ticket-qty-plus');
    const summaryEl = document.getElementById('ticket-price-summary');
    const submitBtn = document.getElementById('ticket-submit-btn');
    const errorEl = document.getElementById('ticket-form-error');
    const stepForm = document.getElementById('ticket-step-form');
    const statusPanel = document.getElementById('ticket-order-status');

    function getSelectedShow() {
        return showMap.get(showSelect?.value) || shows[0] || null;
    }

    function getMaxAllowedQty(show) {
        const info = show ? availabilityMap.get(show.slug) : null;
        if (!info || info.remaining === null || info.remaining === undefined) return 10;
        return Math.max(1, Math.min(10, info.remaining));
    }

    function showError(msg) {
        if (!errorEl) return;
        errorEl.textContent = msg;
        errorEl.classList.toggle('hidden', !msg);
    }

    function setAvailability(slug, info) {
        if (!info) return;
        availabilityMap.set(slug, info);
        ui.applyCardAvailability(slug, info);
    }

    function updateSummary() {
        const show = getSelectedShow();
        const maxQty = getMaxAllowedQty(show);
        const qty = Math.max(1, Math.min(maxQty, parseInt(qtyInput?.value || '1', 10) || 1));
        if (qtyInput) {
            qtyInput.max = String(maxQty);
            qtyInput.value = String(qty);
        }
        if (!show || !summaryEl) return;

        const info = availabilityMap.get(show.slug);
        const isSoldOut = show.status === 'sold_out' || Boolean(info && info.soldOut);
        const total = (Number(show.price) || 0) * qty;
        const stockText = info && !isSoldOut ? ui.getStockLabel(info) : '';

        if (isSoldOut) {
            summaryEl.innerHTML = '<span class="text-red-400">Deze show is helaas uitverkocht.</span>';
        } else {
            const stockLine = stockText ? `<span class="block text-amber-300 text-[11px] mt-1">${stockText}</span>` : '';
            summaryEl.innerHTML = `<span>${qty} ${qty === 1 ? 'kaart' : 'kaarten'} x ${ui.formatEuroClient(show.price)}${stockLine}</span><span class="text-white font-semibold text-base">${ui.formatEuroClient(total)}</span>`;
        }

        if (submitBtn) {
            submitBtn.disabled = isSoldOut;
            submitBtn.classList.toggle('opacity-50', isSoldOut);
            submitBtn.classList.toggle('cursor-not-allowed', isSoldOut);
            submitBtn.textContent = isSoldOut ? 'Uitverkocht' : `Betaal ${ui.formatEuroClient(total)} via iDEAL`;
        }
    }

    function selectShow(slug) {
        if (!showSelect || !showMap.has(slug)) return;
        showSelect.value = slug;
        updateSummary();
        document.querySelectorAll('[data-show-card]').forEach(card => {
            const active = card.getAttribute('data-show-card') === slug;
            card.classList.toggle('ring-2', active);
            card.classList.toggle('ring-[#C85A32]', active);
        });
    }

    async function loadLiveAvailability() {
        if (window.location.protocol === 'file:') return;
        try {
            const res = await fetch('/api/tickets-api', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            if (!data || !data.shows) return;
            Object.entries(data.shows).forEach(([slug, info]) => setAvailability(slug, info));
            updateSummary();
        } catch (err) {
            console.warn('Live beschikbaarheid ophalen overgeslagen:', err.message);
        }
    }

    async function checkReturnedOrder(orderRef) {
        ui.renderOrderStatus('loading');
        for (let attempt = 0; attempt < 5; attempt++) {
            try {
                const res = await fetch(`/api/tickets-api?action=status&order=${encodeURIComponent(orderRef)}`, { cache: 'no-store' });
                if (res.status === 404) {
                    ui.renderOrderStatus('failed', { message: 'Deze bestelling is niet gevonden. Controleer of je betaling is gelukt of mail naar wimpieweg@gmail.com.' });
                    return;
                }
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.paid) {
                    ui.renderOrderStatus('paid', data);
                    loadLiveAvailability();
                    return;
                }
                if (res.ok && (data.status === 'open' || data.status === 'pending')) {
                    await new Promise(r => setTimeout(r, 2000));
                    continue;
                }
                ui.renderOrderStatus('failed', { message: 'De betaling is geannuleerd of niet afgerond. Er is niets gereserveerd en niets afgeschreven.' });
                return;
            } catch (_) {
                await new Promise(r => setTimeout(r, 1500));
            }
        }
        ui.renderOrderStatus('failed', { message: 'De betaling kon nog niet worden bevestigd. Heb je wel betaald? Mail even naar wimpieweg@gmail.com met je naam.' });
    }

    const searchParams = new URLSearchParams(window.location.search);
    const paramShow = searchParams.get('show');
    const paramOrder = searchParams.get('order');

    if (paramShow && showMap.has(paramShow)) selectShow(paramShow);
    else if (shows[0]) selectShow(shows[0].slug);

    loadLiveAvailability();
    if (paramOrder) {
        checkReturnedOrder(paramOrder);
    }

    function returnToForm() {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('order');
        window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
        statusPanel?.classList.add('hidden');
        stepForm?.classList.remove('hidden');
        loadLiveAvailability();
    }

    document.getElementById('order-back-btn')?.addEventListener('click', () => {
        form.reset();
        selectShow(shows[0]?.slug || '');
        returnToForm();
    });
    document.getElementById('order-retry-btn')?.addEventListener('click', returnToForm);

    document.querySelectorAll('[data-select-show]').forEach(btn => {
        btn.addEventListener('click', () => {
            selectShow(btn.getAttribute('data-select-show'));
            if (statusPanel && !statusPanel.classList.contains('hidden')) returnToForm();
            form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
    });

    if (showSelect) showSelect.addEventListener('change', () => selectShow(showSelect.value));
    if (qtyInput) qtyInput.addEventListener('input', updateSummary);
    if (qtyMinus) qtyMinus.addEventListener('click', () => {
        qtyInput.value = String(Math.max(1, (parseInt(qtyInput.value, 10) || 1) - 1));
        updateSummary();
    });
    if (qtyPlus) qtyPlus.addEventListener('click', () => {
        qtyInput.value = String(Math.min(getMaxAllowedQty(getSelectedShow()), (parseInt(qtyInput.value, 10) || 1) + 1));
        updateSummary();
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        showError('');

        const show = getSelectedShow();
        const existingInfo = show ? availabilityMap.get(show.slug) : null;
        if (!show || show.status === 'sold_out' || (existingInfo && existingInfo.soldOut)) return;

        const qty = Math.max(1, Math.min(getMaxAllowedQty(show), parseInt(qtyInput?.value || '1', 10) || 1));
        const buyerName = (document.getElementById('ticket-name')?.value || '').trim();
        const email = (document.getElementById('ticket-email')?.value || '').trim();
        const phone = (document.getElementById('ticket-phone')?.value || '').trim();
        const notes = (document.getElementById('ticket-notes')?.value || '').trim();

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Doorsturen naar iDEAL...';
        }

        try {
            const res = await fetch('/api/tickets-api', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'create_payment', showSlug: show.slug, quantity: qty, buyerName, email, phone, notes })
            });
            const data = await res.json().catch(() => ({}));
            if (res.status === 409) {
                setAvailability(show.slug, {
                    ...(existingInfo || { slug: show.slug, maxTickets: data.maxTickets || 0 }),
                    sold: data.sold ?? (existingInfo ? existingInfo.sold : 0),
                    remaining: data.remaining ?? 0,
                    soldOut: Boolean(data.soldOut),
                    lowStock: !data.soldOut && Number(data.remaining) > 0 && Number(data.remaining) < ui.LOW_STOCK_THRESHOLD
                });
                updateSummary();
                showError(data.error || 'Niet genoeg kaarten meer beschikbaar.');
                return;
            }
            if (!res.ok || !data.checkoutUrl) {
                throw new Error(data.error || 'Kon iDEAL-betaling niet starten.');
            }
            window.location.href = data.checkoutUrl;
        } catch (err) {
            showError(err.message || 'Kon iDEAL-betaling niet starten. Bel 06-28143815 of mail wimpieweg@gmail.com.');
            updateSummary();
        }
    });
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initTicketsModule);
    else initTicketsModule();
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        formatEuroClient: ui.formatEuroClient,
        getStockLabel: ui.getStockLabel,
        initTicketsModule
    };
}
