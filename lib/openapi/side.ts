import type {OpenApiFragment} from './types';

// The side record (lib/side-record.ts): photos and messages kept, questions and answers, around an agreement.
const security = [{bearerAuth: []}];
const errors = {'400': {description: 'Invalid input'}, '401': {description: 'Missing, expired, or revoked API token'}, '404': {description: 'Not found in this account'}, '409': {description: 'Conflicts with what is on the record now (settled, overtaken, archived)'}, '429': {description: 'Too many requests'}};
const id = {name: 'id', in: 'path', required: true, schema: {type: 'string'}};
const sha = {type: 'string', pattern: '^[a-f0-9]{64}$'};

export const fragment: OpenApiFragment = {
  paths: {
    '/api/scopes/{id}/side': {
      parameters: [id],
      get: {operationId: 'getSideRecord', summary: 'What was kept (photos, messages, notes) and the questions with their answers, with the state of its seals.', security, responses: {'200': {description: 'items, points, count, head, state'}, ...errors}},
      post: {operationId: 'addToSideRecord', summary: 'Keep something, ask a question or answer one. Append-only. The same request_id is recorded once.', security, requestBody: {required: true, content: {'application/json': {schema: {$ref: '#/components/schemas/SideEntryInput'}}}}, responses: {'200': {description: 'Already recorded'}, '201': {description: 'seq, hash, side'}, ...errors}},
    },
    '/api/scopes/{id}/side/files/{fid}': {
      parameters: [id, {name: 'fid', in: 'path', required: true, schema: {type: 'string', pattern: '^[a-f0-9]{32}$'}}],
      get: {operationId: 'getSideFile', summary: 'The stored copy of one kept photo or PDF.', security, responses: {'200': {description: 'The file', content: {'image/jpeg': {schema: {type: 'string', format: 'binary'}}}}, ...errors}},
    },
    '/api/side-files': {
      post: {operationId: 'uploadSideFile', summary: 'Send one JPEG, PNG, WebP or PDF (up to 4 MB) for a project. Keep it with a “kept” entry within a day, or it is deleted.', security,
        parameters: [{name: 'project', in: 'query', required: true, schema: {type: 'string'}}, {name: 'name', in: 'query', required: true, schema: {type: 'string', maxLength: 160}}],
        requestBody: {required: true, content: {'application/octet-stream': {schema: {type: 'string', format: 'binary'}}}},
        responses: {'201': {description: 'file: id, name, mime, size, copy_sha256'}, '413': {description: 'Too large'}, '415': {description: 'Not a picture or a PDF'}, ...errors}},
    },
    '/api/side-ask': {
      get: {operationId: 'getAskedQuestions', summary: 'The questions of several agreements at once (an event).', security, parameters: [{name: 'projects', in: 'query', required: true, schema: {type: 'string'}, description: 'Project ids, separated by commas'}], responses: {'200': {description: 'agreements'}, ...errors}},
      post: {operationId: 'askSeveral', summary: 'Ask the same question on several agreements; each gets its own entry and answer.', security, requestBody: {required: true, content: {'application/json': {schema: {type: 'object', required: ['projects', 'group', 'question'], properties: {projects: {type: 'array', items: {type: 'string'}}, group: {type: 'string', pattern: '^[a-f0-9]{16}$'}, question: {$ref: '#/components/schemas/SidePoint'}}}}}}, responses: {'201': {description: 'asked: one line per project, with seq or error'}, ...errors}},
    },
  },
  schemas: {
    SideFile: {type: 'object', additionalProperties: false, required: ['id', 'name', 'mime', 'size', 'sha256', 'copy_sha256'], properties: {id: {type: 'string'}, name: {type: 'string'}, mime: {enum: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']}, size: {type: 'integer'}, sha256: {...sha, description: 'SHA-256 of the original on your own device'}, copy_sha256: {...sha, description: 'SHA-256 of the copy you uploaded'}}},
    SidePoint: {type: 'object', additionalProperties: false, required: ['topic', 'text'], properties: {topic: {type: 'string', maxLength: 120}, text: {type: 'string', maxLength: 2000}, amount_is: {enum: ['extra', 'total']}, amount: {type: 'number'}, wants_price: {type: 'boolean'}, options: {type: 'array', maxItems: 4, items: {type: 'string', maxLength: 200}, description: 'Answers you can live with. Picking one word for word settles the question.'}, name: {type: 'string'}}},
    SideEntryInput: {type: 'object', additionalProperties: false, required: ['kind', 'payload'], properties: {
      kind: {enum: ['kept', 'shown', 'file_removed', 'point', 'point_reply']}, request_id: {type: 'string', pattern: '^[A-Za-z0-9_-]{8,120}$'},
      payload: {type: 'object', description: 'kept: title, what (photo, message, document, note), note, said_by, happened, files (SideFile[]), visible, again_of (optional: the seq of an earlier photo of the same thing). shown: ref_seq. file_removed: ref_seq, file_id, copy_sha256. point: SidePoint. point_reply: ref_seq, to_seq (the words you answer), reply (agree, offer, no), text, amount.'}}},
  },
};
