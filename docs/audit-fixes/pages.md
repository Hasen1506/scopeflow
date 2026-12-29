# Audit of 29 December 2026: pages

Pure tests are in `tests/property/audit-dec29-pages.test.mjs` (P), server tests in `tests/ws-audit-dec29-pages.mjs` (S). Every test named below starts with its audit ID, and all 40 pure tests fail on the old code (some only because they call a function that did not exist). Tests marked "source" read the code, because the behavior sits inside a React page and there is no browser on the machine this was written on. No migration was needed. No existing PDF of a document that printed correctly changed by a byte (the golden files are untouched).

The new Hindi and Tamil sentences were written by the assistant; **no native speaker has read them yet**.

| ID | What | Verdict | Proof |
|---|---|---|---|
| PDF-01 | The audit report never loads the fonts, so a fresh server prints Indian scripts as "?" | Fixed | S "PDF-01: the downloaded audit report…", P "PDF-01…" |
| PDF-01 | It never says that something was printed as "?" | Fixed | S "PDF-01: a title no font has…" |
| PDF-02 | The Section 63 certificate, invoice, credit note and receipt voucher print "?" without a note | Fixed. The writer itself now knows when it drew a "?", so the note appears exactly then. These papers have no verify link, so their note points to the project instead | P "PDF-02…" |
| PDF-04 | A long word can be cut inside a letter (emoji, conjuncts, vowel signs) | Fixed | P "PDF-04…" |
| PDF-05 | Combining marks no font has are printed as "?" and not told | Fixed. Also: characters that draw nothing (joiners, direction marks, the invisible half of "™️") were printed as "?"; they are left out now | P "PDF-05…" |
| PDF-06 | Text is placed left to right only | Left open: a feature. Arabic, Hebrew and Urdu have no font in the app, so they print "?" with the note. Recommended: leave until someone needs such a document | - |
| UX-01 | A payment still being confirmed was shown as cancelled | Fixed by the payments area; there was no test, so one was added | P "UX-01…" |
| UX-02 | A slow project A replaces project B opened after it | Fixed | P "UX-02: a slow project…" |
| UX-02 | The same for re-reading the open project and "Refresh decision" | Fixed | same |
| UX-02 | A refused save (newer version elsewhere) whose follow-up read fails is never reported | Fixed: the refusal is shown | typecheck and review only, no test |
| UX-02 | After a link is replaced, a failed re-read leaves the question open, and pressing again replaces the link again | Fixed: the question closes and the new link shows as soon as it is replaced. The page kept the old link too, and would have copied it | P "UX-02: once a link…", "UX-02, UX-03…" (source) |
| UX-03 | The error of the link question shows behind it | Fixed: inside it | P "UX-02, UX-03…" (source) |
| UX-04 | The event page writes to the account when it opens | Not a bug in itself: it finishes the owner's own "Get a yes". But a failed write kept the whole page from opening: fixed, it is tried again next time | P "UX-04: a plan opens…" (source) |
| UX-04 | "Ask everyone" asks the first 20 and says done | Fixed: everyone chosen is asked, 20 per call | P "UX-04: everyone chosen…" |
| UX-04 | Answers in another currency are left out of the sum | Fixed: one sum per currency | same |
| UX-05 | A save asked for during another save is dropped (Ctrl+S, and the autosave of later typing) | Fixed: it runs right after | P "UX-05: a save asked for…" |
| UX-05 | Choosing a mode wipes unsaved wording | Fixed | P "UX-05: a new mode…" (source) |
| UX-05 | Leaving within 2 seconds loses the edit | Fixed: it is saved on leaving, and the browser asks first when it cannot be saved | same (source) |
| UX-06 | The whole file is read before type and size are checked | Fixed | P "UX-06: what cannot be kept…" |
| UX-06 | A photo that cannot be drawn, or is still too big, is sent as the original with its place data | Fixed: never sent as it is. It is drawn once more smaller, or refused and named. **A photo format the browser cannot open (HEIC on some) is now refused instead of sent**; HEIC was refused before as well | P "UX-06: a photo…" |
| UX-07 | "500 (50%)" is read as 50050, "10 + 5" as 105 | Fixed: the form says it is not a number | P "UX-07…" |
| UX-07 | Only five currency words are understood | Fixed: every currency the app has, in front or behind. "Rp 500.000" is refused, since it could be read two ways | same |
| UX-08 | The pay block adds a script per press, never clears a failed one, and says nothing when the window is closed or the card declined | Fixed: one shared piece of code with the review page, which already did it right | P "UX-08…" |
| UX-09 | Enter in a tick box or radio closes the line | Fixed | P "UX-09: Enter…" |
| UX-09 | A refused save with fewer problems than the last does not lead to the problem | Fixed | P "UX-09: each refused…" (source) |
| UX-09 | Escape in the currency list closes the whole line | Fixed in the rule; the real key press needs a browser | P "UX-09: Enter…" |
| UX-10 | Days one off between midnight and 05:30 in India: write page, Today, project, letters, client's side record, editor, change desk | Fixed, all seven | P "UX-10: a day…", "UX-10: no page…" |
| UX-10 | The same in places the audit did not list: all dates of the new look, points, kept items, proof, plans, interest calculator, private records and their letters | Fixed | same |
| UX-11 | "Get a yes" compares the phone's clock with the server's | Fixed: the server's clock is used | P "UX-11…" |
| UX-12 | Two drafts that differ only in tax, dates, milestones and so on count as one | Fixed | P "UX-12: a draft…" |
| UX-12 | A full browser store is swallowed and the draft is lost; the 13th draft pushes out the oldest | Fixed: the draft stays on screen and the reason is said | P "UX-12: a thirteenth…" |
| UX-13 | The address of a download is taken back at once (project export, private record, events) | Fixed, one shared helper | P "UX-13…" |
| UX-14 | `project.tsx`: an answer with words and an amount shows only the words in the history | Fixed. Nothing else found on those lines | P "UX-14: a point…" (source) |
| UX-14 | `you-page.tsx`: a failed read of the payment accounts hides the whole page; two equal ways to pay share a key | Fixed | P "UX-14: what fails…" (source) |
| UX-14 | `start.tsx`: the page closes before "park this draft" has worked | Fixed | P "UX-12: a thirteenth…" (source); browser test `new-look.spec.ts` "a new agreement starts…" |
| UX-14 | `plan-page.tsx`: where the day is typed last, the first digit already saves the date | Fixed: saved when typing stops | no test: needs a browser |
| UX-14 | `plan-page.tsx`: two quick dates, and one is lost (found while fixing) | Fixed | P "UX-14: two quick changes…" |
| UX-14 | `client-preview-modal.tsx`: the deposit in the WhatsApp message is rounded to whole units; a deposit of 0 hid the first milestone | Fixed | P "UX-14: the message for WhatsApp…" (source) |
| UX-14 | `brand-settings.tsx`: the note about the owner's colour is worked out for a look no client gets | Fixed: Etched dark, or the new look when the owner uses it | P "UX-14: the note…" |
| UX-14 | `review.tsx`: one more listener per lost connection, never removed | Fixed | P "UX-14: what fails…" (source) |
| UX-14 | `state.tsx`: a draft the server refuses is sent again every 10 seconds for ever | Fixed: only when waiting can help | P "UX-14: a failed draft save…" |
| UX-14 | `advisor-chat.tsx`: says "Applied" when it was not, loses the question when there is no answer, a late answer returns after clearing, and what was attached on one page is still "linked" on the next | Fixed | no test beyond A11Y-01: needs a browser |
| UX-14 | `plans/upgrade.tsx`: a failed read leaves cards with no button and no reason | Fixed | P "UX-14: what fails…" (source) |
| UX-14 | `share-client.tsx`: an unhandled failure after "Copy link" | Fixed | same (source) |
| UX-14 | `check-saved-copy.tsx`: a photo that cannot be read says nothing | Fixed | same (source) |
| UX-14 | `lib/time.ts`: a broken timestamp crashes the page or PDF | Fixed: "not recorded" | P "UX-14: a broken timestamp…" |
| UX-14 | `lib/private-storage.ts`: two keys stay after sign-out | Fixed | P "UX-14: signing out…" |
| I18N-01 | A client's page tells the browser it is in English | Fixed. The Hindi and Tamil type sizes now also apply there, so **look at a Hindi and a Tamil client page once** | P "I18N-01…" |
| I18N-02 | English in: new look's e-mail note, "Example scope", sign-out, header labels (both looks), names of the looks, names of currencies in the plan, client preview, advisor | Fixed in Hindi and Tamil | P "I18N-02…", `work-words` and `look-strings` tests |
| I18N-02 | `look/today.tsx` "Review link" | Not a bug: the finished sentence "Review link copied to clipboard." is translated on its way out | `work-words` "every notice…" |
| I18N-02 | `look/plan-page.tsx` price line | Not a bug: every word of it comes from the translated strings | `event-plan` "every word…" |
| I18N-02 | 26 files show pop-ups past the translation | Fixed: all go through it, and those of translated pages have their words. Seven notices of the workspace had none and got them | P "I18N-02: every pop-up…" |
| I18N-02 | Old footer | Fixed | P "I18N-02: the footer…" |
| I18N-02 | 11 owner and public pages with no translation at all | Left open: a feature, not a slip. Owner's choice. Recommended order: settings, plans, templates, help | - |
| I18N-03 | The owner's side has only English, Hindi and Tamil, and no right-to-left | Left open: a feature. Recommended: add a language when a paying user asks | - |
| A11Y-01 | Advisor: `aria-modal` and focus trap | Not a bug: it is not a modal box. It stands beside the editor, which must stay usable to apply an answer; a trap would lock people out of it | - |
| A11Y-01 | Advisor: focus is lost when it closes; Escape meant for a box in front closes it too | Fixed | P "A11Y-01…" (source) |
| A11Y-01 | Advisor: tabs without arrow keys or panels | Fixed: they choose who answers, so they are pressed or not pressed (`aria-pressed`), which needs neither | same |
| A11Y-01 | Advisor: speed button without `aria-pressed` | Not a bug: its name says the state ("Fast", "Deep"); adding a pressed state to that would say it twice | - |
| A11Y-02 | Printing the new look shows its bars and tabs, and night colours | Fixed | P "A11Y-02…" (styles); a printed page needs a browser |
| A11Y-03 | 1.23:1 on the front page of the new look by night | Fixed, although nothing shows it today | P "A11Y-03…" |
| A11Y-05 | Note numbers are read as part of the quoted words | Fixed | P "A11Y-05…" (source) |
| A11Y-05 | `write-page.tsx`: the currency label belongs to nothing | Fixed | same (source) |
| A11Y-05 | `write-page.tsx:223` has only an `aria-label` | Not a bug: that is a complete name | - |
| A11Y-05 | No error page | Fixed: `app/error.tsx` and `app/global-error.tsx` say what happened and offer to try again | same |
| A11Y-05 | No `loading.tsx` | Not a bug: each page shows its own placeholder, and a general one would answer "found" for pages that do not exist | - |
| SPD-01 | The figures panel is loaded with the workspace and the money page | Fixed: fetched when opened | P "SPD-01…" (source), bundle test |
| SPD-01 | The chart library | Not a bug: only the event pages use it, and they are fetched on their own | - |
| SPD-01 | The client's logo has no width | Not a bug: its height is fixed, so nothing below it moves; its width is not known until it loads | - |

## Existing tests changed

- `ws-09-mounts` (H4) and `work-words` ("every notice…") read `project-actions.ts` and `template-actions.ts` too, because code moved there to keep `state.tsx` under its size limit. `work-words` also covers the preview and the advisor.
