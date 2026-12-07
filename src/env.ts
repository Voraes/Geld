export interface Env {
  DB: D1Database;
  AI: Ai;

  // vars (wrangler.jsonc)
  CLAUDE_MODEL: string;
  GRAPH_API_VERSION: string;
  TIMEZONE: string;
  BOT_NAME: string;

  // secrets
  ANTHROPIC_API_KEY: string;
  WHATSAPP_TOKEN: string;
  WHATSAPP_PHONE_NUMBER_ID: string;
  WHATSAPP_APP_SECRET: string;
  WHATSAPP_VERIFY_TOKEN: string;
  OWNER_NUMBER: string;
  DEV_TOKEN?: string;
}
