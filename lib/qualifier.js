const TRADE_LABELS = {
  handyman: 'Handyman & Home Repairs',
  'pressure-washing': 'Pressure Washing & Soft Wash',
  detailing: 'Mobile Auto Detailing',
  'lawn-care': 'Lawn Care & Landscaping',
  'junk-removal': 'Junk Removal & Hauling',
  plumbing: 'Plumbing & Drain',
  hvac: 'HVAC & Cooling',
  roofing: 'Roofing & Exterior',
};

export function getTradeLabel(trade) {
  return TRADE_LABELS[trade] || 'Home Services';
}

/**
 * Generates the instant SMS sent within seconds of a missed call.
 */
export function buildInitialMissedCallSms({ businessName, trade, callerName }) {
  const friendlyName = callerName && callerName !== 'Homeowner' ? ` ${callerName}` : '';
  const tradeText = trade ? ` (${getTradeLabel(trade)})` : '';
  return `Hi${friendlyName}, sorry we missed your call at ${businessName}${tradeText} — we're currently on a job! What can we help you with today, and what city/ZIP are you located in?`;
}

/**
 * Deterministic zero-cost state machine for qualifying home-service leads over SMS.
 * Progresses through: greeting -> job_type -> location -> urgency_timing -> booked.
 */
export function runDeterministicQualifier(conv, incomingText) {
  const text = String(incomingText || '').trim();
  const extracted = { ...(conv.extracted || {}) };
  let stage = conv.stage || 'greeting';
  let status = conv.status || 'new';
  let reply = '';

  const zipOrCityMatch = text.match(/\b(\d{5})\b/) || text.match(/\bin\s+([A-Za-z\s]{2,25})/i);
  const timingMatch = text.match(/\b(today|tomorrow|asap|this week|next week|morning|afternoon|monday|tuesday|wednesday|thursday|friday|saturday|urgent|emergency)\b/i);

  if (stage === 'greeting' || !extracted.jobType) {
    extracted.jobType = text.slice(0, 140);
    if (zipOrCityMatch) {
      extracted.location = zipOrCityMatch[1].trim();
    }
    if (timingMatch) {
      extracted.timing = timingMatch[1].trim();
    }

    if (!extracted.location) {
      stage = 'location';
      status = 'qualifying';
      reply = `Got it — we can definitely help with "${extracted.jobType}". What city or ZIP code is the property in, and when were you hoping to get this done?`;
    } else if (!extracted.timing) {
      stage = 'urgency_timing';
      status = 'qualifying';
      reply = `Perfect, we cover ${extracted.location}! Are you looking to get this taken care of ASAP/this week, or just gathering estimates?`;
    } else {
      stage = 'booked';
      status = 'qualified';
      reply = `Awesome! You're all set — I've logged your ${extracted.jobType} request in ${extracted.location} (${extracted.timing}). Our lead tech will text you a firm estimate & arrival window within 15 minutes.`;
    }
    return { reply, stage, status, extracted, engine: 'deterministic' };
  }

  if (stage === 'location' || !extracted.location) {
    extracted.location = zipOrCityMatch ? zipOrCityMatch[1].trim() : text.slice(0, 80);
    if (timingMatch) {
      extracted.timing = timingMatch[1].trim();
    }
    if (!extracted.timing) {
      stage = 'urgency_timing';
      status = 'qualifying';
      reply = `Thanks! We serve ${extracted.location}. What timing works best for you (e.g., today, this week, or next week)?`;
    } else {
      stage = 'booked';
      status = 'qualified';
      reply = `All set! We've queued your ${extracted.jobType} job in ${extracted.location} for ${extracted.timing}. Expect a quick confirmation text with pricing shortly.`;
    }
    return { reply, stage, status, extracted, engine: 'deterministic' };
  }

  if (stage === 'urgency_timing' || !extracted.timing) {
    extracted.timing = timingMatch ? timingMatch[1].trim() : text.slice(0, 80);
    stage = 'booked';
    status = 'qualified';
    reply = `Locked in! Job: "${extracted.jobType}" | Area: ${extracted.location} | Timing: ${extracted.timing}. We'll send your estimate & time slot right away.`;
    return { reply, stage, status, extracted, engine: 'deterministic' };
  }

  // Already qualified/booked — acknowledge follow-up cleanly
  stage = 'booked';
  status = 'qualified';
  reply = `Thanks for the extra note ("${text.slice(0, 80)}"). We've added it to your job ticket and our tech will confirm shortly!`;
  return { reply, stage, status, extracted, engine: 'deterministic' };
}

/**
 * Qualifies an incoming homeowner SMS, optionally using Gemini if configured,
 * with automatic fallback to the deterministic state machine.
 */
export async function qualifyIncomingSms(conv, incomingText, { geminiApiKey = '', businessName = 'TradeAutopilot' } = {}) {
  const baseline = runDeterministicQualifier(conv, incomingText);
  if (!geminiApiKey) {
    return baseline;
  }

  try {
    const prompt = [
      `You are the friendly SMS assistant for ${businessName} (${getTradeLabel(conv.trade)}).`,
      `Write a concise 1-2 sentence SMS reply (under 240 chars, no markdown) based on this state:`,
      `Customer message: "${incomingText}"`,
      `Extracted job: ${baseline.extracted.jobType || 'unknown'}, location: ${baseline.extracted.location || 'unknown'}, timing: ${baseline.extracted.timing || 'unknown'}.`,
      `Next stage: ${baseline.stage}. If stage is "booked", confirm the details and tell them an estimate/time slot is coming shortly. Otherwise politely ask for the missing detail.`,
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 120, temperature: 0.4 },
        }),
      }
    );

    if (!res.ok) return baseline;
    const data = await res.json();
    const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!aiText) return baseline;

    return {
      ...baseline,
      reply: aiText,
      engine: 'gemini',
    };
  } catch {
    return baseline;
  }
}
