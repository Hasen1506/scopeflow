import type {AppLang as Lang} from './core';
export type {Lang};

export interface AppStrings {
  nav: {
    projects: string;
    templates: string;
    tools: string;
    /** In the order of TOOLS and ACCOUNT in app/ui.tsx. */
    toolLinks: Array<{title: string; hint: string}>;
    accountLinks: Array<{title: string; hint: string}>;
    vault: string;
    account: string;
    signedInAs: string;
    signIn: string;
    signOut: string;
    signingOut: string;
    menu: string;
    look: string;
    light: string;
    dark: string;
    system: string;
    /** One line for each look in lib/theme.ts THEMES. */
    lookNames: {a: string; b: string; c: string; d: string; e: string};
    lookHints: {a: string; b: string; c: string; d: string; e: string};
  };
  chat: {
    typeIt: string; pasteIt: string; startTitle: string; startBody: string; button: string;
    label: string; placeholder: string; onDevice: string; who: string; nothing: string; agreed: string;
    rows: {client: string; work: string; price: string; deposit: string; due: string; revisions: string; excluded: string};
    later: string; laterNote: string; missing: string; open: string; readAi: string; readingAi: string; ready: string; readyAi: string;
  };
  landing: {
    heroPre: string;
    heroEm: string;
    tagline: string;
    clientLabel: string;
    workLabel: string;
    priceLabel: string;
    currencyLabel: string;
    sheetLabel: string;
    exampleClient: string;
    exampleWork: string;
    exampleItem: string;
    exampleDone: string;
    ctaPrimarySignedOut: string;
    ctaPrimarySignedIn: string;
    ctaCheckQuote: string;
    fineNoAccount: string;
    howTitle: string;
    howLead: string;
    /** Six entries, in order: sent, approved, deposit, change, delivery, final payment. {client} is the client's name. */
    record: Array<{title: string; body: string}>;
    recordTotal: string;
    recordNote: string;
    recordCheck: string;
    askTitle: string;
    ask: Array<{q: string; a: string}>;
    moreTitle: string;
    /** In the order of LINKS in app/landing.tsx. */
    more: Array<{title: string; body: string}>;
    ctaEndPre: string;
    ctaEndEm: string;
  };
  hub: {
    titlePre: string;
    titleEm: string;
    subtitle: string;
    kindLabel: string;
    quoteLabel: string;
    quotePlaceholder: string;
    hintLocal: string;
    hintAi: string;
    uploadPhoto: string;
    photoAdded: string;
    remove: string;
    readAi: string;
    readingAi: string;
    tryExample: string;
    watchTitle: string;
    foundOne: string;
    foundMany: string;
    inQuote: string;
    addAll: string;
    dealTitle: string;
    titleLabel: string;
    totalLabel: string;
    advanceLabel: string;
    dateLabel: string;
    more: string;
    yourNameLabel: string;
    utrLabel: string;
    filesTitle: string;
    filesNote: string;
    attach: string;
    sheetTitle: string;
    getLink: string;
    getLinkSignedOut: string;
    signInInstead: string;
    saving: string;
    fullEditor: string;
    messageInstead: string;
    messageNote: string;
    messageLang: string;
    openWa: string;
    copy: string;
    copied: string;
    keepPrivate: string;
    savedPrivate: string;
    needTitle: string;
    needParty: string;
    needTotal: string;
    needOther: string;
    readyTitle: string;
    readyBody: string;
    linkLabel: string;
    copyLink: string;
    openProject: string;
    another: string;
  };
  vault: {
    titlePre: string;
    titleEm: string;
    subtitle: string;
    scanNewQuote: string;
    newDealVault: string;
    privateVaultsStat: string;
    sealedRecordsStat: string;
    yourDealVaults: string;
    editDetails: string;
    doneEditing: string;
    chainVerified: string;
    chainTampered: string;
    reverify: string;
    tabTimeline: string;
    tabAddProof: string;
    tabDisputes: string;
    proofProgressLabel: string;
    proofStates: {
      vault_only: string;
      link_sent: string;
      whatsapp_sent: string;
      confirmed: string;
      unresponsive: string;
    };
    proofHints: {
      vault_only: string;
      link_sent: string;
      whatsapp_sent: string;
      confirmed: string;
      unresponsive: string;
    };
    markConfirmedBtn: string;
    markNoReplyBtn: string;
    fallbackWaNow: string;
    addProofHeading: string;
    addProofSub: string;
    sealBtn: string;
    attachBtn: string;
    disputeHeading: string;
    copyNotice: string;
    sendWa: string;
    exportDossier: string;
    recordVoiceBtn: string;
    stopVoiceBtn: string;
    proofCodeToggle: string;
    emptyTitle: string;
    emptyBody: string;
  };
  events: {
    titlePre: string;
    titleEm: string;
    subtitle: string;
    newMainEvent: string;
    addSubEvent: string;
    addVendor: string;
    downloadCsv: string;
    tabVendors: string;
    tabContacts: string;
    buildLinkBtn: string;
    waFallbackBtn: string;
    saveVaultBtn: string;
    copyRecapBtn: string;
    statusDraft: string;
    statusSent: string;
    statusConfirmed: string;
    statusDisputed: string;
  };
  editor: {
    quickFillBtn: string;
    newScopeBtn: string;
    fullWidthEdit: string;
    splitView: string;
    fullSheet: string;
    liveSheet: string;
    lockedSheet: string;
    todaySheet: string;
    testReviewLink: string;
    printPdf: string;
    tryBannerBold: string;
    tryBannerBody: string;
    /** Shown while the server cannot sign, so no client can approve. */
    pausedBold: string;
    pausedBody: string;
    backOverview: string;
  };
}

