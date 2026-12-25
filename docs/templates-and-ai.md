# Templates library and AI drafting

- **Starter templates** (`lib/templates.ts`): brand identity, website, content package, mobile app, monthly SEO
  retainer, video production, website copywriting, strategy workshop. Applying one stages it in the editor,
  where everything is editable.
- **Your templates**: "Save this draft as a template" (`POST /api/templates`), update a template you started
  from (`PUT /api/templates/<id>`), delete (`DELETE`). Private to the owner, up to 50, deleted with the account.
  Built-ins are read-only (409 `builtin`): save an edited copy instead. `GET /api/templates` lists both.
- **From a chat** (`lib/from-chat.ts`): reads a pasted WhatsApp export, email or notes in the browser, with no AI and no
  request. Every value keeps the message it came from; what nobody wrote stays empty and is named.
- **AI drafting** (`POST /api/draft {"brief": "...", "currency": "INR"}`, or `"kind": "chat"` for a conversation of up to
  12,000 characters): sends the text to OpenAI, Anthropic or Google
  with ContractLock's scope shape, coerces the reply into valid content (ids assigned by the server), runs the
  clarity linter and returns an **unsaved** draft. Off unless `OPENAI_API_KEY`,
  `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` is set (see `docs/DEPLOY.md` for the order and the models). Without a key the
  endpoint answers 503 `ai_disabled` and the editor shows the control disabled with that explanation.
- The privacy notice now says exactly when a brief is sent to an AI provider.
