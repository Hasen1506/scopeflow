import {db, json, failure, parseMessageJson, readText} from '@/lib/server';
import {basicPasswordValid, parsePostmark, parseResend, parseSes, snsConfirmUrl, snsVerdict, svixValid, tokenValid, type MailEvent, type SnsEnvelope} from '@/lib/mail-events';
import {mailDevMode, suppress} from '@/lib/mail-outbox';

// Local dev mode only (SCOPEFLOW_OTP_DEV=1 on a localhost APP_URL): fixed test secrets, so the suites
// can exercise the webhooks without configuring a provider. Never used on a deployed server.
const DEV_WEBHOOK_SECRET = 'scopeflow-dev-mail-webhook-secret';
const DEV_RESEND_SECRET = 'whsec_' + Buffer.from('scopeflow-dev-resend-webhook-secret').toString('base64');
export const runtime = 'nodejs';
type Ctx = {params: Promise<{provider: string}>};

// Bounce and complaint webhooks from all three mail providers (SF-19, WS-06). Each verified event
// adds its addresses to the one suppression list (scopeflow.mail_suppressions), so a hard bounce or
// complaint at any provider stops mail to that address from every provider. Retries of an event
// already processed are acknowledged and not re-applied. See lib/mail-events.ts for the auth.
const MAX = 256 * 1024;
export async function POST(request: Request, ctx: Ctx) {
  try {
    const {provider} = await ctx.params;
    if (!['resend', 'postmark', 'ses'].includes(provider)) return json({error: 'Unknown provider.'}, 404);
    const raw = await readText(request, MAX); // H1: bounded read; over the limit → 413
    const secret = process.env.SCOPEFLOW_MAIL_WEBHOOK_SECRET?.trim() || (mailDevMode() ? DEV_WEBHOOK_SECRET : '');
    let event: MailEvent | null = null;
    let data: unknown;
    try { data = parseMessageJson(raw); } catch { return json({error: 'Provide the event as JSON.'}, 400); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json({error: 'Provide the event as a JSON object.'}, 400);
    if (provider === 'resend') {
      const key = process.env.RESEND_WEBHOOK_SECRET?.trim() || (mailDevMode() ? DEV_RESEND_SECRET : '');
      if (!key) return json({error: 'Resend webhooks are not configured (RESEND_WEBHOOK_SECRET).'}, 503);
      const id = request.headers.get('svix-id');
      if (!svixValid(raw, {id, timestamp: request.headers.get('svix-timestamp'), signature: request.headers.get('svix-signature')}, key)) return json({error: 'Invalid signature.'}, 401);
      event = parseResend(data, id!);
    } else if (provider === 'postmark') {
      if (!secret) return json({error: 'Mail webhooks are not configured (SCOPEFLOW_MAIL_WEBHOOK_SECRET).'}, 503);
      if (!basicPasswordValid(request.headers.get('authorization'), secret)) return json({error: 'Unauthorized.'}, 401, {'WWW-Authenticate': 'Basic realm="scopeflow-mail-events"'});
      event = parsePostmark(data);
    } else {
      // S11: SES/SNS uses its own token (it travels in the URL query, so it lands in access logs);
      // a leaked SES URL then does not open the Postmark webhook, and the Postmark secret does not open this one.
      const sesToken = process.env.SCOPEFLOW_SES_WEBHOOK_TOKEN?.trim() || (mailDevMode() ? DEV_WEBHOOK_SECRET : '');
      if (!sesToken) return json({error: 'SES webhooks are not configured (SCOPEFLOW_SES_WEBHOOK_TOKEN).'}, 503);
      if (!tokenValid(new URL(request.url).searchParams.get('token'), sesToken)) return json({error: 'Unauthorized.'}, 401);
      const envelope = data as SnsEnvelope;
      const topic = process.env.SCOPEFLOW_SES_SNS_TOPIC_ARN?.trim();
      if (!topic && !mailDevMode()) return json({error: 'SES topic is not configured (SCOPEFLOW_SES_SNS_TOPIC_ARN).'}, 503);
      if (topic && envelope.TopicArn !== topic) return json({error: 'Unknown topic.'}, 403);
      // JOB-12: the token is in the address; that Amazon wrote the message is shown only by its signature.
      const signed = await snsVerdict(envelope);
      if (signed === 'unreachable') return json({error: 'The certificate of this message could not be read. Send it again.'}, 503);
      if (signed !== 'valid') return json({error: 'Invalid signature.'}, 401);
      if (envelope.Type === 'SubscriptionConfirmation') {
        const ts = Date.parse(envelope.Timestamp ?? '');
        if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 3600_000) return json({error: 'Stale subscription confirmation.'}, 400);
        const url = snsConfirmUrl(envelope.SubscribeURL);
        if (!url) return json({error: 'Invalid subscription URL.'}, 400);
        const r = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(10000)}).catch(() => null);
        return json({confirmed: !!r?.ok});
      }
      event = parseSes(envelope);
    }
    if (!event || !event.addresses.length) return json({received: true, suppressed: 0});
    const id = event.id.slice(0, 200);
    if (id && await db().prepare('SELECT 1 AS x FROM scopeflow.mail_provider_events WHERE provider=? AND event_id=?').bind(provider, id).first()) return json({received: true, duplicate: true});
    let n = 0;
    for (const a of event.addresses) if (await suppress(a, event.reason, provider)) n++;
    // JOB-12: processed only once every address is on the list; if one fails, the provider's retry finishes the work.
    if (id) await db().prepare('INSERT INTO scopeflow.mail_provider_events (provider,event_id,created) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(provider, id, new Date().toISOString()).run();
    return json({received: true, suppressed: n, reason: event.reason});
  } catch (e) { return failure(e); }
}
