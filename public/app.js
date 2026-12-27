let activeConversationId = null;

const chatBox = document.getElementById('chatBox');
const tradeSelect = document.getElementById('tradeSelect');
const simCallBtn = document.getElementById('simCallBtn');
const simReplyForm = document.getElementById('simReplyForm');
const simInput = document.getElementById('simInput');
const simSendBtn = document.getElementById('simSendBtn');
const simStatusBadge = document.getElementById('simStatusBadge');
const extractedBox = document.getElementById('extractedBox');

function appendBubble(sender, text) {
  const div = document.createElement('div');
  div.className = `bubble ${sender}`;
  div.textContent = text;
  chatBox.appendChild(div);
  chatBox.scrollTop = chatBox.scrollHeight;
}

function renderConversation(conv) {
  chatBox.innerHTML = '';
  appendBubble('system', `Missed call logged (${conv.trade}) — instant SMS sent in <3s`);
  for (const msg of conv.messages || []) {
    appendBubble(msg.sender === 'customer' ? 'customer' : 'assistant', msg.text);
  }
  simStatusBadge.textContent = conv.status === 'qualified' ? 'Qualified & Queued ✓' : 'Qualifying...';
  const ext = conv.extracted || {};
  if (ext.jobType || ext.location || ext.timing) {
    extractedBox.style.display = 'block';
    extractedBox.textContent = `Extracted Lead → Job: ${ext.jobType || '—'} | Area: ${ext.location || '—'} | Timing: ${ext.timing || '—'}`;
  } else {
    extractedBox.style.display = 'none';
  }
}

simCallBtn.addEventListener('click', async () => {
  simCallBtn.disabled = true;
  simCallBtn.textContent = 'Triggering...';
  try {
    const res = await fetch('/api/sim/missed-call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trade: tradeSelect.value }),
    });
    const data = await res.json();
    if (data.ok && data.conversation) {
      activeConversationId = data.conversation.id;
      simInput.disabled = false;
      simSendBtn.disabled = false;
      renderConversation(data.conversation);
      simInput.focus();
    }
  } finally {
    simCallBtn.disabled = false;
    simCallBtn.textContent = 'Simulate Missed Call';
  }
});

async function sendSimReply(text) {
  if (!activeConversationId || !text.trim()) return;
  simSendBtn.disabled = true;
  try {
    const res = await fetch('/api/sim/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: activeConversationId, text }),
    });
    const data = await res.json();
    if (data.ok && data.conversation) {
      renderConversation(data.conversation);
      simInput.value = '';
    }
  } finally {
    simSendBtn.disabled = false;
  }
}

simReplyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendSimReply(simInput.value);
});

document.querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!activeConversationId) {
      simCallBtn.click();
      return;
    }
    sendSimReply(btn.dataset.msg || '');
  });
});

// ROI Calculator
const callsSlider = document.getElementById('callsSlider');
const jobSlider = document.getElementById('jobSlider');
const callsVal = document.getElementById('callsVal');
const jobVal = document.getElementById('jobVal');
const roiMonthly = document.getElementById('roiMonthly');

function updateRoi() {
  const calls = Number(callsSlider.value);
  const job = Number(jobSlider.value);
  callsVal.textContent = String(calls);
  jobVal.textContent = `$${job.toLocaleString()}`;
  const monthly = Math.round(calls * 4 * job * 0.4);
  const multiple = Math.max(1, Math.round(monthly / 49));
  roiMonthly.textContent = `$${monthly.toLocaleString()}/mo`;
  const roiMultEl = document.getElementById('roiMultiple');
  if (roiMultEl) roiMultEl.textContent = `${multiple}x ROI vs $49/mo`;
}
callsSlider.addEventListener('input', updateRoi);
jobSlider.addEventListener('input', updateRoi);
updateRoi();

// Pricing Tabs
const selfserveGrid = document.getElementById('selfserveGrid');
const dfyGrid = document.getElementById('dfyGrid');
document.querySelectorAll('.toggle-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.toggle-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.planTab;
    selfserveGrid.style.display = tab === 'selfserve' ? 'grid' : 'none';
    dfyGrid.style.display = tab === 'dfy' ? 'grid' : 'none';
  });
});

// Pre-select plan in onboarding form when clicking pricing buttons without Stripe URL
document.querySelectorAll('[data-plan]').forEach((el) => {
  el.addEventListener('click', () => {
    const planSelect = document.getElementById('leadPlan');
    if (planSelect && el.dataset.plan) {
      planSelect.value = el.dataset.plan;
    }
  });
});

// Load public config (demo phone number + Stripe links if configured)
fetch('/api/config/public')
  .then((r) => r.json())
  .then((cfg) => {
    if (cfg.businessName) {
      document.getElementById('brandName').textContent = cfg.businessName;
    }
    if (cfg.demoPhoneNumber) {
      document.getElementById('demoPhoneText').textContent = `Call or text ${cfg.demoPhoneNumber} anytime`;
    }
    const links = cfg.stripeLinks || {};
    if (links.selfServeStarter) {
      const b = document.getElementById('btnSelfStarter');
      b.href = links.selfServeStarter;
      b.target = '_blank';
    }
    if (links.selfServePro) {
      const b = document.getElementById('btnSelfPro');
      b.href = links.selfServePro;
      b.target = '_blank';
    }
    if (links.dfyCore) {
      const b = document.getElementById('btnDfyCore');
      b.href = links.dfyCore;
      b.target = '_blank';
    }
    if (links.dfyPro) {
      const b = document.getElementById('btnDfyPro');
      b.href = links.dfyPro;
      b.target = '_blank';
    }
  })
  .catch(() => {});

// Async Lead Form
document.getElementById('leadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById('leadStatus');
  statusEl.textContent = 'Submitting...';
  const payload = {
    businessName: document.getElementById('leadBusiness').value,
    trade: document.getElementById('leadTrade').value,
    email: document.getElementById('leadEmail').value,
    phone: document.getElementById('leadPhone').value,
    planInterest: document.getElementById('leadPlan').value,
    missedCallsPerWeek: document.getElementById('leadMissed').value,
  };
  const res = await fetch('/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (data.ok) {
    statusEl.textContent = 'Received! Check your inbox shortly for your setup & test link.';
    e.target.reset();
  } else {
    statusEl.textContent = data.error || 'Could not submit.';
  }
});