const EN: AppStrings = {
  nav: {
    projects: 'Projects',
    templates: 'Templates',
    tools: 'Tools',
    toolLinks: [
      {title: 'Check a quote', hint: 'See what a quote leaves out before you pay'},
      {title: 'Check rental terms', hint: 'Deposit, painting and notice clauses'},
      {title: 'Private notes', hint: 'Photos, recordings and receipts on this device'},
      {title: 'Plan an event', hint: 'Every vendor, what you agreed and paid'},
      {title: 'Late-payment interest', hint: 'What a buyer owes under India’s MSMED Act'},
      {title: 'Check a record', hint: 'Confirm that a receipt is genuine'},
    ],
    accountLinks: [
      {title: 'Settings', hint: 'Business details, branding, defaults, data'},
      {title: 'Connect', hint: 'ChatGPT, Claude, MCP and API'},
      {title: 'Plans', hint: 'What each plan includes and costs'},
    ],
    vault: 'Vault',
    account: 'Account',
    signedInAs: 'Signed in as',
    signIn: 'Sign in',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    menu: 'Menu',
    look: 'Look',
    light: 'Light',
    dark: 'Dark',
    system: 'Device',
    lookNames: {a: 'Etched', b: 'Original', c: 'Plain', d: 'Ledger', e: 'New look'},
    lookHints: {a: 'Engraved lines, cream on blue', b: 'Serif headings, cream and blue', c: 'No serifs, rounded and roomy', d: 'Square and close, like an account book', e: 'Whose turn it is, first. Its own layout'},
  },
  chat: {
    typeIt: 'Type it', pasteIt: 'Paste a chat', startTitle: 'Start a scope', startBody: 'You have probably agreed most of it already. Paste the conversation, or answer a few questions.', button: 'Start from a chat',
    label: 'Your WhatsApp chat, email or notes', placeholder: 'Priya: We need a logo and a 5 page website for our cafe\nMe: ₹50,000 in all, half in advance. Two rounds of changes\nPriya: Ok, done. We open on 20 March', onDevice: 'Read on this device. What you paste is not sent anywhere.', who: 'Who is the client?', nothing: 'No work or price found yet. Paste the part where you discussed them, or write it in your own words.', agreed: 'agreed',
    rows: {client: 'Client’s name', work: 'Work', price: 'Price', deposit: 'Advance', due: 'Delivery date', revisions: 'Rounds of changes', excluded: 'What is not included'},
    later: 'Asked for after the price was agreed', laterNote: 'Written down as not included. Once this is agreed you can price it as a change.', missing: 'Not in the chat:', open: 'Open the draft', readAi: 'Read it with AI ({provider})', readingAi: 'Reading…',
    ready: 'Filled in from your chat. Check each line, then save to get the link.', readyAi: 'Filled in by AI from your chat. Check every line, the price above all, then save to get the link.',
  },
  landing: {
    heroPre: 'Agree it in writing',
    heroEm: 'before the money moves.',
    tagline: 'Write what you will do and for how much. Your client approves it from a link, with no account.',
    clientLabel: 'Who is it for?',
    workLabel: 'What will you do?',
    priceLabel: 'Price',
    currencyLabel: 'Currency',
    sheetLabel: 'Your agreement so far',
    exampleClient: 'Kaveri Foods',
    exampleWork: 'Packaging refresh',
    exampleItem: 'Six label designs',
    exampleDone: 'Print-ready files are handed over',
    ctaPrimarySignedOut: 'Write an agreement',
    ctaPrimarySignedIn: 'Open my workspace',
    ctaCheckQuote: 'Check a quote you received',
    fineNoAccount: 'Free. No account until you send it.',
    howTitle: 'How it works',
    howLead: 'One agreement, from the link to the last payment. Everything that happens is added to the same record.',
    record: [
      {title: 'You send a private link', body: 'By email, WhatsApp or however you already talk.'},
      {title: '{client} approves it', body: 'On their phone, in a few minutes. They can ask for changes first.'},
      {title: 'The deposit arrives', body: 'They pay you directly. You both see it on the record.'},
      {title: 'They ask for something extra', body: 'You price it, they approve it, and the total changes for both of you.'},
      {title: 'You deliver', body: 'They accept it, or say what is missing.'},
      {title: 'The final payment arrives', body: 'Nothing is left to argue about.'},
    ],
    recordTotal: 'Agreed and paid',
    recordNote: 'Every entry is signed and tied to the one before it, so a changed or missing entry shows.',
    recordCheck: 'Check a record',
    askTitle: 'Before you start',
    ask: [
      {q: 'Does my client need an account?', a: 'No. They open the link, read it and decide. You need a free account to send it, so that the answer comes back to you.'},
      {q: 'What does it cost?', a: 'Nothing while ContractLock is in early access. Reviewing an agreement will stay free for clients.'},
      {q: 'Is it a contract?', a: 'It is a signed record of what you both agreed, who approved it and when. Some agreements need a stamp or a lawyer; this does not replace either.'},
      {q: 'What if they won’t open a link?', a: 'Send the same terms as a message and keep the reply with your private notes. It is weaker than a signed record, and better than nothing.'},
    ],
    moreTitle: 'Other tools',
    more: [
      {title: 'Check a quote', body: 'See what is missing and send back the terms you want.'},
      {title: 'Check rental terms', body: 'Deposit, painting and notice clauses, and the rules in your state.'},
      {title: 'Plan an event', body: 'Every vendor, what you agreed and what you paid.'},
      {title: 'Start from a template', body: 'Drafts for studios, contractors, retainers and weddings.'},
      {title: 'Work out late-payment interest', body: 'What a buyer owes a small business under the MSMED Act.'},
      {title: 'Check a record', body: 'Confirm that a receipt is genuine and unchanged.'},
    ],
    ctaEndPre: 'Put the next one',
    ctaEndEm: 'in writing.',
  },
  hub: {
    titlePre: 'Check a deal',
    titleEm: 'before you pay',
    subtitle: 'Paste the quote you were given. See what is missing, add the terms you want and send it to be agreed.',
    kindLabel: 'What kind of deal is it?',
    quoteLabel: 'The quote or message you were given',
    quotePlaceholder: 'Paste it here',
    hintLocal: 'The check runs on this device. Nothing you paste leaves it.',
    hintAi: 'The check runs on this device. “Read with AI” sends the text and photo to our AI provider.',
    uploadPhoto: 'Add a photo',
    photoAdded: 'Photo added',
    remove: 'Remove',
    readAi: 'Read with AI',
    readingAi: 'Reading…',
    tryExample: 'Try an example',
    watchTitle: 'Terms worth adding',
    foundOne: '1 of these is a problem in your quote',
    foundMany: '{n} of these are problems in your quote',
    inQuote: 'In your quote',
    addAll: 'Add all',
    dealTitle: 'The deal',
    titleLabel: 'What is it for?',
    totalLabel: 'Total',
    advanceLabel: 'Advance %',
    dateLabel: 'Date',
    more: 'Your name, a payment already made, or files',
    yourNameLabel: 'Your name',
    utrLabel: 'Payment reference (UTR)',
    filesTitle: 'Photos, recordings and receipts',
    filesNote: 'Kept in this browser only. Clearing the browser deletes them.',
    attach: 'Attach files',
    sheetTitle: 'The agreement',
    getLink: 'Get the link to send',
    getLinkSignedOut: 'Create a free account to get the link',
    signInInstead: 'Sign in',
    saving: 'Saving…',
    fullEditor: 'Open in the full editor',
    messageInstead: 'Send it as a message instead',
    messageNote: 'Weaker than an approved agreement. Ask them to reply “Confirmed” and keep a screenshot.',
    messageLang: 'Message language',
    openWa: 'Open WhatsApp',
    copy: 'Copy message',
    copied: 'Copied',
    keepPrivate: 'Only keep a private note',
    savedPrivate: 'Saved in the Vault on this device.',
    needTitle: 'Say what the deal is for (at least 3 letters).',
    needParty: 'Enter their name.',
    needTotal: 'Enter the total you agreed.',
    needOther: 'One of the details is not valid yet:',
    readyTitle: 'Ready to send',
    readyBody: '{who} opens this link, reads the agreement and approves it or asks for changes. They don’t need an account.',
    linkLabel: 'Link to send',
    copyLink: 'Copy link',
    openProject: 'Open the project',
    another: 'Check another deal',
  },
  vault: {
    titlePre: 'Your own notes',
    titleEm: 'on every deal',
    subtitle: 'Keep photos, recordings, payment references and replies for deals that have no signed agreement. Everything stays in this browser: export a copy if it matters, because clearing the browser deletes it.',
    scanNewQuote: 'Check a quote',
    newDealVault: 'Add a deal',
    privateVaultsStat: 'Deals',
    sealedRecordsStat: 'Records',
    yourDealVaults: 'Your Saved Deals',
    editDetails: 'Edit details',
    doneEditing: 'Done editing',
    chainVerified: 'Check codes match',
    chainTampered: 'Check code mismatch',
    reverify: 'Check again',
    tabTimeline: 'Timeline',
    tabAddProof: '+ Add Proof',
    tabDisputes: 'Follow up',
    proofProgressLabel: 'Status',
    proofStates: {
      vault_only: 'Saved privately',
      link_sent: 'Review link sent',
      whatsapp_sent: 'Waiting for reply',
      confirmed: 'Marked agreed',
      unresponsive: 'No reply',
    },
    proofHints: {
      vault_only: 'Saved for you only. Nothing has been sent.',
      link_sent: 'Waiting for them to tap Approve. If they ignore the link, switch to WhatsApp fallback below.',
      whatsapp_sent: 'Waiting for their “Confirmed” reply. When it comes, mark it agreed and add a screenshot.',
      confirmed: 'You marked this as agreed. Keep their reply here too: this note alone doesn’t show what they said.',
      unresponsive: 'They haven’t confirmed. The follow-up messages below go from friendly to formal.',
    },
    markConfirmedBtn: 'Mark agreed',
    markNoReplyBtn: 'No reply: follow up',
    fallbackWaNow: 'Send on WhatsApp',
    addProofHeading: 'Add a photo, recording or payment',
    addProofSub: 'Files stay in this browser on this device.',
    sealBtn: 'Save to timeline',
    attachBtn: 'Attach files',
    disputeHeading: 'Follow-up messages',
    copyNotice: 'Copy message',
    sendWa: 'Send via WhatsApp',
    exportDossier: 'Export this record',
    recordVoiceBtn: 'Record voice note',
    stopVoiceBtn: 'Stop',
    proofCodeToggle: 'Check code',
    emptyTitle: 'Nothing saved yet',
    emptyBody: 'Add a deal to keep its photos, messages and payment references together. For work with a client, write an agreement instead: both sides agree to it and the record is signed.',
  },
  events: {
    titlePre: 'One place for',
    titleEm: 'every event and vendor.',
    subtitle: 'Keep what you agreed, what you paid and who to call. Send each vendor their terms to confirm.',
    newMainEvent: 'New Event',
    addSubEvent: 'Add sub-event',
    addVendor: 'Add vendor',
    downloadCsv: 'Export CSV',
    tabVendors: 'Vendors & Proof',
    tabContacts: 'Phone Directory',
    buildLinkBtn: '1-Tap Link',
    waFallbackBtn: 'WhatsApp',
    saveVaultBtn: 'Save to Vault',
    copyRecapBtn: 'Copy SMS/Text',
    statusDraft: 'Not sent yet',
    statusSent: 'Waiting for reply',
    statusConfirmed: 'Agreed by both',
    statusDisputed: 'Issue flagged',
  },
  editor: {
    quickFillBtn: 'Quick start',
    newScopeBtn: 'New scope',
    fullWidthEdit: 'Full-width edit',
    splitView: 'Split view',
    fullSheet: 'Full sheet',
    liveSheet: 'Live agreement sheet',
    lockedSheet: 'The locked sheet',
    todaySheet: 'What your client sees',
    testReviewLink: 'Test review link',
    printPdf: 'Print / PDF',
    tryBannerBold: 'Trying ContractLock without an account.',
    pausedBold: 'Clients can’t approve anything right now.',
    pausedBody: 'ContractLock can’t sign new records at the moment, so an approval would be refused. Your drafts are safe. Please wait before sending a link.',
    tryBannerBody: 'Your draft stays in this tab until you create one.',
    backOverview: 'Back to overview',
  },
};

