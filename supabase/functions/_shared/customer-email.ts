// Transactional customer emails. Never import this module in a browser bundle.
// All customer-supplied strings are HTML-escaped before rendering.
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Kind = 'acknowledgment' | 'approved' | 'declined';
export type EmailDetails = {
  kind: Kind; name: string; reference: string; orderReference?: string;
  date?: string; time?: string; amountPence?: number; fulfilment?: string; reason?: string;
};
export function renderCustomerEmail(info: EmailDetails): { subject: string; html: string; text: string } {
  const name = escapeHtml(info.name);
  const reference = escapeHtml(info.reference);
  const site = 'https://www.cakesbysharn.co.uk/';
  const heading = info.kind === 'acknowledgment' ? 'We’ve received your enquiry'
    : info.kind === 'approved' ? 'Your order is approved' : 'An update about your enquiry';
  const subject = info.kind === 'acknowledgment'
    ? 'Cakes by Sharn — enquiry received (' + info.reference + ')'
    : info.kind === 'approved'
    ? 'Cakes by Sharn — order approved (' + info.orderReference + ')'
    : 'Cakes by Sharn — enquiry update (' + info.reference + ')';
  const details = info.kind === 'approved'
    ? [
      ['Order reference', info.orderReference || ''],
      ['Agreed date', info.date || ''],
      ['Agreed time', info.time || ''],
      ['Collection / delivery', info.fulfilment === 'delivery' ? 'Delivery' : 'Collection'],
      ['Agreed total', typeof info.amountPence === 'number' ? '£' + (info.amountPence / 100).toFixed(2) : '']
    ]
    : [['Enquiry reference', info.reference]];
  const intro = info.kind === 'acknowledgment'
    ? 'Thank you for contacting us. Your enquiry is in our queue. We’ll review availability and pricing before confirming an order.'
    : info.kind === 'approved'
    ? 'Thank you for discussing your order with us. We’re pleased to confirm the agreed details below.'
    : 'Thank you for your enquiry. Unfortunately, we’re unable to accept this request.';
  const rows = details.filter(([,v]) => v).map(([k,v]) =>
    '<tr><td style="padding:11px 12px;border-bottom:1px solid #e2ece7;color:#50635b">' + escapeHtml(k) +
    '</td><td style="padding:11px 12px;border-bottom:1px solid #e2ece7;font-weight:700;color:#163c34">' +
    escapeHtml(v) + '</td></tr>').join('');
  const reason = info.kind === 'declined' ? '<p style="margin:18px 0 6px;font-weight:700">Reason</p><p style="margin:0 0 18px;white-space:pre-line">' +
    escapeHtml(info.reason || '') + '</p>' : '';
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;background:#f5f5ef;font-family:Arial,Helvetica,sans-serif;color:#193d35">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f5ef;padding:32px 12px"><tr><td align="center">' +
    '<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#fff;border-radius:18px;overflow:hidden">' +
    '<tr><td style="background:#0a7773;padding:32px;text-align:center;color:#fff">' +
    '<p style="font-size:12px;letter-spacing:3px;text-transform:uppercase;margin:0 0 10px">Made with love</p>' +
    '<h1 style="font-size:29px;line-height:1.2;margin:0;font-family:Georgia,serif">Cakes by Sharn</h1></td></tr>' +
    '<tr><td style="padding:34px 30px;font-size:15px;line-height:1.75">' +
    '<h2 style="font-family:Georgia,serif;font-size:25px;line-height:1.25;margin:0 0 20px;color:#0a7773">' + escapeHtml(heading) + '</h2>' +
    '<p>Hi ' + name + ',</p><p>' + escapeHtml(intro) + '</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0;background:#f1f8f5;border-radius:10px;font-size:14px">' + rows + '</table>' +
    reason + '<p>If you have any questions, simply reply to this email and we’ll be happy to help.</p>' +
    '<p style="margin:28px 0"><a href="' + site + '" style="display:inline-block;background:#0a7773;color:#fff;text-decoration:none;border-radius:9px;padding:12px 22px;font-weight:700">Visit Cakes by Sharn</a></p>' +
    '<p>With love,<br><strong>Sharn</strong></p></td></tr>' +
    '<tr><td style="background:#eaf3ed;padding:20px 30px;text-align:center;font-size:12px;color:#526b60">' +
    'Cakes by Sharn · <a href="' + site + '" style="color:#0a7773">www.cakesbysharn.co.uk</a><br>' +
    'This is a service email about your enquiry or order. Please do not reply with payment card details.' +
    '</td></tr></table></td></tr></table></body></html>';
  const text = ['Cakes by Sharn', heading, 'Hi ' + info.name + ',', intro,
    ...details.filter(([,v]) => v).map(([k,v]) => k + ': ' + v),
    ...(info.kind === 'declined' ? ['Reason: ' + (info.reason || '')] : []),
    'Questions? Reply to this email.', site].join('\n\n');
  return { subject, html, text };
}

