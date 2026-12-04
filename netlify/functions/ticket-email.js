/**
 * ticket-email.js - Bevestigingsmails voor betaalde ticketbestellingen via Brevo API v3
 */

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatEuroServer(amount) {
    return '€ ' + Number(amount || 0).toFixed(2).replace('.', ',');
}

function buildBuyerPaidEmail({ show, refCode, buyerName, quantity, total, notes }) {
    const qtyLabel = `${quantity} ${quantity === 1 ? 'kaart' : 'kaarten'}`;
    const totalLabel = formatEuroServer(total);
    const locationLine = [show.location, show.address].filter(Boolean).join(' - ') || 'Amsterdam';
    const safeNotes = notes ? String(notes).trim() : '';
    const subject = `Ticketbevestiging: ${show.title} (${show.date}) - ${refCode}`;

    const textLines = [
        `Hallo ${buyerName},`,
        '',
        'Bedankt voor je betaling! Je staat definitief op de gastenlijst voor Wimpie & de Domino\'s.',
        '',
        `Referentiecode: ${refCode}`,
        `Show: ${show.title}`,
        `Datum: ${show.date}`,
        `Tijd: ${show.time || 'Tijden volgen'}`,
        `Locatie: ${locationLine}`,
        `Aantal: ${qtyLabel}`,
        `Betaald via iDEAL: ${totalLabel}`,
        safeNotes ? `Bijzonderheden: ${safeNotes}` : null,
        '',
        'Aan de deur kom je binnen op jouw naam en referentiecode.',
        '',
        'Tot ziens bij de show!',
        "Wimpie & de Domino's | wimpieweg@gmail.com | 06-28143815"
    ].filter(line => line !== null);

    const htmlContent = `<!DOCTYPE html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#0C0C0C;color:#FDFBF7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#141414;border:1px solid #2A2A2A;border-radius:16px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#C85A32;font-family:monospace;">Wimpie &amp; de Domino's</p>
    <h1 style="margin:0 0 12px;font-size:24px;color:#FFFFFF;">Betaling ontvangen! Je staat op de gastenlijst.</h1>
    <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#D4D4D4;">Hallo ${escapeHtml(buyerName)}, bedankt voor je bestelling. Hieronder vind je je toegangsbewijs voor aan de deur.</p>
    <table style="width:100%;border-collapse:collapse;background:#0C0C0C;border-radius:12px;overflow:hidden;margin:0 0 20px;font-size:14px;">
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Referentiecode</td><td style="padding:10px 14px;color:#C85A32;font-weight:bold;text-align:right;font-family:monospace;">${escapeHtml(refCode)}</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Show</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(show.title)}</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Datum &amp; tijd</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(show.date)} (${escapeHtml(show.time || 'Tijden volgen')})</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Locatie</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(locationLine)}</td></tr>
      <tr><td style="padding:10px 14px;color:#A3A3A3;">Aantal</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(qtyLabel)}</td></tr>
      ${safeNotes ? `<tr><td style="padding:10px 14px;color:#A3A3A3;">Bijzonderheden</td><td style="padding:10px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(safeNotes)}</td></tr>` : ''}
      <tr><td style="padding:12px 14px;border-top:1px solid #262626;color:#34D399;font-weight:bold;">Betaald (iDEAL)</td><td style="padding:12px 14px;border-top:1px solid #262626;color:#FFFFFF;font-weight:bold;text-align:right;">${escapeHtml(totalLabel)}</td></tr>
    </table>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#D4D4D4;">Aan de deur kom je binnen op jouw naam en referentiecode.</p>
    <p style="margin:0;font-size:12px;color:#737373;">Vragen? Mail naar wimpieweg@gmail.com of bel 06-28143815.</p>
  </div>
</body>
</html>`;

    return { subject, htmlContent, textContent: textLines.join('\n') };
}

function buildAdminPaidEmail({ show, refCode, buyerName, email, phone, quantity, total, notes, sold, maxTickets }) {
    const qtyLabel = `${quantity} ${quantity === 1 ? 'kaart' : 'kaarten'}`;
    const totalLabel = formatEuroServer(total);
    const capLabel = Number(maxTickets) > 0 ? `${sold} / ${maxTickets}` : `${sold} (onbeperkt)`;
    const subject = `Betaalde ticketbestelling (${qtyLabel}): ${buyerName} - ${show.date} (${refCode})`;

    const textLines = [
        'Nieuwe betaalde ticketbestelling (Mollie iDEAL):',
        '',
        `Referentiecode: ${refCode}`,
        `Show: ${show.title} (${show.date})`,
        `Naam (gastenlijst): ${buyerName}`,
        `E-mail: ${email}`,
        `Telefoon: ${phone || '-'}`,
        `Aantal: ${qtyLabel}`,
        `Betaald: ${totalLabel}`,
        `Bijzonderheden: ${notes || '-'}`,
        `Nieuwe stand verkocht: ${capLabel}`
    ];

    const htmlContent = `<!DOCTYPE html>
<html lang="nl">
<body style="margin:0;padding:24px;background:#0C0C0C;color:#FDFBF7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#141414;border:1px solid #2A2A2A;border-radius:16px;padding:24px;">
    <p style="margin:0 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#34D399;font-family:monospace;">Betaald via iDEAL</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#FFFFFF;">Nieuwe gastenlijst-aanmelding: ${escapeHtml(buyerName)}</h1>
    <table style="width:100%;border-collapse:collapse;background:#0C0C0C;border-radius:12px;overflow:hidden;font-size:14px;">
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Referentiecode</td><td style="padding:9px 14px;color:#C85A32;font-weight:bold;text-align:right;font-family:monospace;">${escapeHtml(refCode)}</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Show</td><td style="padding:9px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(show.title)} (${escapeHtml(show.date)})</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Naam</td><td style="padding:9px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(buyerName)}</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">E-mail</td><td style="padding:9px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(email)}</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Telefoon</td><td style="padding:9px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(phone || '-')}</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Aantal</td><td style="padding:9px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(qtyLabel)}</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Bijzonderheden</td><td style="padding:9px 14px;color:#FFFFFF;text-align:right;">${escapeHtml(notes || '-')}</td></tr>
      <tr><td style="padding:9px 14px;color:#A3A3A3;">Betaald</td><td style="padding:9px 14px;color:#34D399;font-weight:bold;text-align:right;">${escapeHtml(totalLabel)}</td></tr>
      <tr><td style="padding:10px 14px;border-top:1px solid #262626;color:#A3A3A3;">Stand verkocht</td><td style="padding:10px 14px;border-top:1px solid #262626;color:#FFFFFF;font-weight:bold;text-align:right;">${escapeHtml(capLabel)}</td></tr>
    </table>
  </div>