const TA: AppStrings = {
  nav: {
    projects: 'திட்டங்கள்',
    templates: 'மாதிரிகள்',
    tools: 'கருவிகள்',
    toolLinks: [
      {title: 'விலைமதிப்பைச் சரிபார்', hint: 'பணம் தரும் முன் அதில் என்ன விடுபட்டுள்ளது எனப் பாருங்கள்'},
      {title: 'வாடகை விதிமுறைகள்', hint: 'முன்பணம், பெயின்ட், முன்னறிவிப்பு விதிகள்'},
      {title: 'தனிப்பட்ட குறிப்புகள்', hint: 'இந்தச் சாதனத்தில் படங்கள், பதிவுகள், ரசீதுகள்'},
      {title: 'நிகழ்வைத் திட்டமிடு', hint: 'ஒவ்வொரு விற்பனையாளரும், ஒப்புக்கொண்டதும் தந்ததும்'},
      {title: 'தாமதக் கட்டண வட்டி', hint: 'MSMED சட்டப்படி வாங்குபவர் தர வேண்டியது'},
      {title: 'பதிவைச் சரிபார்', hint: 'ரசீது உண்மையானதா என உறுதிசெய்யுங்கள்'},
    ],
    accountLinks: [
      {title: 'அமைப்புகள்', hint: 'வணிக விவரம், முத்திரை, இயல்புகள், தரவு'},
      {title: 'இணைப்புகள்', hint: 'ChatGPT, Claude, MCP மற்றும் API'},
      {title: 'கட்டணத் திட்டங்கள்', hint: 'ஒவ்வொன்றிலும் என்ன உள்ளது, விலை என்ன'},
    ],
    vault: 'பெட்டகம்',
    account: 'கணக்கு',
    signedInAs: 'உள்நுழைந்தவர்',
    signIn: 'உள்நுழை',
    signOut: 'வெளியேறு',
    signingOut: 'வெளியேறு…',
    menu: 'பட்டியல்',
    look: 'தோற்றம்',
    light: 'வெளிச்சம்',
    dark: 'இருள்',
    system: 'சாதனம்',
    lookNames: {a: 'செதுக்கியது', b: 'முதல் தோற்றம்', c: 'எளியது', d: 'கணக்கேடு', e: 'புதிய தோற்றம்'},
    lookHints: {a: 'அடர் நீலத்தில் கிரீம் எழுத்து', b: 'கிரீம் தாளில் நீல எழுத்து', c: 'எளிமை, வட்ட மூலைகள், இடைவெளி', d: 'கணக்குப் புத்தகம் போல் நெருக்கமான வரிகள்', e: 'யாருடைய முறை என்பது முதலில்'},
  },
  chat: {
    typeIt: 'தட்டச்சு செய்', pasteIt: 'உரையாடலை ஒட்டு', startTitle: 'ஒப்பந்தத்தைத் தொடங்கு', startBody: 'பெரும்பாலானவற்றை ஏற்கெனவே பேசி முடித்திருப்பீர்கள். உரையாடலை ஒட்டுங்கள், அல்லது சில கேள்விகளுக்குப் பதிலளியுங்கள்.', button: 'உரையாடலிலிருந்து தொடங்கு',
    label: 'உங்கள் WhatsApp உரையாடல், மின்னஞ்சல் அல்லது குறிப்புகள்', placeholder: 'Priya: We need a logo and a 5 page website for our cafe\nMe: ₹50,000 in all, half in advance. Two rounds of changes\nPriya: Ok, done. We open on 20 March', onDevice: 'இந்தச் சாதனத்திலேயே படிக்கப்படுகிறது. நீங்கள் ஒட்டுவது எங்கும் அனுப்பப்படாது.', who: 'வாடிக்கையாளர் யார்?', nothing: 'வேலையோ விலையோ இன்னும் கிடைக்கவில்லை. அவற்றைப் பேசிய பகுதியை ஒட்டுங்கள், அல்லது உங்கள் சொற்களில் எழுதுங்கள்.', agreed: 'ஒப்புக்கொள்ளப்பட்டது',
    rows: {client: 'வாடிக்கையாளர் பெயர்', work: 'வேலை', price: 'விலை', deposit: 'முன்பணம்', due: 'ஒப்படைக்கும் தேதி', revisions: 'மாற்றச் சுற்றுகள்', excluded: 'சேராதவை'},
    later: 'விலை ஒப்புக்கொண்ட பின் கேட்டவை', laterNote: 'சேராதவை என எழுதப்படும். இது ஒப்புக்கொள்ளப்பட்ட பின் மாற்றமாக விலை சொல்லலாம்.', missing: 'உரையாடலில் இல்லாதவை:', open: 'வரைவைத் திற', readAi: 'AI மூலம் படி ({provider})', readingAi: 'படிக்கிறது…',
    ready: 'உங்கள் உரையாடலிலிருந்து நிரப்பப்பட்டது. ஒவ்வொரு வரியையும் சரிபார்த்து, சேமித்தால் இணைப்பு கிடைக்கும்.', readyAi: 'உங்கள் உரையாடலிலிருந்து AI நிரப்பியது. ஒவ்வொரு வரியையும், முக்கியமாக விலையை, சரிபார்த்துச் சேமியுங்கள்.',
  },
  landing: {
    heroPre: 'எழுத்தில் ஒப்புக்கொள்ளுங்கள்,',
    heroEm: 'பணம் கைமாறும் முன்.',
    tagline: 'என்ன வேலை, எவ்வளவு என்று எழுதுங்கள். வாடிக்கையாளர் ஒரு இணைப்பில், கணக்கு இல்லாமலேயே ஒப்புக்கொள்வார்.',
    clientLabel: 'யாருக்காக?',
    workLabel: 'என்ன வேலை செய்வீர்கள்?',
    priceLabel: 'விலை',
    currencyLabel: 'நாணயம்',
    sheetLabel: 'உங்கள் ஒப்பந்தம் இதுவரை',
    exampleClient: 'காவேரி ஃபுட்ஸ்',
    exampleWork: 'பேக்கேஜிங் புதுப்பிப்பு',
    exampleItem: 'ஆறு லேபிள் வடிவமைப்புகள்',
    exampleDone: 'அச்சுக்குத் தயாரான கோப்புகள் ஒப்படைக்கப்பட்டன',
    ctaPrimarySignedOut: 'ஒப்பந்தம் எழுதுங்கள்',
    ctaPrimarySignedIn: 'என் பணியிடம்',
    ctaCheckQuote: 'வந்த கோட்டைச் சரிபார்',
    fineNoAccount: 'இலவசம். அனுப்பும் வரை கணக்கு தேவையில்லை.',
    howTitle: 'எப்படிச் செயல்படுகிறது',
    howLead: 'இணைப்பிலிருந்து கடைசிப் பணம் வரை ஒரே ஒப்பந்தம். நடப்பதெல்லாம் அதே பதிவில் சேரும்.',
    record: [
      {title: 'நீங்கள் தனிப்பட்ட இணைப்பை அனுப்புகிறீர்கள்', body: 'மின்னஞ்சல், வாட்ஸ்அப் அல்லது நீங்கள் வழக்கமாகப் பேசும் வழியில்.'},
      {title: '{client} ஒப்புக்கொள்கிறார்கள்', body: 'தொலைபேசியில், சில நிமிடங்களில். முதலில் மாற்றமும் கேட்கலாம்.'},
      {title: 'முன்பணம் வருகிறது', body: 'அவர்கள் உங்களுக்கு நேரடியாகச் செலுத்துகிறார்கள். இருவரும் பதிவில் பார்க்கலாம்.'},
      {title: 'அவர்கள் கூடுதலாக ஒன்று கேட்கிறார்கள்', body: 'நீங்கள் விலை சொல்கிறீர்கள், அவர்கள் ஒப்புக்கொள்கிறார்கள்; மொத்தம் இருவருக்கும் மாறும்.'},
      {title: 'நீங்கள் ஒப்படைக்கிறீர்கள்', body: 'அவர்கள் ஏற்கிறார்கள், அல்லது விடுபட்டதைச் சொல்கிறார்கள்.'},
      {title: 'கடைசிப் பணம் வருகிறது', body: 'வாதிட எதுவும் மீதமில்லை.'},
    ],
    recordTotal: 'ஒப்புக்கொண்டது, செலுத்தப்பட்டது',
    recordNote: 'ஒவ்வொரு பதிவும் கையொப்பமிடப்பட்டு முந்தையதோடு இணைக்கப்படுகிறது; மாற்றினாலோ நீக்கினாலோ தெரியும்.',
    recordCheck: 'பதிவைச் சரிபார்',
    askTitle: 'தொடங்கும் முன்',
    ask: [
      {q: 'வாடிக்கையாளருக்குக் கணக்கு தேவையா?', a: 'இல்லை. இணைப்பைத் திறந்து, படித்து, முடிவு செய்வார்கள். பதில் உங்களுக்கு வர, அனுப்ப உங்களுக்கு ஒரு இலவச கணக்கு தேவை.'},
      {q: 'எவ்வளவு செலவாகும்?', a: 'ContractLock ஆரம்ப அணுகலில் இருக்கும் வரை எதுவும் இல்லை. வாடிக்கையாளர்கள் ஒப்பந்தத்தைப் பார்ப்பது எப்போதும் இலவசம்.'},
      {q: 'இது சட்ட ஒப்பந்தமா?', a: 'இருவரும் என்ன ஒப்புக்கொண்டீர்கள், யார், எப்போது என்பதற்கான கையொப்பமிட்ட பதிவு இது. சில ஒப்பந்தங்களுக்கு முத்திரைத் தாளோ வழக்கறிஞரோ தேவை; இது அவற்றுக்கு மாற்று அல்ல.'},
      {q: 'அவர்கள் இணைப்பைத் திறக்காவிட்டால்?', a: 'அதே விதிமுறைகளைச் செய்தியாக அனுப்பி, பதிலை உங்கள் தனிப்பட்ட குறிப்புகளில் வையுங்கள். இது கையொப்பமிட்ட பதிவை விட வலுக்குறைந்தது, ஆனால் எதுவும் இல்லாததை விட நல்லது.'},
    ],
    moreTitle: 'மற்ற கருவிகள்',
    more: [
      {title: 'கோட்டைச் சரிபார்', body: 'விடுபட்டதைப் பார்த்து, நீங்கள் விரும்பும் விதிமுறைகளை அனுப்புங்கள்.'},
      {title: 'வாடகை விதிகளைச் சரிபார்', body: 'முன்பணம், பெயிண்டிங், நோட்டீஸ், உங்கள் மாநில விதிகள்.'},
      {title: 'நிகழ்வைத் திட்டமிடு', body: 'எல்லா வெண்டர்களும், ஒப்புக்கொண்டதும், கொடுத்த பணமும்.'},
      {title: 'வார்ப்புருவில் தொடங்கு', body: 'ஸ்டுடியோ, ஒப்பந்ததாரர், மாதாந்திர வேலை, திருமணத்துக்கான வரைவுகள்.'},
      {title: 'தாமத வட்டியைக் கணக்கிடு', body: 'MSMED சட்டப்படி சிறு தொழிலுக்கு வாங்குபவர் தர வேண்டியது.'},
      {title: 'பதிவைச் சரிபார்', body: 'ரசீது உண்மையானதா, மாறாததா என்று உறுதி செய்யுங்கள்.'},
    ],
    ctaEndPre: 'அடுத்த ஒப்பந்தத்தை',
    ctaEndEm: 'எழுத்தில் வையுங்கள்.',
  },
  hub: {
    titlePre: 'ஒப்பந்தத்தைச் சரிபாருங்கள்,',
    titleEm: 'பணம் கொடுக்கும் முன்',
    subtitle: 'உங்களுக்கு வந்த கோட்டை ஒட்டுங்கள். என்ன விடுபட்டது என்று பார்த்து, வேண்டிய விதிகளைச் சேர்த்து, ஒப்புதலுக்கு அனுப்புங்கள்.',
    kindLabel: 'இது எந்த வகை ஒப்பந்தம்?',
    quoteLabel: 'உங்களுக்கு வந்த கோட் அல்லது செய்தி',
    quotePlaceholder: 'இங்கே ஒட்டவும்',
    hintLocal: 'சரிபார்ப்பு இந்தச் சாதனத்திலேயே நடக்கிறது. நீங்கள் ஒட்டுவது வெளியே செல்லாது.',
    hintAi: 'சரிபார்ப்பு இந்தச் சாதனத்திலேயே நடக்கிறது. “AI மூலம் படி” உரையையும் படத்தையும் எங்கள் AI சேவைக்கு அனுப்பும்.',
    uploadPhoto: 'படம் சேர்',
    photoAdded: 'படம் சேர்ந்தது',
    remove: 'நீக்கு',
    readAi: 'AI மூலம் படி',
    readingAi: 'படிக்கிறது…',
    tryExample: 'ஓர் உதாரணம் பார்க்க',
    watchTitle: 'சேர்க்க வேண்டிய விதிகள்',
    foundOne: 'இவற்றில் 1 சிக்கல் உங்கள் கோட்டில் உள்ளது',
    foundMany: 'இவற்றில் {n} சிக்கல்கள் உங்கள் கோட்டில் உள்ளன',
    inQuote: 'உங்கள் கோட்டில்',
    addAll: 'அனைத்தையும் சேர்',
    dealTitle: 'ஒப்பந்தம்',
    titleLabel: 'இது எதற்காக?',
    totalLabel: 'மொத்தத் தொகை',
    advanceLabel: 'முன்பணம் %',
    dateLabel: 'தேதி',
    more: 'உங்கள் பெயர், ஏற்கெனவே செலுத்தியது அல்லது கோப்புகள்',
    yourNameLabel: 'உங்கள் பெயர்',
    utrLabel: 'பணம் செலுத்திய குறிப்பு (UTR)',
    filesTitle: 'படங்கள், பதிவுகள், ரசீதுகள்',
    filesNote: 'இந்த உலாவியில் மட்டும் இருக்கும். உலாவியை அழித்தால் இவையும் அழியும்.',
    attach: 'கோப்பு சேர்',
    sheetTitle: 'ஒப்பந்தம்',
    getLink: 'அனுப்ப வேண்டிய இணைப்பைப் பெறுக',
    getLinkSignedOut: 'இணைப்பைப் பெற இலவசக் கணக்கு தொடங்குக',
    signInInstead: 'உள்நுழை',
    saving: 'சேமிக்கிறது…',
    fullEditor: 'முழு எடிட்டரில் திற',
    messageInstead: 'இணைப்புக்குப் பதில் செய்தியாக அனுப்பு',
    messageNote: 'ஒப்புதல் பெற்ற ஒப்பந்தத்தை விட வலு குறைவு. “Confirmed” என்று பதிலளிக்கக் கேட்டு, திரைப்பிடிப்பை வைத்திருங்கள்.',
    messageLang: 'செய்தி மொழி',
    openWa: 'வாட்ஸ்அப்பைத் திற',
    copy: 'செய்தியை நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது',
    keepPrivate: 'தனிப்பட்ட குறிப்பாக மட்டும் வை',
    savedPrivate: 'இந்தச் சாதனத்தின் பெட்டகத்தில் சேமிக்கப்பட்டது.',
    needTitle: 'ஒப்பந்தம் எதற்காக என்று எழுதுங்கள் (குறைந்தது 3 எழுத்து).',
    needParty: 'அவர்களின் பெயரை எழுதுங்கள்.',
    needTotal: 'ஒப்புக்கொண்ட மொத்தத் தொகையை எழுதுங்கள்.',
    needOther: 'ஒரு விவரம் இன்னும் சரியாக இல்லை:',
    readyTitle: 'அனுப்பத் தயார்',
    readyBody: '{who} இந்த இணைப்பைத் திறந்து, ஒப்பந்தத்தைப் படித்து, ஒப்புதல் தருவார் அல்லது மாற்றம் கேட்பார். அவர்களுக்குக் கணக்கு தேவையில்லை.',
    linkLabel: 'அனுப்ப வேண்டிய இணைப்பு',
    copyLink: 'இணைப்பை நகலெடு',
    openProject: 'திட்டத்தைத் திற',
    another: 'வேறு ஒப்பந்தத்தைச் சரிபார்',
  },
  vault: {
    titlePre: 'ஒவ்வொரு ஒப்பந்தத்துக்கும்',
    titleEm: 'உங்கள் சொந்தக் குறிப்புகள்',
    subtitle: 'கையொப்பமிட்ட ஒப்பந்தம் இல்லாதவற்றின் புகைப்படம், பதிவு, பண விவரங்களை இங்கே வையுங்கள். எல்லாம் இந்த உலாவியில் மட்டுமே இருக்கும்; உலாவியை அழித்தால் அழியும், எனவே ஒரு நகலை ஏற்றுமதி செய்யுங்கள்.',
    scanNewQuote: 'புதிய ஒப்பந்தம்',
    newDealVault: 'புதிய பெட்டகம்',
    privateVaultsStat: 'ஒப்பந்தங்கள்',
    sealedRecordsStat: 'பதிவுகள்',
    yourDealVaults: 'உங்கள் சேமித்த ஒப்பந்தங்கள்',
    editDetails: 'விவரங்களைத் திருத்து',
    doneEditing: 'முடிந்தது',
    chainVerified: 'குறியீடுகள் பொருந்துகின்றன',
    chainTampered: 'மாற்றம் கண்டறியப்பட்டது',
    reverify: 'மறுசரிபார்ப்பு',
    tabTimeline: 'காலவரிசை',
    tabAddProof: '+ ஆதாரம் சேர்',
    tabDisputes: 'தொடர் செய்தி',
    proofProgressLabel: 'நிலை',
    proofStates: {
      vault_only: 'தனிப்பட்ட சேமிப்பு',
      link_sent: 'இணைப்பு அனுப்பப்பட்டது',
      whatsapp_sent: 'பதிலுக்குக் காத்திருக்கிறது',
      confirmed: 'ஒப்புக்கொண்டதாகக் குறித்தது',
      unresponsive: 'பதில் இல்லை · புகார் நிலை',
    },
    proofHints: {
      vault_only: 'தற்போது உங்களுக்கு மட்டும் தெரியும். தயாரானதும் 1-தட்டல் இணைப்பு அல்லது வாட்ஸ்அப் அனுப்பவும்.',
      link_sent: 'அவர்கள் ஒப்புதல் அளிக்கக் காத்திருக்கிறது. திறக்கவில்லை என்றால் வாட்ஸ்அப் மாற்று வழியைப் பயன்படுத்துங்கள்.',
      whatsapp_sent: 'அவர்களின் “Confirmed” பதிலுக்குக் காத்திருக்கிறது. பதில் வந்ததும் குறிக்கவும் அல்லது அழைப்புப் பதிவைச் சேர்க்கவும்.',
      confirmed: 'இருதரப்பும் ஒப்புக்கொண்டனர்! புகைப்படம், வீடியோ, அழைப்புப் பதிவு & UTR இங்கே சேமித்து வையுங்கள்.',
      unresponsive: 'அவர்கள் உறுதிப்படுத்தவில்லை. உங்கள் ஆதார வரிசை பாதுகாப்பாக உள்ளது — புகார் (5) தாவலைத் திறக்கவும்.',
    },
    markConfirmedBtn: 'ஒப்புக்கொண்டதாகக் குறி',
    markNoReplyBtn: 'பதில் இல்லை → புகார்',
    fallbackWaNow: 'வாட்ஸ்அப் மாற்று வழி',
    addProofHeading: 'புகைப்படம், வீடியோ, அழைப்புப் பதிவு அல்லது UTR சேர்க்கவும்',
    addProofSub: 'கோப்புகள் உங்கள் சாதனத்தில் எப்போது வேண்டுமானாலும் பார்க்க/கேட்கும் வகையில் தனிப்பட்டதாகச் சேமிக்கப்படும்.',
    sealBtn: 'காலவரிசையில் சேமி',
    attachBtn: 'கோப்புகளைச் சேர்',
    disputeHeading: 'தொடர் செய்திகள்',
    copyNotice: 'செய்தியை நகலெடு',
    sendWa: 'வாட்ஸ்அப்பில் அனுப்பு',
    exportDossier: 'இந்தப் பதிவை ஏற்றுமதி செய்',
    recordVoiceBtn: 'குரல் குறிப்பு பதிவு',
    stopVoiceBtn: 'நிறுத்து',
    proofCodeToggle: 'சரிபார்ப்புக் குறியீடு',
    emptyTitle: 'இன்னும் எதுவும் சேமிக்கவில்லை',
    emptyBody: 'புகைப்படங்கள், செய்திகள், பண விவரங்களை ஒன்றாக வைக்க ஒரு ஒப்பந்தத்தைச் சேருங்கள். வாடிக்கையாளர் வேலைக்கு ஒப்பந்தமே எழுதுங்கள்: இருவரும் ஒப்புக்கொள்வர், பதிவு கையொப்பமிடப்படும்.',
  },
  events: {
    titlePre: 'அனைத்து துணை நிகழ்வுகள் &',
    titleEm: 'வெண்டர்களுக்கும் ஒரே மையம்.',
    subtitle: 'திருமணம், வீட்டுப் புதுப்பிப்பு அல்லது பல நாள் நிகழ்வுகள் — ஒவ்வொரு வெண்டருக்கும் 1-தட்டல் இணைப்பு, தமிழ்/இந்தி/ஆங்கில வாட்ஸ்அப் & தனிப்பட்ட பெட்டக காப்பு.',
    newMainEvent: 'புதிய நிகழ்வு',
    addSubEvent: 'துணை நிகழ்வு சேர்',
    addVendor: 'வெண்டர் சேர்',
    downloadCsv: 'CSV பதிவிறக்கு',
    tabVendors: 'வெண்டர்கள் & ஆதாரம்',
    tabContacts: 'தொலைபேசிப் பட்டியல்',
    buildLinkBtn: '1-தட்டல் இணைப்பு',
    waFallbackBtn: 'வாட்ஸ்அப்',
    saveVaultBtn: 'பெட்டகத்தில் சேமி',
    copyRecapBtn: 'SMS/உரை நகலெடு',
    statusDraft: 'அனுப்பப்படவில்லை',
    statusSent: 'பதிலுக்குக் காத்திருக்கிறது',
    statusConfirmed: 'இருவரும் ஒப்புக்கொண்டனர்',
    statusDisputed: 'சிக்கல் உள்ளது',
  },
  editor: {
    quickFillBtn: 'விரைவுத் தொடக்கம்',
    newScopeBtn: 'புதிய ஒப்பந்தம்',
    fullWidthEdit: 'முழுத் திரை',
    splitView: 'இரு பகுதி',
    fullSheet: 'முழு தாள்',
    liveSheet: 'நேரடி ஒப்பந்தத் தாள்',
    lockedSheet: 'பூட்டப்பட்ட தாள்',
    todaySheet: 'உங்கள் வாடிக்கையாளர் பார்ப்பது',
    testReviewLink: 'இணைப்பு முன்னோட்டம்',
    printPdf: 'அச்சு / PDF',
    tryBannerBold: 'கணக்கு இல்லாமல் பயன்படுத்துகிறீர்கள்.',
    pausedBold: 'இப்போது வாடிக்கையாளர்கள் ஒப்புதல் அளிக்க முடியாது.',
    pausedBody: 'புதிய பதிவுகளில் கையொப்பமிட ContractLock-ஆல் இப்போது முடியவில்லை, எனவே ஒப்புதல் ஏற்கப்படாது. உங்கள் வரைவுகள் பாதுகாப்பாக உள்ளன. இணைப்பை அனுப்பும் முன் சிறிது காத்திருங்கள்.',
    tryBannerBody: 'உங்கள் வரைவு இந்த உலாவியில் மட்டுமே இருக்கும். சேமித்து அனுப்ப இலவச கணக்கு உருவாக்கவும்.',
    backOverview: 'முகப்புக்குத் திரும்பு',
  },
};

