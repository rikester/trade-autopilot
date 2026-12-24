function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadDashboard() {
  const res = await fetch('/api/dashboard');
  const data = await res.json();
  const c = data.counts || {};

  document.getElementById('statMissed').textContent = String(c.missedCalls || 0);
  document.getElementById('statQualified').textContent = String(c.qualifiedLeads || 0);
  document.getElementById('statReviews').textContent = `${c.reviewRequests || 0} / ${c.inboundProspects || 0}`;

  const convEl = document.getElementById('conversationsList');
  if (!data.conversations?.length) {
    convEl.textContent = 'No missed-call threads yet. Try the simulator on the home page.';
  } else {
    convEl.innerHTML = data.conversations
      .map((item) => {
        const ext = item.extracted || {};
        const lastMsg = item.messages?.[item.messages.length - 1]?.text || '';
        return `
          <div style="border-bottom:1px solid var(--border);padding:10px 0;">
            <div style="display:flex;justify-content:space-between;gap:8px;">
              <strong style="color:var(--text);">${esc(item.trade)} · ${esc(item.callerPhone)}</strong>
              <span class="badge">${esc(item.status)}</span>
            </div>
            <div style="font-size:0.82rem;margin-top:4px;">Job: ${esc(ext.jobType || '—')} | Area: ${esc(ext.location || '—')} | Timing: ${esc(ext.timing || '—')}</div>
            <div style="font-size:0.8rem;color:#cbd5e1;margin-top:4px;">Last: "${esc(lastMsg.slice(0, 120))}"</div>
          </div>
        `;
      })
      .join('');
  }

  const revEl = document.getElementById('reviewsList');
  if (!data.reviews?.length) {
    revEl.textContent = 'No review requests yet. Click "+ Create Test Review Link" above.';
  } else {
    revEl.innerHTML = data.reviews
      .map((r) => `
        <div style="border-bottom:1px solid var(--border);padding:8px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div>
            <strong style="color:var(--text);">${esc(r.customerName)}</strong> · ${esc(r.jobSummary)}
            ${r.completedAt ? (r.rating ? `· Rated <strong>${r.rating}★</strong>` : '· Note received') : '· Pending'}
            ${r.feedback ? `<div style="font-size:0.8rem;">Feedback: "${esc(r.feedback)}"</div>` : ''}
          </div>
          <a href="/review?id=${encodeURIComponent(r.id)}" class="btn btn-sec" style="padding:5px 10px;font-size:0.78rem;">Open Link</a>
        </div>
      `)
      .join('');
  }

  const leadsEl = document.getElementById('leadsList');
  if (!data.inboundLeads?.length) {
    leadsEl.textContent = 'No inbound setup requests yet.';
  } else {
    leadsEl.innerHTML = data.inboundLeads
      .map((l) => `
        <div style="border-bottom:1px solid var(--border);padding:10px 0;">
          <strong style="color:var(--text);">${esc(l.businessName)}</strong> (${esc(l.planInterest)})
          <div style="font-size:0.82rem;">${esc(l.email)} ${l.phone ? '· ' + esc(l.phone) : ''} · ${esc(l.trade || 'Trade N/A')}</div>
        </div>
      `)
      .join('');
  }
}

document.getElementById('refreshBtn').addEventListener('click', loadDashboard);

document.getElementById('createReviewBtn').addEventListener('click', async () => {
  const res = await fetch('/api/reviews/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Alex Rivera',
      jobSummary: 'Driveway & Patio Soft Wash',
    }),
  });
  const data = await res.json();
  if (data.ok) {
    const banner = document.getElementById('reviewLinkBanner');
    banner.style.display = 'block';
    banner.innerHTML = `Created review link: <a href="${esc(data.reviewPath)}" target="_blank">${esc(data.reviewPath)}</a>`;
    loadDashboard();
  }
});

loadDashboard();
