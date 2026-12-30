import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv, createConfig } from './lib/config.js';
import { Store } from './lib/store.js';
import { buildInitialMissedCallSms, qualifyIncomingSms } from './lib/qualifier.js';
import {
  parseFormBody,
  buildMissedCallTwiml,
  buildSmsReplyTwiml,
  sendTwilioSms,
} from './lib/twilio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function buildTradeLandingHtml(trade) {
  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const title = `${trade.name} Missed-Call Text-Back & 5-Star Review Automation | TradeAutopilot`;
  const monthlyLoss = (5 * 4 * trade.avgJob).toLocaleString('en-US');
  const roiMultiple = Math.round((5 * 4 * trade.avgJob * 0.4) / 49);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(trade.description)}" />
  <link rel="canonical" href="https://trade-autopilot.onrender.com${esc(trade.path)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(trade.description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://trade-autopilot.onrender.com${esc(trade.path)}" />
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <div class="container">
    <nav class="nav">
      <div class="brand">
        <a href="/" style="color:inherit;text-decoration:none;">TradeAutopilot</a>
        <span class="badge">${esc(trade.name)} Automation</span>
      </div>
      <div class="nav-links">
        <a href="/#simulator">Live Demo</a>
        <a href="/#pricing">Pricing</a>
        <a href="/review">Review Gate</a>
      </div>
    </nav>
    <section class="section">
      <span class="eyebrow">For ${esc(trade.name)} Crews · 100% Faceless &amp; Automated</span>
      <h1 style="margin:10px 0 12px;">Never Lose Another $${esc(trade.avgJob.toLocaleString('en-US'))} ${esc(trade.name)} Job to Voicemail.</h1>
      <p class="lead">${esc(trade.description)}</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin:20px 0;">
        <a href="/#simulator" class="btn btn-green">Try 15-Second Live SMS Simulator &rarr;</a>
        <a href="/#pricing" class="btn btn-sec">Plans from $49/mo</a>
      </div>
      <div class="grid-2">
        <div class="card">
          <h3>Sample 3-Second ${esc(trade.name)} Text-Back</h3>
          <p style="color:var(--muted);font-size:0.95rem;background:var(--surface-2);padding:14px;border-radius:10px;border:1px solid var(--border);">"${esc(trade.sampleSms)}"</p>
        </div>
        <div class="card">
          <h3>Voicemail Cost for ${esc(trade.name)}</h3>
          <p style="color:var(--muted);font-size:0.95rem;">At 5 missed calls/week and a <strong>$${esc(trade.avgJob.toLocaleString('en-US'))}</strong> average job, voicemail leaks up to <strong>$${esc(monthlyLoss)}/mo</strong>. Recovering 40% via instant SMS delivers ~<strong>${esc(roiMultiple)}x ROI</strong> on our $49/mo plan.</p>
        </div>
      </div>
    </section>
    <footer class="footer">
      <span>TradeAutopilot — ${esc(trade.name)} Missed-Call Recovery</span>
      <span><a href="/">Home</a> · <a href="/#pricing">Pricing</a> · <a href="/dashboard">Dashboard</a></span>
    </footer>
  </div>
