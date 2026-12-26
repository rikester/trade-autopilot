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
          const urls = ['/', '/dashboard', '/review']
            .map((p) => `  <url><loc>${base}${p}</loc><changefreq>weekly</changefreq></url>`)
            .join('\n');
          return sendXml(
            res,
            200,
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
          );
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
