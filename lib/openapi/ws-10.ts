import {profileSchema} from '@/lib/profile';
import {updateTemplateSchema} from '@/lib/template-store';
import {BRIEF_MAX, BRIEF_MIN, CHAT_BRIEF_MAX} from '@/lib/draft';
import {currencyCodes} from '@/lib/currency';
import {OWNER_KINDS, payloadSchemas} from '@/lib/ledger';
import {accepted} from './from-zod';
import type {OpenApiFragment} from './types';

// OpenAPI paths and schemas added by WS-10.
const date = {name: 'date', in: 'path', required: true, schema: {type: 'string', format: 'date'}, description: 'A UTC date that has ended, YYYY-MM-DD.'};
const operator = [{bearerAuth: []}];
const json = (schema: unknown, description: string) => ({description, content: {'application/json': {schema}}});
const id = {name: 'id', in: 'path', required: true, schema: {type: 'string'}};
const version = {name: 'version', in: 'query', required: false, schema: {type: 'integer', minimum: 1}, description: 'Default: the latest version with a decision.'};
const owner = {400: {description: 'Invalid input.'}, 401: {description: 'Missing, expired, or revoked API token.'}, 429: {description: 'Too many requests.'}};
export const fragment: OpenApiFragment = {
  paths: {
    // VSYS-02: what an API token can call and the description left out.
    '/api/scopes/{id}/receipt': {parameters: [id], get: {operationId: 'getReceipt', summary: 'The signed receipt of a decided version as a PDF', security: operator, parameters: [version], responses: {200: {description: 'The receipt.', content: {'application/pdf': {schema: {type: 'string', format: 'binary'}}}}, 404: {description: 'No version with a decision.'}, ...owner}}},
    '/api/scopes/{id}/record': {parameters: [id], get: {operationId: 'getRecordFile', summary: 'A decided version, its decision and the whole ledger in one file that can be checked without ContractLock (docs/record-format.md, /contractlock-verify.mjs)', security: operator, parameters: [version], responses: {200: {description: 'The record file.', content: {'application/json': {schema: {type: 'object'}}}}, 404: {description: 'no_decision'}, ...owner}}},
    '/api/overview': {get: {operationId: 'getOverview', summary: 'Every project in one line each (stage, money, last activity) and the totals', security: operator, responses: {200: {description: 'projects, insights, online_deposits'}, ...owner}}},
    '/api/profile': {
      get: {operationId: 'getProfile', summary: 'The business details printed on invoices and receipts, and the defaults for new scopes', security: operator, responses: {200: {description: 'profile, upi_link'}, ...owner}},
      put: {operationId: 'saveProfile', summary: 'Replace the business details: a GST, UPI or Udyam field left out is cleared', security: operator, requestBody: {required: true, content: {'application/json': {schema: {$ref: '#/components/schemas/ProfileInput'}}}}, responses: {200: {description: 'profile, upi_link'}, ...owner}},
    },
    '/api/templates/{id}': {
      parameters: [id],
      put: {operationId: 'updateTemplate', summary: 'Rename one of your templates, or change its content or tags', security: operator, requestBody: {required: true, content: {'application/json': {schema: {$ref: '#/components/schemas/TemplateUpdate'}}}}, responses: {200: {description: 'template'}, 404: {description: 'Not one of your templates.'}, 409: {description: 'builtin: a starter cannot be changed.'}, ...owner}},
      delete: {operationId: 'deleteTemplate', summary: 'Delete one of your templates', security: operator, responses: {200: {description: 'deleted, id'}, 404: {description: 'Not one of your templates.'}, 409: {description: 'builtin: a starter cannot be deleted.'}, ...owner}},
    },
    '/api/draft': {post: {operationId: 'draftWithAi', summary: 'Draft a scope from a brief, or from a pasted conversation (kind chat). Saves and sends nothing.', security: operator, requestBody: {required: true, content: {'application/json': {schema: {type: 'object', required: ['brief'], additionalProperties: false, properties: {brief: {type: 'string', minLength: BRIEF_MIN, maxLength: CHAT_BRIEF_MAX, description: `At most ${BRIEF_MAX} characters for a brief, ${CHAT_BRIEF_MAX} for a chat`}, kind: {type: 'string', enum: ['brief', 'chat'], default: 'brief'}, currency: {type: 'string', enum: currencyCodes}, quality: {type: 'string', enum: ['fast', 'careful'], default: 'fast'}}}}}}, responses: {200: {description: 'draft, lint, model, saved: false'}, 502: {description: 'ai_failed or ai_invalid'}, 503: {description: 'ai_disabled'}, ...owner}}},
    '/api/verify': {get: {operationId: 'verifyReceipt', summary: 'Whether a receipt’s fingerprint matches the record. Public; the parameters are those in the receipt’s QR code.', security: [], parameters: [{name: 'p', in: 'query', required: true, schema: {type: 'string'}, description: 'Project id'}, {name: 'v', in: 'query', required: true, schema: {type: 'integer', minimum: 1}, description: 'Version'}, {name: 'a', in: 'query', required: true, schema: {type: 'string', pattern: '^([a-f0-9]{64}|[a-f0-9]{16})$'}, description: 'Fingerprint'}], responses: {200: {description: 'The answer.'}, 400: {description: 'Incomplete link.'}, 429: {description: 'Too many requests.'}}}},
    '/api/signing-key': {get: {operationId: 'getSigningKeys', summary: 'The public keys that check every signature, the current one first', security: [], responses: {200: {description: 'keys (Ed25519, JWK, each with a status), signing'}}}},
    '/api/health': {get: {operationId: 'getHealth', summary: 'Whether the app can read its database and sign records', security: [], responses: {200: {description: 'status: ok'}, 503: {description: 'status: unavailable, with a reason'}}}},
    '/api/heads/{date}': {
      get: {
        summary: 'Signed ledger-head digest for a date (C7)',
        description: 'Every project ledger head at the end of the UTC date (project keyed by a hash), the SHA-256 digest of the sorted lines, the Ed25519 signature over `scopeflow-heads-v1:<date>:<digest>` and, once published, an RFC 3161 token. Pass ?project=<id> to get that project\'s line. Public; contains hashes only.',
        security: [],
        parameters: [date, {name: 'project', in: 'query', required: false, schema: {type: 'string'}}],
        responses: {200: json({$ref: '#/components/schemas/HeadDigest'}, 'The digest.'), 400: {description: 'Not a date.'}, 404: {description: 'not_published'}, 409: {description: 'The date has not ended yet.'}},
      },
      post: {summary: 'Publish the digest for a date (operator token)', security: operator, parameters: [date], responses: {201: json({$ref: '#/components/schemas/HeadDigest'}, 'The published digest.'), 401: {description: 'Operator token required.'}, 409: {description: 'not_final: the date has not ended yet.'}}},
    },
    '/api/readiness': {
      get: {
        summary: 'Operator readiness report (M30)',
        description: 'Status of every dependency /api/health ignores: signing, database role, mail, inbound, OTP, payments and webhooks, cron runs, timestamps, head digests, AI models, encryption, analytics, proxy and canonical host. Needs the operator token. Never returns secrets.',
        security: operator,
        responses: {200: json({$ref: '#/components/schemas/Readiness'}, 'The report.'), 401: {description: 'Operator token required.'}},
      },
      post: {summary: 'Try every connected service once and say what to fix (operator token)', security: operator, requestBody: {required: true, content: {'application/json': {schema: {type: 'object', additionalProperties: false, properties: {mail_to: {type: 'string', format: 'email', description: 'Sends one test message there'}}}}}}, responses: {200: {description: 'checked, services'}, 400: {description: 'Invalid input.'}, 401: {description: 'Operator token required.'}, 429: {description: 'Too many checks.'}}},
    },
    '/api/analytics': {
      get: {
        summary: 'Activation funnel counts (SF-14)',
        description: 'Signed-in owner: their own counts and opt-out state. Operator token: counts across all accounts. Events carry no client PII.',
        parameters: [{name: 'days', in: 'query', required: false, schema: {type: 'integer', minimum: 1, maximum: 365, default: 30}}],
        responses: {200: {description: 'Funnel counts.'}, 401: {description: 'Sign in.'}},
      },
      patch: {
        summary: 'Opt this account out of (or back into) product analytics',
        requestBody: {required: true, content: {'application/json': {schema: {type: 'object', properties: {opt_out: {type: 'boolean'}}, required: ['opt_out'], additionalProperties: false}}}},
        responses: {200: {description: 'Saved.'}, 400: {description: 'Invalid input.'}, 401: {description: 'Browser session required.'}},
      },
    },
    '/api/oauth/grants': {
      get: {summary: 'Connected apps, one entry per grant (M24)', description: 'Browser session only.', responses: {200: json({type: 'object', properties: {grants: {type: 'array', items: {$ref: '#/components/schemas/OAuthGrant'}}}}, 'Grants.')}},
      delete: {summary: 'Disconnect one grant (?grant=<id>) or every connected app', parameters: [{name: 'grant', in: 'query', required: false, schema: {type: 'string'}}], responses: {200: {description: 'Disconnected.'}, 404: {description: 'Unknown grant.'}}},
    },
  },
  schemas: {
    ProfileInput: accepted(profileSchema),
    LedgerPayloads: {type: 'object', description: 'What payload holds for each kind of POST /api/scopes/{id}/ledger.', properties: Object.fromEntries(OWNER_KINDS.map(k => [k, accepted(payloadSchemas[k])]))},
    TemplateUpdate: accepted(updateTemplateSchema, 'Give a name, content (as Scope) or tags.'),
    HeadDigest: {type: 'object', properties: {date: {type: 'string'}, digest: {type: 'string'}, projects: {type: 'integer'}, heads: {type: 'array', items: {type: 'object', properties: {p: {type: 'string'}, seq: {type: 'integer'}, hash: {type: 'string'}}}}, kid: {type: ['string', 'null']}, signature: {type: ['string', 'null']}, signature_state: {type: 'string', enum: ['valid', 'invalid', 'unsigned']}, tsa: {type: ['string', 'null']}, tsa_token: {type: ['string', 'null'], description: 'Base64 RFC 3161 TimeStampToken over the digest.'}, tsa_gen_time: {type: ['string', 'null']}, published: {type: 'boolean'}}},
    Readiness: {type: 'object', properties: {status: {type: 'string', enum: ['ok', 'warn', 'fail']}, checked: {type: 'string'}, summary: {type: 'object', additionalProperties: {type: 'string', enum: ['ok', 'warn', 'off', 'fail']}}, checks: {type: 'object', additionalProperties: {type: 'object'}}}},
    OAuthGrant: {type: 'object', properties: {id: {type: 'string'}, client_id: {type: 'string'}, name: {type: 'string'}, domain: {type: 'string'}, verified: {type: 'boolean'}, scopes: {type: 'array', items: {type: 'string'}}, created: {type: 'string'}, last_used: {type: ['string', 'null']}}},
    PlatformError: {type: 'object', description: 'Every error reply (M28). `fields` on 400 validation errors; `error_id` on 500.', properties: {error: {type: 'string'}, code: {type: 'string'}, fields: {type: 'object', additionalProperties: {type: 'string'}}, error_id: {type: 'string'}, dependency: {type: 'string'}}},
  },
};
