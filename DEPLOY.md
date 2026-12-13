# Deploying TradeAutopilot in 5 Minutes

TradeAutopilot uses **zero npm dependencies** (pure Node.js built-ins + atomic JSON file storage), so builds take seconds and it runs on Render Free tier (`$0/mo`), Fly.io, Railway, or any VPS.

---

## 0. Run Locally First (30 seconds)

```bash
cd d1-trade-autopilot
node server.js
```

Open:
- Offer Page & Live Missed-Call Simulator: `http://localhost:3000/`
- Owner/Agency Dashboard: `http://localhost:3000/dashboard`
- Smart Review Gate Demo: `http://localhost:3000/review`

Run automated verification tests:
```bash
npm test
```

Without Twilio or Gemini keys, TradeAutopilot runs in **Live Web Simulator Mode** so prospects can test the full missed-call → SMS qualification → booking flow right on the page.

---

## 1. Deploy to Render (`$0/mo` Free Tier)

1. Push `d1-trade-autopilot` to a GitHub repo (e.g., `rikester/trade-autopilot`).
2. Go to [Render Dashboard](https://dashboard.render.com/) → **New +** → **Blueprint** (or **Web Service**).
3. Select your repo (`render.yaml` is detected automatically).
4. Note your live URL (e.g., `https://trade-autopilot.onrender.com`).

---

## 2. Wire a Live Demo Phone Number (`~$1/mo` Twilio)

1. Sign up or log in to [Twilio Console](https://console.twilio.com/).
2. Buy 1 local US/CA phone number (`~$1.15/mo`).
3. Under **Phone Numbers → Manage → Active Numbers → [Your Number]**:
   - **A call comes in (Webhook, HTTP POST):** `https://your-domain.onrender.com/webhooks/twilio/voice`
   - **A message comes in (Webhook, HTTP POST):** `https://your-domain.onrender.com/webhooks/twilio/sms`
4. Add these Render Environment Variables:
   - `TWILIO_ACCOUNT_SID=AC...`
   - `TWILIO_AUTH_TOKEN=...`
   - `TWILIO_PHONE_NUMBER=+15551234567`
   - `DEMO_PHONE_NUMBER=(555) 123-4567`
5. Now prospects can call your real demo number in your 60-second Loom videos and get an instant SMS reply on their own phone.

---

## 3. Wire Stripe Payment Links

Create 4 Payment Links in [Stripe Dashboard](https://dashboard.stripe.com/payment-links) and paste them into Render env vars:
- `STRIPE_DFY_CORE_URL`: **\$500 setup + \$297/mo** (or \$297/mo + separate setup invoice)
- `STRIPE_DFY_PRO_URL`: **\$500 setup + \$497/mo**
- `STRIPE_SELFSERVE_STARTER_URL`: **\$49/mo**
- `STRIPE_SELFSERVE_PRO_URL`: **\$99/mo**

---

## 4. Optional Upgrades
- `GEMINI_API_KEY`: Enables conversational AI responses via Gemini (automatically falls back to the deterministic trade qualifier if unset or rate-limited).
- `RESEND_API_KEY` + `OWNER_EMAIL`: Sends you an instant email alert whenever a prospect submits the "Get Your Free 48-Hour Setup" form.
