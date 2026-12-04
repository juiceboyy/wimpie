/**
 * ticket-email.js - Bevestigingsmails voor ticketreserveringen via Brevo API v3
 */

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeDescPart(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[/?#&]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function formatEuroServer(amount) {
    return '€ ' + Number(amount || 0).toFixed(2).replace('.', ',');
}

function buildServerBunqUrl({ amount, refCode, quantity, showDate, buyerName }) {
    const formattedAmount = Number(amount || 0).toFixed(2);
    const prefix = `https://bunq.me/Wimpie/${formattedAmount}/`;
    const shortDate = sanitizeDescPart(showDate).replace(/\b20\d{2}\b/g, '').trim();
    const rawDesc = [
        sanitizeDescPart(refCode),
        `${Number(quantity || 1)}x`,
        shortDate,
        sanitizeDescPart(buyerName)
    ].filter(Boolean).join(' ');

    let desc = rawDesc.slice(0, 56).trim();
    while (desc.length > 8 && (prefix + encodeURIComponent(desc)).length > 98) {
        desc = desc.slice(0, -1).trim();
    }
    return prefix + encodeURIComponent(desc || 'Tickets');
}

function buildConfirmationEmail({ show, refCode, buyerName, quantity, total, notes, paymentUrl }) {
    const qtyLabel = `${quantity} ${quantity === 1 ? 'kaart' : 'kaarten'}`;
    const totalLabel = formatEuroServer(total);
    const locationLine = [show.location, show.address].filter(Boolean).join(' - ');
    const safeNotes = notes ? String(notes).trim() : '';

    const subject = `Reserveringsbevestiging: ${show.title} (${show.date}) - ${refCode}`;

    const textLines = [
        `Hallo ${buyerName},`,
        '',
        'Bedankt voor je reservering! Je staat op de gastenlijst voor Wimpie & de Domino\'s.',
        '',
        `Referentiecode: ${refCode}`,
        `Show: ${show.title}`,
        `Datum: ${show.date}`,
        `Tijd: ${show.time || 'Tijden volgen'}`,
        `Locatie: ${locationLine || 'Amsterdam'}`,
        `Aantal: ${qtyLabel}`,
        `Totaalbedrag: ${totalLabel}`,
        safeNotes ? `Bijzonderheden: ${safeNotes}` : null,
        '',
        `Nog niet betaald via iDEAL (bunq.me)? Gebruik deze directe betaallink (${totalLabel}):`,
        paymentUrl,
        '',
        'Heb je al betaald via de website? Dan hoef je niets meer te doen. Aan de deur kom je binnen op jouw naam en referentiecode.',
        '',
        'Tot ziens bij de show!',
        "Wimpie & de Domino's | wimpieweg@gmail.com | 06-28143815"
    ].filter(line => line !== null);

    const htmlContent = `<!DOCTYPE html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#0C0C0C;color:#FDFBF7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#141414;border:1px solid #2A2A2A;border-radius:16px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#C85A32;font-family:monospace;">Wimpie &amp; de Domino's</p>
    <h1 style="margin:0 0 16px;font-size:24px;color:#FFFFFF;">Je staat op de gastenlijst!</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#D4D4D4;">Hallo ${escapeHtml(buyerName)}, bedankt voor je reservering. Hieronder vind je al je gegevens voor aan de deur.</p>
    <table style="width:100%;border-collapse:collapse;background:#0C0C0C;border-radius:12px;overflow:hidden;margin:0 0 20px;font-size:14px;">
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Referentiecode</td><td style="padding:10px 14px;color:#C85A32;font-weight:bold;text-align:right;font-family:monospace;">${escapeHtml(refCode)}</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Show</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(show.title)}</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Datum &amp; tijd</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(show.date)} (${escapeHtml(show.time || 'Tijden volgen')})</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Locatie</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(locationLine || 'Amsterdam')}</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Aantal</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(qtyLabel)}</td></tr>
      ${safeNotes ? `<tr><td style="padding:10px 14px;color:#A3A3A3;">Bijzonderheden</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(safeNotes)}</td></tr>` : ''}
      <tr><td style="padding:12px 14px;border-top:1px solid #262626;color:#FFFFFF;font-weight:bold;">Totaalbedrag</td><td style="padding:12px 14px;border-top:1px solid #262626;color:#FFFFFF;font-weight:bold;text-align:right;">${escapeHtml(totalLabel)}</td></tr>
    </table>
    <div style="text-align:center;margin:24px 0;">
      <a href="${escapeHtml(paymentUrl)}" style="display:inline-block;padding:13px 26px;background:#C85A32;color:#FFFFFF;text-decoration:none;border-radius:999px;font-size:13px;font-family:monospace;text-transform:uppercase;letter-spacing:1px;font-weight:bold;">Betaal ${escapeHtml(totalLabel)} via iDEAL (bunq.me)</a>
    </div>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#A3A3A3;">Heb je al betaald via de website? Dan hoef je niets meer te doen. Aan de deur kom je binnen op jouw naam en referentiecode.</p>
    <p style="margin:0;font-size:12px;color:#737373;">Vragen? Mail naar wimpieweg@gmail.com of bel 06-28143815.</p>
  </div>
</body>
</html>`;

    return {
        subject,
        htmlContent,
        textContent: textLines.join('\n')
    };
}

async function sendTicketConfirmationEmail({ show, refCode, buyerName, email, quantity, notes }) {
    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    if (!apiKey) {
        return { sent: false, reason: 'not_configured' };
    }

    const senderEmail = (process.env.BREVO_SENDER_EMAIL || 'wimpieweg@gmail.com').trim();
    const total = (Number(show.price) || 0) * Number(quantity || 1);
    const paymentUrl = buildServerBunqUrl({
        amount: total,
        refCode,
        quantity,
        showDate: show.date,
        buyerName
    });

    const mail = buildConfirmationEmail({
        show,
        refCode,
        buyerName,
        quantity,
        total,
        notes,
        paymentUrl
    });

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'accept': 'application/json',
            'content-type': 'application/json',
            'api-key': apiKey
        },
        body: JSON.stringify({
            sender: { name: "Wimpie & de Domino's", email: senderEmail },
            replyTo: { name: "Wimpie & de Domino's", email: senderEmail },
            to: [{ email: String(email).trim(), name: String(buyerName).trim() }],
            subject: mail.subject,
            htmlContent: mail.htmlContent,
            textContent: mail.textContent
        })
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { sent: false, reason: 'api_error', status: res.status, error: errText };
    }
    const data = await res.json().catch(() => ({}));
    return { sent: true, messageId: data.messageId || null };
}

module.exports = {
    buildServerBunqUrl,
    buildConfirmationEmail,
    sendTicketConfirmationEmail
};
