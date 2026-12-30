import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';

function startTestServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trade-autopilot-test-'));
  const { server } = createAppServer({
    port: 0,
    host: '127.0.0.1',
    dataDir: tempDir,
    businessName: 'Apex Pressure Washing',
    googleReviewUrl: 'https://example.com/google-review',
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => {
              fs.rmSync(tempDir, { recursive: true, force: true });
              done();
            });
          }),
      });
    });
  });
}

test('health and static pages return HTTP 200', async () => {
  const ctx = await startTestServer();
  try {
    const healthRes = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.mode.twilioConfigured, false);

    for (const p of [
      '/',
      '/dashboard',
      '/review',
      '/robots.txt',
      '/sitemap.xml',
      '/hvac-missed-call-text-back',
      '/plumbing-missed-call-text-back',
      '/roofing-missed-call-text-back',
      '/electrical-missed-call-text-back',
      '/handyman-missed-call-text-back',
      '/pressure-washing-missed-call-text-back',
      '/lawn-care-missed-call-text-back',
      '/junk-removal-missed-call-text-back',
    ]) {
      const pageRes = await fetch(`${ctx.baseUrl}${p}`);
      assert.equal(pageRes.status, 200, `Expected 200 for ${p}`);
    }
    const sitemap = await fetch(`${ctx.baseUrl}/sitemap.xml`).then((r) => r.text());
    assert.match(sitemap, /hvac-missed-call-text-back/);
    assert.match(sitemap, /handyman-missed-call-text-back/);
  } finally {
    await ctx.close();
  }
});

test('simulated missed call qualifies lead across multi-turn SMS replies', async () => {
  const ctx = await startTestServer();
  try {
    const callRes = await fetch(`${ctx.baseUrl}/api/sim/missed-call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trade: 'pressure-washing', callerName: 'Jordan' }),
    });
    assert.equal(callRes.status, 200);
    const callData = await callRes.json();
    assert.equal(callData.ok, true);
    const convId = callData.conversation.id;
    assert.match(callData.initialSms, /Apex Pressure Washing/);

    const reply1 = await fetch(`${ctx.baseUrl}/api/sim/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convId, text: 'Driveway and walkway cleaning' }),
    });
    const d1 = await reply1.json();
    assert.equal(d1.ok, true);
    assert.equal(d1.conversation.stage, 'location');

    const reply2 = await fetch(`${ctx.baseUrl}/api/sim/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convId, text: '78704 tomorrow morning' }),
    });
    const d2 = await reply2.json();
    assert.equal(d2.ok, true);
    assert.equal(d2.conversation.status, 'qualified');
    assert.equal(d2.conversation.stage, 'booked');
    assert.equal(d2.conversation.extracted.location, '78704');
  } finally {
    await ctx.close();
  }
});

test('twilio voice and sms webhooks return valid TwiML XML', async () => {
  const ctx = await startTestServer();
  try {
    const voiceRes = await fetch(`${ctx.baseUrl}/webhooks/twilio/voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'From=%2B15559876543&CallerName=Sam',
    });
    assert.equal(voiceRes.status, 200);
    assert.match(voiceRes.headers.get('content-type') || '', /text\/xml/);
    const voiceXml = await voiceRes.text();
    assert.match(voiceXml, /<Response>/);
    assert.match(voiceXml, /Apex Pressure Washing/);

    const smsRes = await fetch(`${ctx.baseUrl}/webhooks/twilio/sms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'From=%2B15559876543&Body=Need+roof+soft+wash+in+78701+today',
    });
    assert.equal(smsRes.status, 200);
    const smsXml = await smsRes.text();
    assert.match(smsXml, /<Message>/);
  } finally {
    await ctx.close();
  }
});

test('review gating routes 5-star to Google and 2-star to private feedback', async () => {
  const ctx = await startTestServer();
  try {
    const req1 = await fetch(`${ctx.baseUrl}/api/reviews/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerName: 'Happy Client', jobSummary: 'House Wash' }),
    }).then((r) => r.json());

    const sub5 = await fetch(`${ctx.baseUrl}/api/reviews/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: req1.reviewRequest.id, rating: 5 }),
    }).then((r) => r.json());
    assert.equal(sub5.review.routedTo, 'google');
    assert.equal(sub5.redirectUrl, 'https://example.com/google-review');

    const req2 = await fetch(`${ctx.baseUrl}/api/reviews/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerName: 'Unhappy Client', jobSummary: 'Deck Wash' }),
    }).then((r) => r.json());

    const sub2 = await fetch(`${ctx.baseUrl}/api/reviews/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: req2.reviewRequest.id, rating: 2, feedback: 'Missed a spot' }),
    }).then((r) => r.json());
    assert.equal(sub2.review.routedTo, 'private_feedback');
    assert.equal(sub2.redirectUrl, null);
  } finally {
    await ctx.close();
  }
});

test('inbound leads persist and appear on dashboard', async () => {
  const ctx = await startTestServer();
  try {
    const leadRes = await fetch(`${ctx.baseUrl}/api/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'Oak Creek Handyman',
        email: 'owner@oakcreek.example',
        trade: 'Handyman',
        planInterest: 'selfserve-pro',
        missedCallsPerWeek: 8,
      }),
    });
    assert.equal(leadRes.status, 200);
    const leadData = await leadRes.json();
    assert.equal(leadData.ok, true);

    const dashData = await fetch(`${ctx.baseUrl}/api/dashboard`).then((r) => r.json());
    assert.equal(dashData.counts.inboundProspects, 1);
    assert.equal(dashData.inboundLeads[0].businessName, 'Oak Creek Handyman');
  } finally {
    await ctx.close();
  }
});