</body>
</html>`;
}

const TRADE_SEO_PAGES = {
  '/hvac-missed-call-text-back': {
    path: '/hvac-missed-call-text-back',
    name: 'HVAC',
    avgJob: 650,
    description: 'Instant 3-second missed-call SMS text-back, emergency triage, and 5-star Google review routing built for HVAC & cooling contractors.',
    sampleSms: 'Hi! Sorry we missed your call — our HVAC crew is on a service call. What system issue are you having (no cool, no heat, or tune-up) and what is your ZIP code?',
  },
  '/plumbing-missed-call-text-back': {
    path: '/plumbing-missed-call-text-back',
    name: 'Plumbing',
    avgJob: 480,
    description: 'Turn missed emergency leak, drain, and water heater calls into booked SMS jobs in 3 seconds—zero voicemail tag for plumbers.',
    sampleSms: 'Hi! Sorry we missed your call — our plumbing team is on a job right now. Need urgent leak/drain help or a quote? Reply with the issue & ZIP code and we will text you right back.',
  },
  '/roofing-missed-call-text-back': {
    path: '/roofing-missed-call-text-back',
    name: 'Roofing',
    avgJob: 1800,
    description: 'Capture high-ticket storm repair and roof replacement leads automatically with 3-second SMS text-back while your crew is on a roof.',
    sampleSms: 'Hi! Sorry we missed your call — we are on a roof inspection right now. Are you looking for a leak repair or full roof quote, and what is your ZIP code?',
  },
  '/electrical-missed-call-text-back': {
    path: '/electrical-missed-call-text-back',
    name: 'Electrical',
    avgJob: 520,
    description: 'Automated missed-call text-back, panel/EV-charger lead qualification, and Google review booster for licensed electrical contractors.',
    sampleSms: 'Hi! Sorry we missed your call — our electricians are on-site. Reply with what you need (panel, outlet, EV charger, or repair) and your ZIP code for fast scheduling.',
  },
  '/handyman-missed-call-text-back': {
    path: '/handyman-missed-call-text-back',
    name: 'Handyman',
    avgJob: 350,
    description: 'Stop losing $350+ handyman & home-repair jobs to voicemail while your hands are full. Auto text-back qualifies jobs and collects 5-star reviews.',
    sampleSms: 'Hi! Sorry I missed your call — I am with a client right now. Text me a quick note on the repair you need and your ZIP code and I will get you on the schedule!',
  },
  '/pressure-washing-missed-call-text-back': {
    path: '/pressure-washing-missed-call-text-back',
    name: 'Pressure Washing',
    avgJob: 425,
    description: 'Instant 3-second missed-call SMS text-back, driveway/house-wash qualification, and 5-star Google review routing for pressure washing crews.',
    sampleSms: 'Hi! Sorry we missed your call — our crew is on a wash job right now. Reply with what needs cleaning (driveway, siding, roof, deck) and your ZIP code for a fast quote!',
  },
  '/lawn-care-missed-call-text-back': {
    path: '/lawn-care-missed-call-text-back',
    name: 'Lawn Care & Landscaping',
    avgJob: 320,
    description: 'Capture recurring mowing, cleanup, and landscaping leads via automatic 3-second text-back while your crew is running mowers.',
    sampleSms: 'Hi! Sorry we missed your call — our crew is out on a lawn right now. Reply with the service you need (mowing, cleanup, mulch) and your ZIP code and we will text right back!',
  },
  '/junk-removal-missed-call-text-back': {
    path: '/junk-removal-missed-call-text-back',
    name: 'Junk Removal & Hauling',
    avgJob: 390,
    description: 'Turn missed hauling calls into booked truckloads in 3 seconds with automated SMS item/ZIP qualification and Google review routing.',
    sampleSms: 'Hi! Sorry we missed your call — our truck crew is on a haul right now. Text us what needs to go and your ZIP code for a quick estimate!',
  },
};

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  });
  res.end(html);
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function sendXml(res, statusCode, xml) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/xml; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(xml);
}

function sendFile(res, filePath) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
  });
  res.end(fs.readFileSync(filePath));
}

function readRawBody(req, maxBytes = 1024 * 256) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

async function notifyOwnerLead(config, lead) {
  if (!config.resendApiKey || !config.ownerEmail) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.fromEmail || 'onboarding@resend.dev',
        to: [config.ownerEmail],
        subject: `[TradeAutopilot Lead] ${lead.businessName} (${lead.planInterest})`,
        text: [
          `New inbound setup/demo request:`,
          `Business: ${lead.businessName}`,
          `Owner: ${lead.ownerName || 'N/A'}`,
          `Trade: ${lead.trade || 'N/A'}`,
          `Email: ${lead.email || 'N/A'}`,
          `Phone: ${lead.phone || 'N/A'}`,
          `Missed calls/wk: ${lead.missedCallsPerWeek}`,
          `Plan interest: ${lead.planInterest}`,
          `Notes: ${lead.notes || ''}`,
        ].join('\n'),
      }),
    });
  } catch {
    // Non-fatal alert failure
  }
}

export function createAppServer(configOverrides = {}) {
  const config = createConfig(configOverrides);
  const store = new Store(config.dataDir, config.businessName);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    try {
      // Health & public config
      if (method === 'GET' && pathname === '/api/health') {
        const summary = store.getDashboardSummary();
        return sendJson(res, 200, {
          ok: true,
          mode: {
            twilioConfigured: config.twilioConfigured,
            geminiConfigured: Boolean(config.geminiApiKey),
            demoPhoneNumber: config.demoPhoneNumber || null,
          },
          counts: summary.counts,
        });
      }

      if (method === 'GET' && pathname === '/api/config/public') {
        return sendJson(res, 200, {
          businessName: config.businessName,
          demoPhoneNumber: config.demoPhoneNumber || null,
          twilioConfigured: config.twilioConfigured,
          stripeLinks: config.stripeLinks,
        });
      }

      // Twilio Voice Webhook (logs missed call + sends instant SMS text-back)
      if (method === 'POST' && pathname === '/webhooks/twilio/voice') {
        const raw = await readRawBody(req);
        const form = parseFormBody(raw);
        const callerPhone = form.From || '+15550000000';
        const callerName = form.CallerName || 'Homeowner';

        const conv = store.createConversation({
          trade: 'handyman',
          callerName,
          callerPhone,
          source: 'twilio_voice',
        });

        const initialSms = buildInitialMissedCallSms({
          businessName: config.businessName,
          trade: conv.trade,
          callerName,
        });

        store.appendMessage(conv.id, { sender: 'assistant', text: initialSms });

        await sendTwilioSms({
          accountSid: config.twilioAccountSid,
          authToken: config.twilioAuthToken,
          from: config.twilioPhoneNumber,
          to: callerPhone,
          body: initialSms,
        });

        return sendXml(res, 200, buildMissedCallTwiml({ businessName: config.businessName }));
      }

      // Twilio SMS Webhook (qualifies incoming homeowner SMS)
      if (method === 'POST' && pathname === '/webhooks/twilio/sms') {
        const raw = await readRawBody(req);
        const form = parseFormBody(raw);
        const callerPhone = form.From || '+15550000000';
        const bodyText = form.Body || '';

        let conv = store.findConversationByPhone(callerPhone);
        if (!conv) {
          conv = store.createConversation({
            trade: 'handyman',
            callerName: 'Homeowner',
            callerPhone,
            source: 'twilio_sms',
          });
        }

        store.appendMessage(conv.id, { sender: 'customer', text: bodyText });

        const result = await qualifyIncomingSms(conv, bodyText, {
          geminiApiKey: config.geminiApiKey,
          businessName: config.businessName,
        });

        conv.stage = result.stage;
        conv.status = result.status;
        conv.extracted = result.extracted;
        store.appendMessage(conv.id, { sender: 'assistant', text: result.reply });

        return sendXml(res, 200, buildSmsReplyTwiml(result.reply));
      }

      // Interactive Web Simulator: Missed Call
      if (method === 'POST' && pathname === '/api/sim/missed-call') {
        const body = await readJsonBody(req);
        const trade = String(body.trade || 'handyman').trim();
        const callerName = String(body.callerName || 'Homeowner').trim();
        const callerPhone = String(body.callerPhone || '+1 (555) 234-5678').trim();
        const demoBusiness = String(body.businessName || config.businessName).trim();

        const conv = store.createConversation({
          trade,
          callerName,
          callerPhone,
          source: 'web_simulator',
        });

        const initialSms = buildInitialMissedCallSms({
          businessName: demoBusiness,
          trade,
          callerName,
        });
        const updated = store.appendMessage(conv.id, { sender: 'assistant', text: initialSms });

        return sendJson(res, 200, {
          ok: true,
          conversation: updated,
          initialSms,
        });
      }

      // Interactive Web Simulator: Homeowner SMS Reply
      if (method === 'POST' && pathname === '/api/sim/reply') {
        const body = await readJsonBody(req);
        const conversationId = String(body.conversationId || '').trim();
        const text = String(body.text || '').trim();
        if (!conversationId || !text) {
          return sendJson(res, 400, { error: 'conversationId and text are required' });
        }

        const conv = store.getConversation(conversationId);
        if (!conv) {
          return sendJson(res, 404, { error: 'Conversation not found' });
        }

        store.appendMessage(conv.id, { sender: 'customer', text });

        const result = await qualifyIncomingSms(conv, text, {
          geminiApiKey: config.geminiApiKey,
          businessName: config.businessName,
        });

        conv.stage = result.stage;
        conv.status = result.status;
        conv.extracted = result.extracted;
        const updated = store.appendMessage(conv.id, { sender: 'assistant', text: result.reply });

        return sendJson(res, 200, {
          ok: true,
          reply: result.reply,
          engine: result.engine,
          conversation: updated,
        });
      }

      // Google Review Booster: Create Request
      if (method === 'POST' && pathname === '/api/reviews/request') {
        const body = await readJsonBody(req);
        const customerName = String(body.customerName || 'Valued Customer').trim();
        const customerPhone = String(body.customerPhone || '').trim();
        const jobSummary = String(body.jobSummary || 'Completed service').trim();
        const googleReviewUrl = String(body.googleReviewUrl || config.googleReviewUrl).trim();

        const reviewReq = store.createReviewRequest({
          customerName,
          customerPhone,
          jobSummary,
          googleReviewUrl,
        });

        return sendJson(res, 200, {
          ok: true,
          reviewRequest: reviewReq,
          reviewPath: `/review?id=${encodeURIComponent(reviewReq.id)}`,
        });
      }

      // Google Review Booster: Fetch single request details
      if (method === 'GET' && pathname === '/api/reviews/item') {
        const id = url.searchParams.get('id') || '';
        const item = store.getReviewRequest(id);
        if (!item) {
          return sendJson(res, 200, {
            id: null,
            customerName: 'Valued Customer',
            jobSummary: 'Recent Home Service Visit',
            businessName: config.businessName,
            googleReviewUrl: config.googleReviewUrl,
          });
        }
        return sendJson(res, 200, {
          ...item,
          businessName: config.businessName,
        });
      }

      // Google Review Booster: Submit 1-5 star rating
      if (method === 'POST' && pathname === '/api/reviews/submit') {
        const body = await readJsonBody(req);
        let id = String(body.id || '').trim();
        if (!id) {
          const created = store.createReviewRequest({
            customerName: 'Walk-in Demo Customer',
            jobSummary: 'Demo Service',
            googleReviewUrl: config.googleReviewUrl,
          });
          id = created.id;
        }

        const updated = store.submitReview(id, {
          rating: body.rating,
          feedback: body.feedback,
        });
        if (!updated) {
          return sendJson(res, 404, { error: 'Review request not found' });
        }

        return sendJson(res, 200, {
          ok: true,
          review: updated,
          redirectUrl: updated.routedTo === 'google' ? updated.googleReviewUrl : null,
        });
      }

      // Inbound Sales Lead Capture
      if (method === 'POST' && pathname === '/api/leads') {
        const body = await readJsonBody(req);
        const businessName = String(body.businessName || '').trim();
        const email = String(body.email || '').trim();
        const phone = String(body.phone || '').trim();
        if (!businessName || (!email && !phone)) {
          return sendJson(res, 400, { error: 'businessName and either email or phone are required' });
        }

        const lead = store.createInboundLead({
          businessName,
          ownerName: String(body.ownerName || '').trim(),
          trade: String(body.trade || '').trim(),
          phone,
          email,
          missedCallsPerWeek: body.missedCallsPerWeek,
          planInterest: String(body.planInterest || 'dfy-core').trim(),
          notes: String(body.notes || '').trim(),
        });

        await notifyOwnerLead(config, lead);
        return sendJson(res, 200, { ok: true, lead });
      }

      // Dashboard API
      if (method === 'GET' && pathname === '/api/dashboard') {
        return sendJson(res, 200, store.getDashboardSummary());
      }

      // Static & Clean Page Routes
      if (method === 'GET') {
        if (pathname === '/robots.txt') {
          res.writeHead(200, {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          });
          res.end(
            [
              'User-agent: *',
              'Allow: /',
              'Sitemap: https://trade-autopilot.onrender.com/sitemap.xml',
            ].join('\n')
          );
          return;
        }
        if (pathname === '/sitemap.xml') {
          const base = 'https://trade-autopilot.onrender.com';
          const paths = ['/', '/dashboard', '/review', ...Object.keys(TRADE_SEO_PAGES)];
          const urls = paths
            .map((p) => `  <url><loc>${base}${p}</loc><changefreq>weekly</changefreq></url>`)
            .join('\n');
          return sendXml(
            res,
            200,
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
          );
        }
        if (TRADE_SEO_PAGES[pathname]) {
          return sendHtml(res, 200, buildTradeLandingHtml(TRADE_SEO_PAGES[pathname]));
        }
        if (pathname === '/' || pathname === '/index.html') {
          return sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
        }
        if (pathname === '/dashboard' || pathname === '/dashboard.html') {
          return sendFile(res, path.join(PUBLIC_DIR, 'dashboard.html'));
        }
        if (pathname === '/review' || pathname === '/review.html') {
          return sendFile(res, path.join(PUBLIC_DIR, 'review.html'));
        }

        const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
        const target = path.join(PUBLIC_DIR, safeRel);
        if (target.startsWith(PUBLIC_DIR) && fs.existsSync(target) && fs.statSync(target).isFile()) {
          return sendFile(res, target);
        }
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Internal server error' });
    }
  });

  return { server, config, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  loadDotEnv();
  const { server, config } = createAppServer();
  server.listen(config.port, config.host, () => {
    console.log(
      `[TradeAutopilot] Listening on http://${config.host}:${config.port} (Twilio: ${
        config.twilioConfigured ? 'LIVE' : 'Web Simulator'
      })`
    );
  });
}
