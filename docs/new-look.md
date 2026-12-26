# The new look, used as five people

The redesign was drawn on a canvas first. Before building it, each screen was walked through as someone with a
real problem, looking for the place where they would get stuck. This is what came out, and what the build does
about it. `Built` names where; anything not built says so.

The five: **Asha**, a kitchen fitter who sends quotes; **Priya**, Asha's client, on a phone, with no account;
**Meera**, planning a wedding with six vendors; **Dev**, about to pay a flat deposit; **Ravi**, whose painter wants
the rest of the money before the work is done.

| ID | Who | Where they get stuck | What the build does |
|---|---|---|---|
| NL-01 | Asha | The new-agreement form never asked for the client's email or phone, though the one-time code needs it | The form asks once, and says why |
| NL-02 | Asha | "Yes, it arrived" and "Do it for free" were one tap on a record that cannot be undone | Each asks once more, in words that name the amount |
| NL-03 | Asha | Today was only drawn full. A first day has nothing; a busy month has forty things | An empty Today that starts something; the five most urgent, then "Show all" |
| NL-04 | Priya | Had to say yes or no to the whole thing; one question about the handles held up everything | Questions and offers, one at a time, before and after the yes |
| NL-05 | Dev, Ravi | "New agreement" assumed you do the work. They are the ones paying | It asks first: "I do the work" or "I'm paying" |
| NL-06 | Meera | "Ask everyone" with 240 guests needs a price back, not only yes or no | A question can ask for a price; the vendor answers with one, and the event adds them up |
| NL-07 | Dev | The landlord holds the power. A link to sign, first, can lose the flat | The check gives a polite message to send first, and the link second |
| NL-08 | Dev | Twenty photos on moving-in day. They lived in one browser, and went with the phone | Many at once; a copy is stored, and the original's fingerprint and an outside time stamp are on the record |
| NL-09 | everyone | Old links in messages and emails must open in either look | The same addresses in both looks |
| NL-10 | everyone | The new look was only drawn in daylight | Light and dark |
| NL-11 | everyone | Colour alone told "you" from "them" | Always with a word or a shape |
| NL-12 | Ravi | Nothing said that he had paid for more than was done | A line that says so, before the next payment |
| NL-13 | Asha | A price split over items by itself can be wrong | The split can be seen and changed before it is sent |
| NL-14 | Dev | Old drafts are cleaned up. A photo record with nobody on the other side is a draft | A project with something kept is never cleaned up as an old draft |
| NL-15 | Meera | The caterer said yes to 1,400 more. Was that the deal now? | No. A settled question becomes a change the other side confirms with one press, and it says so |
| NL-16 | Priya | Typed their name three times on one page | Once |
| NL-17 | Priya | The ready-made answers stood above the main one | The main answer first |
| NL-18 | Asha | A line of help ran out of its box on a laptop | Fixed in both looks |
| NL-19 | Dev | Moving notes to an agreement listed the agreements without their names | Named, with the other person |
| NL-20 | Asha | "New agreement" first asked what to do with an unfinished draft, before anything was chosen | The page opens; the draft is still under "Not sent yet" |
| NL-21 | Asha | A design job that excludes photography called the client "Vendor / Host" | The other side is a vendor, contractor or landlord only when you are the one paying |
| NL-22 | Asha, in Tamil | The next step and the record were in English on an otherwise Tamil page | Said in Hindi and Tamil, in both looks |
| NL-23 | Asha | The draft page offered the ways to start again, right after choosing one | Only on the start page |
| NL-24 | Meera | The wedding was nowhere on Today; it had to be found through You | One line on Today, "What you are planning" |
| NL-25 | Meera | An event vendor and the agreement with them did not know of each other: the plan said "Not sent yet" beside a link already sent, and offered to make another | "Get a yes" joins them when the agreement is written; an older agreement can be picked by hand; one vendor, one agreement |
| NL-26 | Dev | "Full deposit is lost" and "if I am satisfied", as landlords write it, were not noticed | Found, in both looks |
| NL-27 | Dev | Text in Hindi or Tamil was read by rules that know only English, and came out clean | It says it was not read |
| NL-28 | Dev | A page that did not know the title yet opened the editor on the example job | The editor opens what was handed over and asks for the rest |
| NL-29 | Dev, Ravi | The payer's own record said "Payment received" for money they had sent | "Paid ₹1,50,000 on 26 Dec" |
| NL-30 | Everyone | A new form had no line to write the work on; a person could fill it all in and be stopped at Save | It starts with one empty line, in both looks |

NL-16 to NL-30 were found by using the built version in a browser, not on the canvas. All 30 are built.

Not built, though it was on the canvas: sharing an event's cost with family. It needs other people to see the
event, which is a decision about privacy, not a screen.

## For the person who pays

- **Check** (`/check`): their words with the risky parts marked, what to ask for, a polite message first and the
  link second (`lib/check-text.ts`, `app/look/check-page.tsx`).
- **Event** (`/events`): one question to every vendor at once, answered by each on their own page; money out with
  nothing agreed comes first (`app/look/event-page.tsx`). Dates, places and people are the page of the old look.
- **Paid ahead** (both looks): before a payment is recorded, what will have been paid beside what the signed
  schedule asks for by today (`lib/paid-ahead.ts`). It states facts and leaves the choice.
- **The first and the last day** (both looks): "Take it again" puts two photos of the same thing side by side for
  both sides. "What you can show today" says how strong the record is, and that silence is not a yes.
- **If the money does not come back**: three letters, from friendly to formal, that say only what is on the record.

## Two looks

The old look stays, for good, and is what a new visitor gets. The switch is in the footer ("Try the new look",
"Back to the old look"), in the Look menu and on the You page. It changes the arrangement, never an agreement:

- Same accounts, same data, same addresses. `/?project=<id>` opens in either; `&tab=changes|money|record` is the
  new look's own and is ignored by the old one.
- The choice is kept with the account (`theme_style` = `e`), so it follows the owner to another browser. Each
  look remembers its own light or dark.
- A client sees the look of whoever wrote to them (`lib/sender-look.ts`), on the agreement, the payment page and
  the countersigning page. They are never asked to choose.
- One state, two arrangements: `app/workspace/state.tsx` holds what is happening, and `app/look/` or
  `app/workspace/shell.tsx` shows it. The forms are the same components, so a fix in one is a fix in both.

`tests/e2e/new-look.spec.ts` walks the switch, both sides and every page in light and dark; `tests/e2e/payer-side.spec.ts` walks the payer's.

## The record behind it

Photos, screenshots, questions and answers are entries in a second signed chain of the same agreement
(`docs/record-format.md`, "Kept, asked and answered"). It can start before there is a yes, which is when most of
what people later argue about happens. How strong an entry is, is said in plain words: you kept it; they opened
the link after you showed it; they said it is right; they said it is not.
