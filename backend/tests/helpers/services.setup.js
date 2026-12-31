/**
 * Before each test file loads: no real outside service, whatever backend/.env holds. An empty value
 * stays empty, because dotenv never overrides. A file that needs a setting sets it itself.
 */
for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "BREVO_API_KEY", "SENDGRID_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]) {
  process.env[name] = "";
}
// Off by default in the app (config/env.ts). On here, so the card checkout keeps being tested;
// payments-without-stripe and card-switch cover it being off.
process.env.SHOPPER_CARD_PAYMENTS = "true";
