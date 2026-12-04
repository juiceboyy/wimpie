/**
 * tickets-ui.js - UI-helpers voor voorraadweergave en Mollie orderbevestiging
 */

const LOW_STOCK_THRESHOLD = 15;

function formatEuroClient(amount) {
    return '€ ' + Number(amount || 0).toFixed(2).replace('.', ',');
}

function getStockLabel(info) {
    if (!info || !info.lowStock || !info.remaining || info.remaining >= LOW_STOCK_THRESHOLD) {
        return '';
    }
    return info.remaining === 1 ? 'Nog 1 kaart beschikbaar' : `Nog ${info.remaining} kaarten beschikbaar`;
}

function applyCardAvailability(slug, info) {
    if (typeof document === 'undefined' || !info) return;
    const badge = document.querySelector(`[data-show-status-badge="${slug}"]`);
    const btn = document.querySelector(`[data-select-show="${slug}"]`);
    const note = document.querySelector(`[data-show-stock-note="${slug}"]`);

    if (badge) {
        if (info.soldOut) {
            badge.textContent = 'Uitverkocht';
            badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider text-red-400 bg-red-500/10';
        } else if (info.lowStock) {
            badge.textContent = getStockLabel(info);
            badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider text-amber-300 bg-amber-500/15';
        }
    }

    if (btn) {
        btn.disabled = Boolean(info.soldOut);
        btn.textContent = info.soldOut ? 'Uitverkocht' : 'Kies deze show';
        btn.className = info.soldOut
            ? 'h-10 px-5 rounded-full bg-white/5 text-neutral-500 cursor-not-allowed text-xs font-mono uppercase tracking-wider transition'
            : 'h-10 px-5 rounded-full bg-[#C85A32] hover:bg-[#B34E2A] text-white shadow-[0_0_0_1px_rgba(200,90,50,0.5)] text-xs font-mono uppercase tracking-wider transition';
    }

    if (note && info.soldOut) {
        note.textContent = 'Geen kaarten meer beschikbaar';
    }
}

function renderOrderStatus(mode, data = {}) {
    if (typeof document === 'undefined') return;
    const stepForm = document.getElementById('ticket-step-form');
    const panel = document.getElementById('ticket-order-status');
    const loadingEl = document.getElementById('order-status-loading');
    const paidEl = document.getElementById('order-status-paid');
    const failedEl = document.getElementById('order-status-failed');
    if (!panel || !stepForm) return;

    stepForm.classList.add('hidden');
    panel.classList.remove('hidden');
    loadingEl?.classList.toggle('hidden', mode !== 'loading');
    paidEl?.classList.toggle('hidden', mode !== 'paid');
    failedEl?.classList.toggle('hidden', mode !== 'failed');

    if (mode === 'paid') {
        const qty = Number(data.quantity || 1);
        document.getElementById('order-ref-code').textContent = data.refCode || '';
        document.getElementById('order-guest-name').textContent = data.buyerName || '';
        document.getElementById('order-show-label').textContent = [data.showTitle, data.showDate].filter(Boolean).join(' - ');
        document.getElementById('order-location-label').textContent = data.showLocation || 'Amsterdam';
        document.getElementById('order-qty-label').textContent = `${qty} ${qty === 1 ? 'kaart' : 'kaarten'}`;
        document.getElementById('order-total-display').textContent = formatEuroClient(data.total || 0);

        const mailEl = document.getElementById('order-email-status');
        if (mailEl) {
            mailEl.textContent = data.emailSent && data.email
                ? `Bevestigingsmail is verstuurd naar ${data.email}.`
                : 'Bewaar je referentiecode hieronder als betalingsbewijs.';
        }
    } else if (mode === 'failed') {
        const failText = document.getElementById('order-failed-text');
        if (failText && data.message) {
            failText.textContent = data.message;
        }
    }

    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

const uiExports = {
    LOW_STOCK_THRESHOLD,
    formatEuroClient,
    getStockLabel,
    applyCardAvailability,
    renderOrderStatus
};

if (typeof window !== 'undefined') {
    window.ticketsUi = uiExports;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = uiExports;
}
