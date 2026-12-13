import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function createInitialState(defaultBusinessName = 'TradeAutopilot') {
  return {
    tenants: [
      {
        id: 'demo-tenant',
        name: defaultBusinessName,
        trade: 'handyman',
        plan: 'dfy-pro',
        createdAt: new Date().toISOString(),
      },
    ],
    conversations: [],
    reviews: [],
    invoices: [],
    inboundLeads: [],
  };
}

/**
 * Atomic JSON file persistence for tenants, missed-call threads, reviews, invoices, and inbound leads.
 */
export class Store {
  constructor(dataDir, defaultBusinessName = 'TradeAutopilot') {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'state.json');
    fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(this.filePath)) {
      this._write(createInitialState(defaultBusinessName));
    }
    this.state = this._read();
  }

  _read() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        tenants: Array.isArray(parsed.tenants) ? parsed.tenants : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        inboundLeads: Array.isArray(parsed.inboundLeads) ? parsed.inboundLeads : [],
      };
    } catch {
      return createInitialState();
    }
  }

  _write(nextState) {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  save() {
    this._write(this.state);
  }

  createConversation({ tenantId = 'demo-tenant', trade = 'handyman', callerName = 'Homeowner', callerPhone = '+15550000000', source = 'simulator' }) {
    const now = new Date().toISOString();
    const conv = {
      id: `conv_${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      trade,
      callerName,
      callerPhone,
      source,
      stage: 'greeting',
      status: 'new',
      extracted: {
        jobType: null,
        location: null,
        timing: null,
      },
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    this.state.conversations.unshift(conv);
    this.save();
    return conv;
  }

  getConversation(id) {
    return this.state.conversations.find((c) => c.id === id) || null;
  }

  findConversationByPhone(phone) {
    const normalized = String(phone || '').replace(/\s+/g, '');
    return (
      this.state.conversations.find(
        (c) => String(c.callerPhone || '').replace(/\s+/g, '') === normalized && c.status !== 'archived'
      ) || null
    );
  }

  appendMessage(conversationId, { sender, text }) {
    const conv = this.getConversation(conversationId);
    if (!conv) return null;
    conv.messages.push({
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      sender,
      text,
      at: new Date().toISOString(),
    });
    conv.updatedAt = new Date().toISOString();
    this.save();
    return conv;
  }

  createReviewRequest({ customerName, customerPhone = '', jobSummary = 'Completed service', googleReviewUrl }) {
    const req = {
      id: `rev_${crypto.randomUUID().slice(0, 8)}`,
      customerName: customerName || 'Valued Customer',
      customerPhone,
      jobSummary,
      googleReviewUrl,
      status: 'pending',
      rating: null,
      feedback: '',
      routedTo: null,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    this.state.reviews.unshift(req);
    this.save();
    return req;
  }

  getReviewRequest(id) {
    return this.state.reviews.find((r) => r.id === id) || null;
  }

  submitReview(id, { rating, feedback = '' }) {
    const rev = this.getReviewRequest(id);
    if (!rev) return null;
    const numericRating = Math.max(1, Math.min(5, Number(rating) || 5));
    rev.rating = numericRating;
    rev.feedback = String(feedback || '').trim();
    rev.routedTo = numericRating >= 4 ? 'google' : 'private_feedback';
    rev.status = 'completed';
    rev.completedAt = new Date().toISOString();
    this.save();
    return rev;
  }

  createInboundLead({ businessName, ownerName = '', trade = '', phone = '', email = '', missedCallsPerWeek = 5, planInterest = 'dfy-core', notes = '' }) {
    const lead = {
      id: `lead_${crypto.randomUUID().slice(0, 8)}`,
      businessName,
      ownerName,
      trade,
      phone,
      email,
      missedCallsPerWeek: Number(missedCallsPerWeek) || 0,
      planInterest,
      notes,
      status: 'new',
      createdAt: new Date().toISOString(),
    };
    this.state.inboundLeads.unshift(lead);
    this.save();
    return lead;
  }

  getDashboardSummary() {
    const conversations = this.state.conversations.slice(0, 30);
    const qualifiedCount = this.state.conversations.filter((c) => c.status === 'qualified' || c.status === 'booked').length;
    const reviews = this.state.reviews.slice(0, 30);
    const inboundLeads = this.state.inboundLeads.slice(0, 30);
    return {
      counts: {
        missedCalls: this.state.conversations.length,
        qualifiedLeads: qualifiedCount,
        reviewRequests: this.state.reviews.length,
        googleRoutedReviews: this.state.reviews.filter((r) => r.routedTo === 'google').length,
        inboundProspects: this.state.inboundLeads.length,
      },
      conversations,
      reviews,
      inboundLeads,
    };
  }
}