const HI: AppStrings = {
  nav: {
    projects: 'प्रोजेक्ट्स',
    templates: 'टेम्पलेट्स',
    tools: 'टूल्स',
    toolLinks: [
      {title: 'कोटेशन जांचें', hint: 'पैसे देने से पहले देखें कि उसमें क्या छूटा है'},
      {title: 'किराये की शर्तें जांचें', hint: 'जमा राशि, पेंटिंग और नोटिस की शर्तें'},
      {title: 'निजी नोट्स', hint: 'इस डिवाइस पर फ़ोटो, रिकॉर्डिंग और रसीदें'},
      {title: 'इवेंट की योजना', hint: 'हर वेंडर, क्या तय हुआ और कितना दिया'},
      {title: 'देर से भुगतान का ब्याज', hint: 'MSMED कानून के तहत खरीदार पर कितना बनता है'},
      {title: 'रिकॉर्ड जांचें', hint: 'पक्का करें कि रसीद असली है'},
    ],
    accountLinks: [
      {title: 'सेटिंग्स', hint: 'बिज़नेस की जानकारी, ब्रांड, डिफ़ॉल्ट, डेटा'},
      {title: 'कनेक्ट', hint: 'ChatGPT, Claude, MCP और API'},
      {title: 'प्लान', hint: 'हर प्लान में क्या है और कीमत'},
    ],
    vault: 'वॉल्ट',
    account: 'खाता',
    signedInAs: 'साइन इन किया है',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    signingOut: 'साइन आउट…',
    menu: 'मेनू',
    look: 'रूप',
    light: 'हल्का',
    dark: 'गहरा',
    system: 'डिवाइस',
    lookNames: {a: 'नक्काशी', b: 'पहला रूप', c: 'सादा', d: 'बहीखाता', e: 'नया रूप'},
    lookHints: {a: 'गहरे नीले पर क्रीम अक्षर', b: 'क्रीम कागज़ पर नीले अक्षर', c: 'सादा, गोल कोने, खुली जगह', d: 'बही-खाते जैसी पास-पास पंक्तियां', e: 'सबसे पहले, अब किसकी बारी है'},
  },
  chat: {
    typeIt: 'खुद लिखें', pasteIt: 'चैट पेस्ट करें', startTitle: 'एग्रीमेंट शुरू करें', startBody: 'ज़्यादातर बातें आप पहले ही तय कर चुके होंगे। बातचीत पेस्ट करें, या कुछ सवालों के जवाब दें।', button: 'चैट से शुरू करें',
    label: 'आपकी WhatsApp चैट, ईमेल या नोट्स', placeholder: 'Priya: We need a logo and a 5 page website for our cafe\nMe: ₹50,000 in all, half in advance. Two rounds of changes\nPriya: Ok, done. We open on 20 March', onDevice: 'इसी डिवाइस पर पढ़ा जाता है। आप जो पेस्ट करते हैं वह कहीं नहीं भेजा जाता।', who: 'क्लाइंट कौन है?', nothing: 'अभी काम या कीमत नहीं मिली। जहां इन पर बात हुई वह हिस्सा पेस्ट करें, या अपने शब्दों में लिखें।', agreed: 'तय',
    rows: {client: 'क्लाइंट का नाम', work: 'काम', price: 'कीमत', deposit: 'एडवांस', due: 'डिलीवरी की तारीख', revisions: 'बदलाव के राउंड', excluded: 'क्या शामिल नहीं है'},
    later: 'कीमत तय होने के बाद मांगा गया', laterNote: 'इसे “शामिल नहीं” में लिखा जाएगा। एग्रीमेंट मंज़ूर होने के बाद आप इसकी कीमत बदलाव के रूप में बता सकते हैं।', missing: 'चैट में नहीं मिला:', open: 'ड्राफ़्ट खोलें', readAi: 'AI से पढ़ें ({provider})', readingAi: 'पढ़ रहा है…',
    ready: 'आपकी चैट से भरा गया। हर पंक्ति जांचें, फिर लिंक पाने के लिए सेव करें।', readyAi: 'AI ने आपकी चैट से भरा है। हर पंक्ति, खासकर कीमत, जांचें, फिर लिंक पाने के लिए सेव करें।',
  },
  landing: {
    heroPre: 'लिखकर तय करें,',
    heroEm: 'पैसे देने से पहले।',
    tagline: 'लिखें कि क्या काम होगा और कितने में। क्लाइंट एक लिंक से, बिना अकाउंट के मंज़ूरी देता है।',
    clientLabel: 'किसके लिए?',
    workLabel: 'आप क्या काम करेंगे?',
    priceLabel: 'कीमत',
    currencyLabel: 'मुद्रा',
    sheetLabel: 'अब तक का आपका एग्रीमेंट',
    exampleClient: 'कावेरी फ़ूड्स',
    exampleWork: 'नई पैकेजिंग डिज़ाइन',
    exampleItem: 'छह लेबल डिज़ाइन',
    exampleDone: 'प्रिंट के लिए तैयार फ़ाइलें सौंप दी गईं',
    ctaPrimarySignedOut: 'एग्रीमेंट लिखें',
    ctaPrimarySignedIn: 'मेरा वर्कस्पेस खोलें',
    ctaCheckQuote: 'मिला हुआ कोट जांचें',
    fineNoAccount: 'मुफ़्त। भेजने तक अकाउंट नहीं चाहिए।',
    howTitle: 'यह कैसे काम करता है',
    howLead: 'लिंक से आख़िरी भुगतान तक एक ही एग्रीमेंट। जो भी होता है, उसी रिकॉर्ड में जुड़ता है।',
    record: [
      {title: 'आप निजी लिंक भेजते हैं', body: 'ईमेल, व्हाट्सएप या जैसे भी आप बात करते हैं।'},
      {title: '{client} की मंज़ूरी मिलती है', body: 'अपने फ़ोन पर, कुछ मिनटों में। पहले बदलाव भी मांग सकते हैं।'},
      {title: 'एडवांस आता है', body: 'वे सीधे आपको भुगतान करते हैं। दोनों को रिकॉर्ड में दिखता है।'},
      {title: 'वे कुछ अतिरिक्त मांगते हैं', body: 'आप कीमत बताते हैं, वे मंज़ूरी देते हैं, और कुल रकम दोनों के लिए बदल जाती है।'},
      {title: 'आप काम सौंपते हैं', body: 'वे स्वीकार करते हैं, या बताते हैं कि क्या बाकी है।'},
      {title: 'आख़िरी भुगतान आता है', body: 'बहस के लिए कुछ नहीं बचता।'},
    ],
    recordTotal: 'तय हुआ और चुकाया गया',
    recordNote: 'हर एंट्री हस्ताक्षरित है और पिछली से जुड़ी है, इसलिए कोई उसे बदले या हटाए तो पता चल जाता है।',
    recordCheck: 'रिकॉर्ड जांचें',
    askTitle: 'शुरू करने से पहले',
    ask: [
      {q: 'क्या क्लाइंट को अकाउंट चाहिए?', a: 'नहीं। वे लिंक खोलकर पढ़ते हैं और फ़ैसला देते हैं। भेजने के लिए आपको मुफ़्त अकाउंट चाहिए, ताकि जवाब आप तक पहुंचे।'},
      {q: 'इसकी कीमत क्या है?', a: 'जब तक ContractLock अर्ली एक्सेस में है, कुछ नहीं। क्लाइंट के लिए एग्रीमेंट देखना हमेशा मुफ़्त रहेगा।'},
      {q: 'क्या यह कानूनी अनुबंध है?', a: 'यह इस बात का हस्ताक्षरित रिकॉर्ड है कि दोनों ने क्या तय किया, किसने मंज़ूरी दी और कब। कुछ समझौतों में स्टाम्प या वकील ज़रूरी है; यह उनकी जगह नहीं लेता।'},
      {q: 'अगर वे लिंक न खोलें?', a: 'वही शर्तें मैसेज में भेजें और जवाब अपने निजी नोट्स में रखें। यह हस्ताक्षरित रिकॉर्ड से कमज़ोर है, पर कुछ न होने से बेहतर है।'},
    ],
    moreTitle: 'दूसरे टूल',
    more: [
      {title: 'कोट जांचें', body: 'देखें क्या छूटा है और अपनी शर्तें वापस भेजें।'},
      {title: 'किराये की शर्तें जांचें', body: 'डिपॉज़िट, पेंटिंग, नोटिस और आपके राज्य के नियम।'},
      {title: 'इवेंट की योजना बनाएं', body: 'हर वेंडर, क्या तय हुआ और कितना दिया।'},
      {title: 'टेम्पलेट से शुरू करें', body: 'स्टूडियो, ठेकेदार, मासिक काम और शादी के लिए ड्राफ़्ट।'},
      {title: 'देरी का ब्याज निकालें', body: 'MSMED कानून में छोटे कारोबार को खरीदार का बकाया।'},
      {title: 'रिकॉर्ड जांचें', body: 'पक्का करें कि रसीद असली है और बदली नहीं गई।'},
    ],
    ctaEndPre: 'अगला सौदा',
    ctaEndEm: 'लिखकर करें।',
  },
  hub: {
    titlePre: 'सौदा जांचें,',
    titleEm: 'पैसे देने से पहले',
    subtitle: 'मिला हुआ कोट पेस्ट करें। देखें क्या छूटा है, ज़रूरी शर्तें जोड़ें और मंज़ूरी के लिए भेजें।',
    kindLabel: 'यह किस तरह का सौदा है?',
    quoteLabel: 'आपको मिला कोट या मैसेज',
    quotePlaceholder: 'यहाँ पेस्ट करें',
    hintLocal: 'जांच इसी डिवाइस पर होती है। आप जो पेस्ट करते हैं, वह बाहर नहीं जाता।',
    hintAi: 'जांच इसी डिवाइस पर होती है। “AI से पढ़ें” टेक्स्ट और फ़ोटो हमारी AI सेवा को भेजता है।',
    uploadPhoto: 'फ़ोटो जोड़ें',
    photoAdded: 'फ़ोटो जुड़ गई',
    remove: 'हटाएं',
    readAi: 'AI से पढ़ें',
    readingAi: 'पढ़ रहे हैं…',
    tryExample: 'एक उदाहरण देखें',
    watchTitle: 'जोड़ने लायक शर्तें',
    foundOne: 'इनमें से 1 दिक्कत आपके कोट में है',
    foundMany: 'इनमें से {n} दिक्कतें आपके कोट में हैं',
    inQuote: 'आपके कोट में',
    addAll: 'सभी जोड़ें',
    dealTitle: 'सौदा',
    titleLabel: 'यह किस बारे में है?',
    totalLabel: 'कुल राशि',
    advanceLabel: 'एडवांस %',
    dateLabel: 'तारीख़',
    more: 'आपका नाम, पहले किया पेमेंट या फ़ाइलें',
    yourNameLabel: 'आपका नाम',
    utrLabel: 'पेमेंट रेफ़रेंस (UTR)',
    filesTitle: 'फ़ोटो, रिकॉर्डिंग और रसीदें',
    filesNote: 'सिर्फ़ इसी ब्राउज़र में रहती हैं। ब्राउज़र डेटा मिटाने पर मिट जाएंगी।',
    attach: 'फ़ाइलें जोड़ें',
    sheetTitle: 'एग्रीमेंट',
    getLink: 'भेजने का लिंक पाएं',
    getLinkSignedOut: 'लिंक पाने के लिए मुफ़्त अकाउंट बनाएं',
    signInInstead: 'साइन इन',
    saving: 'सेव हो रहा है…',
    fullEditor: 'पूरे एडिटर में खोलें',
    messageInstead: 'लिंक की जगह मैसेज भेजें',
    messageNote: 'मंज़ूर एग्रीमेंट से कमज़ोर है। “Confirmed” जवाब मांगें और स्क्रीनशॉट रखें।',
    messageLang: 'मैसेज की भाषा',
    openWa: 'व्हाट्सएप खोलें',
    copy: 'मैसेज कॉपी करें',
    copied: 'कॉपी हो गया',
    keepPrivate: 'सिर्फ़ निजी नोट रखें',
    savedPrivate: 'इस डिवाइस के वॉल्ट में सेव हो गया।',
    needTitle: 'लिखें कि सौदा किस बारे में है (कम से कम 3 अक्षर)।',
    needParty: 'उनका नाम लिखें।',
    needTotal: 'तय हुई कुल राशि लिखें।',
    needOther: 'एक विवरण अभी सही नहीं है:',
    readyTitle: 'भेजने के लिए तैयार',
    readyBody: '{who} यह लिंक खोलकर एग्रीमेंट पढ़ेंगे और मंज़ूर करेंगे या बदलाव मांगेंगे। उन्हें अकाउंट नहीं चाहिए।',
    linkLabel: 'भेजने का लिंक',
    copyLink: 'लिंक कॉपी करें',
    openProject: 'प्रोजेक्ट खोलें',
    another: 'दूसरा सौदा जांचें',
  },
  vault: {
    titlePre: 'हर सौदे पर',
    titleEm: 'आपके अपने नोट्स',
    subtitle: 'जिन सौदों का हस्ताक्षरित एग्रीमेंट नहीं है, उनकी फ़ोटो, रिकॉर्डिंग और पेमेंट रेफ़रेंस यहाँ रखें। सब कुछ सिर्फ़ इस ब्राउज़र में रहता है; ब्राउज़र डेटा मिटाने पर मिट जाएगा, इसलिए एक कॉपी एक्सपोर्ट करें।',
    scanNewQuote: 'नया सौदा सुरक्षित करें',
    newDealVault: 'नया वॉल्ट',
    privateVaultsStat: 'सौदे',
    sealedRecordsStat: 'रिकॉर्ड',
    yourDealVaults: 'आपके सेव किए गए सौदे',
    editDetails: 'विवरण एडिट करें',
    doneEditing: 'एडिट पूरा',
    chainVerified: 'कोड मेल खाते हैं',
    chainTampered: 'बदलाव पाया गया',
    reverify: 'फिर से जांचें',
    tabTimeline: 'टाइमलाइन',
    tabAddProof: '+ सबूत जोड़ें',
    tabDisputes: 'फ़ॉलो-अप',
    proofProgressLabel: 'स्टेटस',
    proofStates: {
      vault_only: 'प्राइवेट सेव किया गया',
      link_sent: 'रिव्यू लिंक भेजा गया',
      whatsapp_sent: 'जवाब का इंतज़ार',
      confirmed: 'सहमत मार्क किया',
      unresponsive: 'कोई जवाब नहीं · विवाद जारी',
    },
    proofHints: {
      vault_only: 'यह रिकॉर्ड अभी सिर्फ़ आपके पास है। तैयार होने पर 1-टैप लिंक या व्हाट्सएप रीकैप भेजें।',
      link_sent: 'उनके Approve करने का इंतज़ार है। लिंक न खोलें तो नीचे से व्हाट्सएप फ़ॉलबैक भेजें।',
      whatsapp_sent: 'उनके “Confirmed” रिप्लाई का इंतज़ार है। जवाब मिलते ही सहमति मार्क करें या कॉल रिकॉर्डिंग/स्क्रीनशॉट जोड़ें।',
      confirmed: 'दोनों पक्ष सहमत हैं! फ़ोटो, वीडियो, कॉल रिकॉर्डिंग और UTR यहाँ सुरक्षित रखें।',
      unresponsive: 'उन्होंने कन्फ़र्म नहीं किया। आपकी टाइमलाइन सुरक्षित है — विवाद (5) टैब से अगला कदम चुनें।',
    },
    markConfirmedBtn: 'सहमति मार्क करें',
    markNoReplyBtn: 'जवाब नहीं → विवाद',
    fallbackWaNow: 'व्हाट्सएप फ़ॉलबैक',
    addProofHeading: 'फ़ोटो, वीडियो, कॉल रिकॉर्डिंग या UTR जोड़ें',
    addProofSub: 'फ़ाइलें आपके डिवाइस पर कभी भी देखने या सुनने के लिए प्राइवेट सेव होती हैं।',
    sealBtn: 'टाइमलाइन में सेव करें',
    attachBtn: 'फ़ाइलें जोड़ें',
    disputeHeading: 'फ़ॉलो-अप मैसेज',
    copyNotice: 'मैसेज कॉपी करें',
    sendWa: 'व्हाट्सएप पर भेजें',
    exportDossier: 'यह रिकॉर्ड एक्सपोर्ट करें',
    recordVoiceBtn: 'वॉइस नोट रिकॉर्ड करें',
    stopVoiceBtn: 'रोकें',
    proofCodeToggle: 'सत्यापन कोड',
    emptyTitle: 'अभी कुछ सेव नहीं है',
    emptyBody: 'फ़ोटो, मैसेज और पेमेंट रेफ़रेंस एक साथ रखने के लिए सौदा जोड़ें। क्लाइंट के काम के लिए एग्रीमेंट लिखें: दोनों पक्ष सहमत होते हैं और रिकॉर्ड हस्ताक्षरित होता है।',
  },
  events: {
    titlePre: 'हर फंक्शन और वेंडर के लिए',
    titleEm: 'एक ही हब।',
    subtitle: 'शादी, होम रिनोवेशन या बड़े इवेंट — हर वेंडर के लिए 1-टैप लिंक, हिन्दी/तमिल/अंग्रेज़ी व्हाट्सएप फ़ॉलबैक और प्राइवेट वॉल्ट बैकअप।',
    newMainEvent: 'नया इवेंट',
    addSubEvent: 'फ़ंक्शन जोड़ें',
    addVendor: 'वेंडर जोड़ें',
    downloadCsv: 'CSV डाउनलोड',
    tabVendors: 'वेंडर और सबूत',
    tabContacts: 'फ़ोन डायरेक्टरी',
    buildLinkBtn: '1-टैप लिंक',
    waFallbackBtn: 'व्हाट्सएप',
    saveVaultBtn: 'वॉल्ट में सेव',
    copyRecapBtn: 'SMS/टेक्स्ट कॉपी',
    statusDraft: 'अभी भेजा नहीं',
    statusSent: 'जवाब का इंतज़ार',
    statusConfirmed: 'दोनों की सहमति',
    statusDisputed: 'समस्या दर्ज',
  },
  editor: {
    quickFillBtn: 'जल्दी शुरू करें',
    newScopeBtn: 'नया एग्रीमेंट',
    fullWidthEdit: 'फुल-विड्थ एडिट',
    splitView: 'स्प्लिट व्यू',
    fullSheet: 'पूरी शीट',
    liveSheet: 'लाइव एग्रीमेंट शीट',
    lockedSheet: 'लॉक की गई शीट',
    todaySheet: 'आपके क्लाइंट को यह दिखता है',
    testReviewLink: 'रिव्यू लिंक जांचें',
    printPdf: 'प्रिंट / PDF',
    tryBannerBold: 'आप बिना अकाउंट के उपयोग कर रहे हैं।',
    pausedBold: 'अभी क्लाइंट कुछ भी स्वीकृत नहीं कर सकते।',
    pausedBody: 'ContractLock इस समय नए रिकॉर्ड पर हस्ताक्षर नहीं कर पा रहा, इसलिए स्वीकृति दर्ज नहीं होगी। आपके ड्राफ्ट सुरक्षित हैं। लिंक भेजने से पहले थोड़ा रुकें।',
    tryBannerBody: 'आपका ड्राफ्ट अभी केवल इसी टैब में है। सेव करने और भेजने के लिए मुफ़्त अकाउंट बनाएं।',
    backOverview: 'होम पर लौटें',
  },
};

