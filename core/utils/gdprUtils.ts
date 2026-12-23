/**
 * Shared GDPR unsubscribe helpers for all outbound Email, SMS, and WhatsApp communications.
 */

export const appendEmailUnsubscribeFooter = (
    htmlBody: string,
    contactEmail: string = 'info@brookspeed.com',
    recipientEmail?: string
): string => {
    const body = htmlBody || '';
    if (/unsubscribe|opt[\s-]?out/i.test(body)) {
        return body;
    }

    const replyEmail = (contactEmail || 'info@brookspeed.com').trim();
    const subject = encodeURIComponent('Unsubscribe / GDPR Opt-Out Request');
    const mailBody = encodeURIComponent(
        `Please remove ${recipientEmail || 'my email address'} from future marketing and promotional communications.`
    );
    const mailtoHref = `mailto:${replyEmail}?subject=${subject}&body=${mailBody}`;

    const footer = `
        <div style="margin-top:24px;padding-top:12px;border-top:1px solid #e2e8f0;font-family:sans-serif;font-size:11px;line-height:1.5;color:#64748b;text-align:center;">
            <p style="margin:0;">
                If you no longer wish to receive these communications, you can
                <a href="${mailtoHref}" style="color:#4f46e5;text-decoration:underline;font-weight:600;">unsubscribe here</a>
                or reply with <strong>UNSUBSCRIBE</strong>.
            </p>
        </div>
    `;

    if (/<\/body>/i.test(body)) {
        return body.replace(/<\/body>/i, `${footer}</body>`);
    }
    return `${body}${footer}`;
};

export const appendTextUnsubscribeFooter = (
    textBody: string,
    replyEmail: string = 'info@brookspeed.com'
): string => {
    const body = (textBody || '').trim();
    if (!body) return body;
    if (/unsubscribe|opt[\s-]?out|reply\s+stop/i.test(body)) {
        return body;
    }
    return `${body}\n\nTo opt out of future messages, reply STOP or email ${replyEmail}.`;
};
