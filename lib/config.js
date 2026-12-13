import fs from 'node:fs';
import path from 'node:path';

/**
 * Loads key=value pairs from a .env file into process.env if not already set.
 */
export function loadDotEnv(envPath = path.join(process.cwd(), '.env')) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

/**
 * Builds runtime configuration from environment variables and optional overrides.
 */
export function createConfig(overrides = {}) {
  const port = Number(overrides.port ?? process.env.PORT ?? 3000);
  const host = String(overrides.host ?? process.env.HOST ?? '0.0.0.0');
  const dataDir = path.resolve(
    String(overrides.dataDir ?? process.env.DATA_DIR ?? path.join(process.cwd(), 'data'))
  );

  const twilioAccountSid = String(overrides.twilioAccountSid ?? process.env.TWILIO_ACCOUNT_SID ?? '').trim();
  const twilioAuthToken = String(overrides.twilioAuthToken ?? process.env.TWILIO_AUTH_TOKEN ?? '').trim();
  const twilioPhoneNumber = String(overrides.twilioPhoneNumber ?? process.env.TWILIO_PHONE_NUMBER ?? '').trim();

  return {
    port,
    host,
    dataDir,
    businessName: String(overrides.businessName ?? process.env.BUSINESS_NAME ?? 'TradeAutopilot').trim(),
    demoPhoneNumber: String(overrides.demoPhoneNumber ?? process.env.DEMO_PHONE_NUMBER ?? '').trim(),
    ownerEmail: String(overrides.ownerEmail ?? process.env.OWNER_EMAIL ?? '').trim(),
    googleReviewUrl: String(
      overrides.googleReviewUrl ??
        process.env.GOOGLE_REVIEW_URL ??
        'https://search.google.com/local/writereview?placeid=DEMO_PLACE_ID'
    ).trim(),
    dashboardKey: String(overrides.dashboardKey ?? process.env.DASHBOARD_KEY ?? '').trim(),
    stripeLinks: {
      dfyCore: String(overrides.stripeDfyCoreUrl ?? process.env.STRIPE_DFY_CORE_URL ?? '').trim(),
      dfyPro: String(overrides.stripeDfyProUrl ?? process.env.STRIPE_DFY_PRO_URL ?? '').trim(),
      selfServeStarter: String(
        overrides.stripeSelfServeStarterUrl ?? process.env.STRIPE_SELFSERVE_STARTER_URL ?? ''
      ).trim(),
      selfServePro: String(
        overrides.stripeSelfServeProUrl ?? process.env.STRIPE_SELFSERVE_PRO_URL ?? ''
      ).trim(),
    },
    twilioAccountSid,
    twilioAuthToken,
    twilioPhoneNumber,
    twilioConfigured: Boolean(twilioAccountSid && twilioAuthToken && twilioPhoneNumber),
    geminiApiKey: String(overrides.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '').trim(),
    resendApiKey: String(overrides.resendApiKey ?? process.env.RESEND_API_KEY ?? '').trim(),
    fromEmail: String(overrides.fromEmail ?? process.env.FROM_EMAIL ?? 'onboarding@resend.dev').trim(),
  };
}