</body>
</html>`;

    return { subject, htmlContent, textContent: textLines.join('\n') };
}

async function sendBrevoEmail({ apiKey, senderEmail, replyToEmail, toEmail, toName, subject, htmlContent, textContent }) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'accept': 'application/json',
            'content-type': 'application/json',
            'api-key': apiKey
        },
        body: JSON.stringify({
            sender: { name: "Wimpie & de Domino's", email: senderEmail },
            replyTo: { name: "Wimpie & de Domino's", email: replyToEmail || senderEmail },
            to: [{ email: String(toEmail).trim(), name: String(toName || toEmail).trim() }],
            subject,
            htmlContent,
            textContent
        })
    });
    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { sent: false, reason: 'api_error', status: res.status, error: errText };
    }
    const data = await res.json().catch(() => ({}));
    return { sent: true, messageId: data.messageId || null };
}

async function sendPaidOrderEmails({ show, refCode, buyerName, email, phone, quantity, total, notes, sold, maxTickets }) {
    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    if (!apiKey) {
        return { buyerSent: false, adminSent: false, reason: 'not_configured' };
    }

    const senderEmail = (process.env.BREVO_SENDER_EMAIL || 'wimpieweg@gmail.com').trim();
    const notifyEmail = (process.env.TICKET_NOTIFY_EMAIL || senderEmail).trim();

    const buyerMail = buildBuyerPaidEmail({ show, refCode, buyerName, quantity, total, notes });
    const buyerRes = await sendBrevoEmail({
        apiKey,
        senderEmail,
        replyToEmail: senderEmail,
        toEmail: email,
        toName: buyerName,
        ...buyerMail
    });

    const adminMail = buildAdminPaidEmail({ show, refCode, buyerName, email, phone, quantity, total, notes, sold, maxTickets });
    const adminRes = await sendBrevoEmail({
        apiKey,
        senderEmail,
        replyToEmail: email,
        toEmail: notifyEmail,
        toName: "Wimpie & de Domino's",
        ...adminMail
    });

    return {
        buyerSent: Boolean(buyerRes.sent),
        adminSent: Boolean(adminRes.sent),
        reason: buyerRes.reason || adminRes.reason || null
    };
}

module.exports = {
    buildBuyerPaidEmail,
    buildAdminPaidEmail,
    sendBrevoEmail,
    sendPaidOrderEmails
};
