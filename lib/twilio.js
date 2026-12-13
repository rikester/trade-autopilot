function escapeXml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Parses application/x-www-form-urlencoded payloads sent by Twilio webhooks.
 */
export function parseFormBody(raw) {
  const params = new URLSearchParams(String(raw || ''));
  const out = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

/**
 * Returns TwiML XML for an incoming missed call.
 */
export function buildMissedCallTwiml({ businessName }) {
  const safeName = escapeXml(businessName || 'our team');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Say voice="alice">Thanks for calling ${safeName}. We are currently with a customer on a job, so we just sent you a quick text message so we can get your estimate started right away.</Say>`,
    '  <Hangup/>',
    '</Response>',
  ].join('\n');
}

/**
 * Returns TwiML XML replying to an inbound SMS.
 */
export function buildSmsReplyTwiml(message) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Message>${escapeXml(message)}</Message>`,
    '</Response>',
  ].join('\n');
}

/**
 * Sends an outbound SMS via Twilio REST API when configured, or returns simulated status.
 */
export async function sendTwilioSms({ accountSid, authToken, from, to, body }) {
  if (!accountSid || !authToken || !from || !to) {
    return { simulated: true, ok: true };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
  const form = new URLSearchParams({ From: from, To: to, Body: body });
  const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString('base64');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = await res.json().catch(() => ({}));
  return {
    simulated: false,
    ok: res.ok,
    status: res.status,
    sid: data.sid || null,
    error: res.ok ? null : data.message || `HTTP ${res.status}`,
  };
}