export const APP_STRINGS: Record<Lang, AppStrings> = /* Arabic is put here when it is first wanted (ar-app.ts) */ {en: EN, ta: TA, hi: HI, ar: EN}; // Arabic takes its place when it is loaded (ar-app.ts)

export function getAppStrings(lang: Lang): AppStrings {
  return APP_STRINGS[lang] ?? EN;
}

/**
 * Generates a polite WhatsApp / SMS confirmation message in English, Tamil, or Hindi.
 */
export function buildLocalizedRecap(args: {
  lang: Lang;
  counterparty: string;
  dealTitle: string;
  totalFormatted: string;
  advanceFormatted: string;
  advancePct: number;
  balanceFormatted: string;
  balancePct: number;
  date: string;
  utr?: string;
  safeguards: string[];
}): string {
  const {lang, counterparty, dealTitle, totalFormatted, advanceFormatted, advancePct, balanceFormatted, balancePct, date, utr, safeguards} = args;

  if (lang === 'ta') {
    const lines = [
      `வணக்கம் ${counterparty || 'ஐயா/அம்மா'},`,
      `இருவரின் தெளிவுக்காக *${dealTitle}* ஒப்பந்த விவரங்களை இங்கே உறுதிப்படுத்துகிறேன்:`,
      `• மொத்தத் தொகை: ${totalFormatted}`,
      `• முன்பணம் (${advancePct}%): ${advanceFormatted}${utr ? ` (UTR: ${utr})` : ''}`,
      `• மீதித் தொகை (${balancePct}%): ${balanceFormatted} — பணி/ஒப்படைப்பு முடிந்ததும்`,
      ...(date ? [`• இலக்கு தேதி: ${date}`] : []),
    ];
    if (safeguards.length > 0) {
      lines.push('', 'முக்கிய நிபந்தனைகள்:');
      for (const s of safeguards.slice(0, 4)) lines.push(`✓ ${s}`);
    }
    lines.push('', 'சரியாக இருந்தால் "Confirmed" எனப் பதிலளிக்கவும். நன்றி! (ContractLock பதிவு)');
    return lines.join('\n');
  }

  if (lang === 'ar') {
    // An unseen left-to-right mark keeps “$” on the left of its number, as on the page.
    const sum = (money: string) => '\u200e' + money;
    const lines = [
      `مرحبًا${counterparty ? ` ${counterparty}` : ''}،`,
      `أؤكد هنا ما اتفقنا عليه بشأن *${dealTitle}* ليكون كل شيء واضحًا لنا:`,
      `• الإجمالي المتفق عليه: ${sum(totalFormatted)}`,
      `• الدفعة المقدمة (${advancePct}%): ${sum(advanceFormatted)}${utr ? ` (UTR: ${utr})` : ''}`,
      `• الباقي (${balancePct}%): ${sum(balanceFormatted)} عند الإنجاز أو التسليم`,
      ...(date ? [`• الموعد المتفق عليه: ${date}`] : []),
    ];
    if (safeguards.length > 0) {
      lines.push('', 'أهم الشروط المتفق عليها:');
      for (const s of safeguards.slice(0, 4)) lines.push(`✓ ${s}`);
    }
    lines.push('', 'يرجى الرد بكلمة "Confirmed" ليبقى ذلك محفوظًا لدينا. شكرًا لك! (سجل ContractLock)');
    return lines.join('\n');
  }

  if (lang === 'hi') {
    const lines = [
      `नमस्ते ${counterparty || 'जी'},`,
      `दोनों की स्पष्टता के लिए *${dealTitle}* की तय शर्तें यहाँ लिख रहा/रही हूँ:`,
      `• कुल तय राशि: ${totalFormatted}`,
      `• एडवांस (${advancePct}%): ${advanceFormatted}${utr ? ` (UTR: ${utr})` : ''}`,
      `• बकाया (${balancePct}%): ${balanceFormatted} — काम/हैंडओवर पूरा होने पर`,
      ...(date ? [`• तय तारीख़: ${date}`] : []),
    ];
    if (safeguards.length > 0) {
      lines.push('', 'मुख्य सुरक्षा शर्तें:');
      for (const s of safeguards.slice(0, 4)) lines.push(`✓ ${s}`);
    }
    lines.push('', 'अगर सब सही है तो कृपया "Confirmed" लिखकर रिप्लाई करें। धन्यवाद! (ContractLock रिकॉर्ड)');
    return lines.join('\n');
  }

  const lines = [
    `Hi ${counterparty || 'there'},`,
    `Confirming our agreed terms for *${dealTitle}* so everything is clear for both of us:`,
    `• Agreed Total: ${totalFormatted}`,
    `• Advance (${advancePct}%): ${advanceFormatted}${utr ? ` (UTR: ${utr})` : ''}`,
    `• Balance (${balancePct}%): ${balanceFormatted} on completion / handover`,
    ...(date ? [`• Target Date: ${date}`] : []),
  ];
  if (safeguards.length > 0) {
    lines.push('', 'Key agreed terms:');
    for (const s of safeguards.slice(0, 4)) lines.push(`✓ ${s}`);
  }
  lines.push('', 'Please reply "Confirmed" so we both have this saved. Thanks! (ContractLock record)');
  return lines.join('\n');
}