// A provider rejection is different from an unknown result after a lost response.
export class UnknownDelivery extends Error {}

async function submitEmail(message: Record<string, unknown>, idempotencyKey: string) {
  const apiKey = Deno.env.get('RESEND_API_KEY')?.trim();
  if (!apiKey) throw new Error('Email provider unavailable');
  const body = JSON.stringify({
    from: 'Cakes by Sharn <hello@cakesbysharn.co.uk>',
    reply_to: 'cakesbysharnx@hotmail.com', ...message
  });
  // Only retry transient responses, with identical content and the same provider key.
  let uncertain = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    let payload: {id?:string} = {};
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey },
        signal: AbortSignal.timeout(4000), body
      });
      if (response.ok) {
        payload = await response.json();
        if (typeof payload.id === 'string' && payload.id) return payload.id;
        throw new UnknownDelivery();
      }
      await response.body?.cancel();
    } catch {
      uncertain = true;
      if (attempt === 2) throw new UnknownDelivery();
      await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
      continue;
    }
    if (response.status === 408 || response.status >= 500) uncertain = true;
    const transient = [408, 429, 500, 502, 503, 504].includes(response.status);
    const seconds = Number(response.headers.get('Retry-After') || 0);
    if (!transient || attempt === 2 || !Number.isFinite(seconds) || seconds > 2) {
      if (uncertain || response.status === 409) throw new UnknownDelivery();
      throw new Error('Email provider rejected request');
    }
    await new Promise(resolve => setTimeout(resolve, Math.max(seconds * 1000, 500 * (attempt + 1))));
  }
  throw new UnknownDelivery();
}

export async function sendCustomerEmail(to: string, details: EmailDetails, idempotencyKey: string) {
  const email = renderCustomerEmail(details);
  return submitEmail({to:[to], ...email}, idempotencyKey);
}

// Opt in with a server secret. No customer details or user-supplied links in staff alerts.
export async function alertBakery(id: string, reference: string, acknowledged: boolean) {
  const to = Deno.env.get('ENQUIRY_ALERT_TO')?.trim();
  if (!to || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) throw new Error('Missing recipient');
  return submitEmail({to:[to], subject:'New Cakes by Sharn enquiry ' + reference,
    text:'A new enquiry is ready to review. ' +
      (acknowledged ? '' : 'Check the acknowledgement email status. ') +
      'Sign in at https://www.cakesbysharn.co.uk/admin.html'},id + ':staff');
}

// Only return an allow-listed status, never the Resend payload or recipient.
export async function checkDelivery(providerId: string): Promise<string> {
  const fallback = 'accepted by provider, delivery unverified';
  const key = Deno.env.get('RESEND_API_KEY')?.trim();
  if (!key || !/^[a-f0-9-]{36}$/i.test(providerId)) return fallback;
  try {
    const response = await fetch('https://api.resend.com/emails/' + providerId, {
      headers:{Authorization:'Bearer ' + key}, signal:AbortSignal.timeout(3500)
    });
    if (!response.ok) return fallback;
    const {last_event:event} = await response.json();
    const events: Record<string,string> = {
      delivered:'delivered to receiving server', bounced:'bounced', failed:'failed',
      complained:'complaint received', delivery_delayed:'delivery delayed', suppressed:'suppressed',
      canceled:'cancelled', scheduled:'scheduled', opened:'opened', clicked:'clicked'
    };
    return Object.hasOwn(events,event) ? events[event] : fallback;
  } catch { return fallback; }
}
