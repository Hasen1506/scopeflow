import type {Lang} from './core';
export type {Lang};

export interface AppStrings {
  nav: {
    projects: string;
    allDeals: string;
    vault: string;
    events: string;
    rightsCheck: string;
    templates: string;
    account: string;
    signIn: string;
    signOut: string;
    signingOut: string;
    menu: string;
  };
  landing: {
    eyebrow: string;
    heroPre: string;
    heroEm: string;
    tagline: string;
    ctaPrimarySignedOut: string;
    ctaPrimarySignedIn: string;
    ctaCheckQuote: string;
    fallbackNote: string;
    fallbackLink: string;
    fineNoAccount: string;
    fineCreateAccount: string;
    scenariosEyebrow: string;
    scenariosPre: string;
    scenariosEm: string;
    verticalsEyebrow: string;
    verticalsHeading: string;
    openAllDeals: string;
    ladderEyebrow: string;
    ladderPre: string;
    ladderEm: string;
    utilVault: string;
    utilMsme: string;
    utilVerify: string;
    ctaEndPre: string;
    ctaEndEm: string;
    ctaEndSub: string;
    ctaEndBtn: string;
    scenarios: Array<{eyebrow: string; title: string; body: string; cta: string}>;
    ladder: Array<{rank: string; title: string; body: string}>;
  };
  hub: {
    eyebrow: string;
    titlePre: string;
    titleEm: string;
    subtitle: string;
    myVaultBtn: string;
    searchPlaceholder: string;
    allCat: string;
    catHome: string;
    catMoney: string;
    catWork: string;
    catEvents: string;
    riskLevel: string;
    moneyExposed: string;
    moneyShielded: string;
    advanceBalance: string;
    scannerToggleOpen: string;
    scannerToggleClose: string;
    scannerHint: string;
    /** The hint where no AI is offered (signed out, or none configured). */
    scannerHintLocal: string;
    uploadQuotePhoto: string;
    scanQuoteNow: string;
    deepScanBtn: string;
    dealDetailsTitle: string;
    dealDetailsSub: string;
    yourNameLabel: string;
    dealTitleLabel: string;
    agreedTotalLabel: string;
    advancePctLabel: string;
    handoverDateLabel: string;
    utrLabel: string;
    attachMediaTitle: string;
    attachMediaSub: string;
    attachMediaBtn: string;
    trapsTitle: string;
    trapsSub: string;
    activateAllBtn: string;
    safeguardOn: string;
    safeguardOff: string;
    proofEyebrow: string;
    proofTitle: string;
    proofSub: string;
    stepVault: string;
    stepConfirm: string;
    stepTrack: string;
    recLinkLabel: string;
    recLinkDesc: string;
    recLinkBtn: string;
    fallbackWaToggle: string;
    fallbackWaDesc: string;
    openWaBtn: string;
    copyWaBtn: string;
    copied: string;
    fallbackSmsToggle: string;
    fallbackSmsDesc: string;
    copySmsBtn: string;
    vaultAlwaysTitle: string;
    vaultAlwaysDesc: string;
    saveVaultBtn: string;
    waLangLabel: string;
    statusSavedMsg: string;
  };
  vault: {
    eyebrow: string;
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
    eyebrow: string;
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
    yourWorkspace: string;
    headingPre: string;
    headingEm: string;
    quickFillBtn: string;
    newScopeBtn: string;
    fullWidthEdit: string;
    splitView: string;
    fullSheet: string;
    liveSheet: string;
    lockedSheet: string;
    testReviewLink: string;
    printPdf: string;
    tryBannerBold: string;
    tryBannerBody: string;
    createAccount: string;
    backOverview: string;
  };
}

const EN: AppStrings = {
  nav: {
    projects: 'Projects',
    allDeals: 'All Deals',
    vault: 'Vault',
    events: 'Events',
    rightsCheck: 'Rights check',
    templates: 'Templates',
    account: 'Account',
    signIn: 'Sign in',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    menu: 'Menu',
  },
  landing: {
    eyebrow: 'Agreements your client can sign off in minutes',
    heroPre: 'Agree it in writing',
    heroEm: 'before the money moves.',
    tagline:
      'Write what you will do, by when and for how much. Send your client a private link; they agree in their browser, with no account. Every change, delivery and payment then goes on one signed record you can both check.',
    ctaPrimarySignedOut: 'Write an agreement',
    ctaPrimarySignedIn: 'Open my workspace',
    ctaCheckQuote: 'Check a quote you received',
    fallbackNote: 'If they won’t open a link, you can send the same terms on WhatsApp or by SMS and keep their reply with your private notes. It is weaker than a signed record.',
    fallbackLink: 'Write a WhatsApp message',
    fineNoAccount: 'Drafting is free and needs no account. You need one to send the link:',
    fineCreateAccount: 'create a free account',
    scenariosEyebrow: 'What people use it for',
    scenariosPre: 'Work for a client,',
    scenariosEm: 'or a deal of your own',
    verticalsEyebrow: '14 kinds of deal',
    verticalsHeading: 'Check a quote, then write down what you agreed',
    openAllDeals: 'See all deals',
    ladderEyebrow: 'How it works',
    ladderPre: 'From a scope',
    ladderEm: 'to getting paid',
    utilVault: 'Private notes and follow-ups',
    utilMsme: 'MSME interest calculator',
    utilVerify: 'Check a record',
    ctaEndPre: 'Put the next one',
    ctaEndEm: 'in writing.',
    ctaEndSub: 'Start with the work and the price. You can add the rest before you send it.',
    ctaEndBtn: 'Write an agreement',
    scenarios: [
      {eyebrow: 'Client work', title: 'A scope your client agrees to', body: 'Fixed price, by the hour or in stages. Set the deposit, the review rounds and what counts as done, then send one link.', cta: 'Start from a template'},
      {eyebrow: 'Rent and deposits', title: 'Check a rental agreement', body: 'Paste the clauses about the deposit, painting and notice. You get plain-language points to raise before you pay.', cta: 'Check rental terms'},
      {eyebrow: 'Weddings and events', title: 'Every vendor in one list', body: 'Keep what you agreed, what you paid and who to call for each event, and send each vendor their terms to confirm.', cta: 'Plan an event'},
      {eyebrow: 'Movers, used cars, loans', title: 'Check a quote before you pay', body: 'Paste the message you got. A rule check points out what is missing or risky and suggests wording to ask for.', cta: 'Check a quote'},
    ],
    ladder: [
      {rank: 'Step 1', title: 'Write the scope', body: 'List the work, the price, the dates and how many changes are included. A check on the page points out anything vague.'},
      {rank: 'Step 2', title: 'Send a private link', body: 'Your client reads it on any phone, asks for changes or approves. They don’t need an account, and you see what they decided.'},
      {rank: 'Step 3', title: 'Keep everything on one record', body: 'Extra work, deliveries, invoices and payments are added to the same agreement. Entries are signed and can’t be edited or removed without it showing.'},
    ],
  },
  hub: {
    eyebrow: '14 kinds of deal',
    titlePre: 'Check a deal',
    titleEm: 'before you pay',
    subtitle: 'Pick the kind of deal and paste the quote you were given. See what is missing, choose the terms you want, then send them to be agreed.',
    myVaultBtn: 'Private Vault',
    searchPlaceholder: 'Search deal (rent, movers, car, loan, wedding…)',
    allCat: 'All (14)',
    catHome: 'Home & Life',
    catMoney: 'Money & Assets',
    catWork: 'Work & Business',
    catEvents: 'Events & Travel',
    riskLevel: 'Risk',
    moneyExposed: 'At risk',
    moneyShielded: 'Covered by terms',
    advanceBalance: 'Advance / balance',
    scannerToggleOpen: 'Paste the quote you received',
    scannerToggleClose: 'Hide the quote',
    scannerHint: 'A rule check reads the text on this device. “Read with AI” sends it to our AI provider.',
    scannerHintLocal: 'The check runs on this device. Nothing you paste leaves it.',
    uploadQuotePhoto: 'Upload photo',
    scanQuoteNow: 'Check the text',
    deepScanBtn: 'Read with AI',
    dealDetailsTitle: 'The deal',
    dealDetailsSub: 'These details go into the agreement, the WhatsApp message and your private notes.',
    yourNameLabel: 'Your name',
    dealTitleLabel: 'What is this deal for?',
    agreedTotalLabel: 'Agreed total',
    advancePctLabel: 'Advance %',
    handoverDateLabel: 'Target date',
    utrLabel: 'Payment UTR / ref',
    attachMediaTitle: 'Photos, recordings and receipts',
    attachMediaSub: 'Kept in this browser on this device. They are not uploaded, and clearing the browser deletes them.',
    attachMediaBtn: 'Attach files',
    trapsTitle: 'What to watch for',
    trapsSub: 'Add a term to include it in the agreement and the message.',
    activateAllBtn: 'Add all terms',
    safeguardOn: 'Term added',
    safeguardOff: 'Add this term',
    proofEyebrow: 'Next step',
    proofTitle: 'Get it agreed',
    proofSub: 'An agreement sent by link is the strongest record. A WhatsApp reply is better than nothing.',
    stepVault: 'Private notes',
    stepConfirm: 'Agreed by both',
    stepTrack: 'Kept in Vault',
    recLinkLabel: 'Recommended',
    recLinkDesc: 'Opens a draft with these details and terms. Save it there to get the link to send. They don’t need an account.',
    recLinkBtn: 'Continue to the agreement',
    fallbackWaToggle: 'They won’t open a link? Use WhatsApp recap',
    fallbackWaDesc: 'Opens WhatsApp with the terms written out. Ask them to reply “Confirmed” and keep a screenshot.',
    openWaBtn: 'Send on WhatsApp',
    copyWaBtn: 'Copy message',
    copied: 'Copied',
    fallbackSmsToggle: 'No WhatsApp or they refuse to reply? Copy SMS / Email',
    fallbackSmsDesc: 'Copy the same terms as plain text and send them however you like.',
    copySmsBtn: 'Copy plain-text recap',
    vaultAlwaysTitle: 'Private notes on this device',
    vaultAlwaysDesc: 'Saves the terms and files in this browser. Nobody else sees them, and nothing is sent.',
    saveVaultBtn: 'Save to my Vault',
    waLangLabel: 'Message language',
    statusSavedMsg: 'Saved to your Vault on this device.',
  },
  vault: {
    eyebrow: 'Private · on this device only',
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
    eyebrow: 'Events and vendors',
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
    yourWorkspace: 'Your workspace',
    headingPre: 'Scopes &',
    headingEm: 'agreements',
    quickFillBtn: 'Quick start',
    newScopeBtn: 'New scope',
    fullWidthEdit: 'Full-width edit',
    splitView: 'Split view',
    fullSheet: 'Full sheet',
    liveSheet: 'Live agreement sheet',
    lockedSheet: 'The locked sheet',
    testReviewLink: 'Test review link',
    printPdf: 'Print / PDF',
    tryBannerBold: 'Trying ContractLock without an account.',
    tryBannerBody: 'Your draft stays in this tab only. Create an account to save it and send it for approval.',
    createAccount: 'Create an account',
    backOverview: 'Back to overview',
  },
};

const TA: AppStrings = {
  nav: {
    projects: 'திட்டங்கள்',
    allDeals: 'ஒப்பந்தங்கள்',
    vault: 'பெட்டகம்',
    events: 'நிகழ்வுகள்',
    rightsCheck: 'சரிபார்ப்பு',
    templates: 'மாதிரிகள்',
    account: 'கணக்கு',
    signIn: 'உள்நுழை',
    signOut: 'வெளியேறு',
    signingOut: 'வெளியேறு…',
    menu: 'பட்டியல்',
  },
  landing: {
    eyebrow: 'உங்கள் வாடிக்கையாளர் சில நிமிடங்களில் ஒப்புக்கொள்ளலாம்',
    heroPre: 'எழுத்தில் ஒப்புக்கொள்ளுங்கள்,',
    heroEm: 'பணம் கைமாறும் முன்.',
    tagline:
      'என்ன வேலை, எப்போது, எவ்வளவு என்று எழுதுங்கள். வாடிக்கையாளருக்குத் தனிப்பட்ட இணைப்பை அனுப்புங்கள்; கணக்கு இல்லாமலேயே அவர்கள் உலாவியில் ஒப்புக்கொள்ளலாம். ஒவ்வொரு மாற்றமும், ஒப்படைப்பும், பணமும் இருவரும் சரிபார்க்கக்கூடிய ஒரே கையொப்பமிட்ட பதிவில் சேரும்.',
    ctaPrimarySignedOut: 'ஒப்பந்தம் எழுதுங்கள்',
    ctaPrimarySignedIn: 'என் பணியிடம்',
    ctaCheckQuote: 'வந்த கோட்டைச் சரிபார்',
    fallbackNote: 'அவர்கள் இணைப்பைத் திறக்காவிட்டால், அதே விதிமுறைகளை வாட்ஸ்அப் அல்லது SMS-இல் அனுப்பி, பதிலை உங்கள் தனிப்பட்ட குறிப்புகளில் வைக்கலாம். இது கையொப்பமிட்ட பதிவை விட வலுக்குறைந்தது.',
    fallbackLink: 'வாட்ஸ்அப் செய்தி எழுது',
    fineNoAccount: 'எழுதுவது இலவசம், கணக்கு தேவையில்லை. இணைப்பை அனுப்ப மட்டும்',
    fineCreateAccount: 'இலவச கணக்கு உருவாக்குங்கள்',
    scenariosEyebrow: 'எதற்குப் பயன்படுத்தலாம்',
    scenariosPre: 'வாடிக்கையாளர் வேலை,',
    scenariosEm: 'அல்லது உங்கள் சொந்த ஒப்பந்தம்',
    verticalsEyebrow: '14 வகை ஒப்பந்தங்கள்',
    verticalsHeading: 'கோட்டைச் சரிபார்த்து, ஒப்புக்கொண்டதை எழுதுங்கள்',
    openAllDeals: 'அனைத்தையும் காண்க',
    ladderEyebrow: 'எப்படிச் செயல்படுகிறது',
    ladderPre: 'வேலை விவரத்திலிருந்து',
    ladderEm: 'பணம் பெறும் வரை',
    utilVault: 'தனிப்பட்ட குறிப்புகள்',
    utilMsme: 'MSME வட்டி கணக்கீடு',
    utilVerify: 'பதிவைச் சரிபார்',
    ctaEndPre: 'அடுத்த ஒப்பந்தத்தை',
    ctaEndEm: 'எழுத்தில் வையுங்கள்.',
    ctaEndSub: 'வேலையும் விலையும் எழுதித் தொடங்குங்கள். மீதியை அனுப்பும் முன் சேர்க்கலாம்.',
    ctaEndBtn: 'ஒப்பந்தம் எழுதுங்கள்',
    scenarios: [
      {eyebrow: 'வாடிக்கையாளர் வேலை', title: 'வாடிக்கையாளர் ஒப்புக்கொள்ளும் வேலை விவரம்', body: 'நிலையான விலை, மணிக்கணக்கு அல்லது கட்டங்களாக. முன்பணம், திருத்தச் சுற்றுகள், எது முடிந்ததாகக் கருதப்படும் என்பதை அமைத்து ஒரே இணைப்பை அனுப்புங்கள்.', cta: 'வார்ப்புருவில் தொடங்கு'},
      {eyebrow: 'வாடகை & முன்பணம்', title: 'வாடகை ஒப்பந்தத்தைச் சரிபார்', body: 'முன்பணம், பெயிண்டிங், நோட்டீஸ் பற்றிய விதிகளை ஒட்டுங்கள். பணம் கொடுக்கும் முன் கேட்க வேண்டியவை எளிய மொழியில் கிடைக்கும்.', cta: 'வாடகை விதிகளைச் சரிபார்'},
      {eyebrow: 'திருமணம் & நிகழ்வுகள்', title: 'எல்லா வெண்டர்களும் ஒரே பட்டியலில்', body: 'ஒவ்வொரு நிகழ்வுக்கும் ஒப்புக்கொண்டது, கொடுத்த பணம், யாரை அழைப்பது ஆகியவற்றை வைத்து, உறுதிப்படுத்த விதிமுறைகளை அனுப்புங்கள்.', cta: 'நிகழ்வைத் திட்டமிடு'},
      {eyebrow: 'மூவர்ஸ், பழைய கார், கடன்', title: 'பணம் கொடுக்கும் முன் கோட்டைச் சரிபார்', body: 'வந்த செய்தியை ஒட்டுங்கள். விடுபட்டதும் ஆபத்தானதும் காட்டப்பட்டு, கேட்க வேண்டிய வாசகம் பரிந்துரைக்கப்படும்.', cta: 'கோட்டைச் சரிபார்'},
    ],
    ladder: [
      {rank: 'படி 1', title: 'வேலை விவரத்தை எழுதுங்கள்', body: 'வேலை, விலை, தேதிகள், எத்தனை திருத்தங்கள் என்று பட்டியலிடுங்கள். தெளிவில்லாததைப் பக்கமே சுட்டிக்காட்டும்.'},
      {rank: 'படி 2', title: 'தனிப்பட்ட இணைப்பை அனுப்புங்கள்', body: 'வாடிக்கையாளர் எந்தத் தொலைபேசியிலும் படித்து, மாற்றம் கேட்கலாம் அல்லது ஒப்புக்கொள்ளலாம். கணக்கு தேவையில்லை; அவர்கள் முடிவு உங்களுக்குத் தெரியும்.'},
      {rank: 'படி 3', title: 'எல்லாம் ஒரே பதிவில்', body: 'கூடுதல் வேலை, ஒப்படைப்பு, இன்வாய்ஸ், பணம் எல்லாம் அதே ஒப்பந்தத்தில் சேரும். பதிவுகள் கையொப்பமிடப்பட்டவை; திருத்தினாலோ நீக்கினாலோ தெரியும்.'},
    ],
  },
  hub: {
    eyebrow: '14 வகை ஒப்பந்தங்கள்',
    titlePre: 'ஒப்பந்தத்தைச் சரிபாருங்கள்,',
    titleEm: 'பணம் கொடுக்கும் முன்',
    subtitle: 'ஒப்பந்த வகையைத் தேர்ந்து, வந்த கோட்டை ஒட்டுங்கள். என்ன விடுபட்டது என்று பார்த்து, வேண்டிய விதிகளைச் சேர்த்து, ஒப்புதலுக்கு அனுப்புங்கள்.',
    myVaultBtn: 'பெட்டகம்',
    searchPlaceholder: 'தேடு (வாடகை, மூவர்ஸ், கார், கடன், திருமணம்…)',
    allCat: 'அனைத்தும் (14)',
    catHome: 'வீடு & வாழ்க்கை',
    catMoney: 'பணம் & சொத்து',
    catWork: 'வேலை & வணிகம்',
    catEvents: 'நிகழ்வு & பயணம்',
    riskLevel: 'அபாயம்',
    moneyExposed: 'ஆபத்தில்',
    moneyShielded: 'விதிகளால் காக்கப்படுவது',
    advanceBalance: 'முன்பணம் / மீதி',
    scannerToggleOpen: 'உங்களுக்கு வந்த கோட்டை ஒட்டவும்',
    scannerToggleClose: 'ஸ்கேனரை மறை',
    scannerHint: 'விதிச் சோதனை இந்தச் சாதனத்திலேயே நடக்கும். “AI மூலம் படி” உரையை எங்கள் AI சேவைக்கு அனுப்பும்.',
    scannerHintLocal: 'சரிபார்ப்பு இந்தச் சாதனத்திலேயே நடக்கிறது. நீங்கள் ஒட்டுவது எதுவும் வெளியே செல்லாது.',
    uploadQuotePhoto: 'புகைப்படம்',
    scanQuoteNow: 'உரையைச் சரிபார்',
    deepScanBtn: 'AI மூலம் படி',
    dealDetailsTitle: 'ஒப்பந்த விவரங்கள் & கோப்புகள்',
    dealDetailsSub: 'இந்த விவரங்கள் ஒப்பந்தம், வாட்ஸ்அப் செய்தி, உங்கள் தனிப்பட்ட குறிப்பு ஆகியவற்றில் சேரும்.',
    yourNameLabel: 'உங்கள் பெயர்',
    dealTitleLabel: 'ஒப்பந்தத்தின் தலைப்பு',
    agreedTotalLabel: 'மொத்தத் தொகை',
    advancePctLabel: 'முன்பணம் %',
    handoverDateLabel: 'இலக்கு தேதி',
    utrLabel: 'பணம் UTR / குறிப்பு',
    attachMediaTitle: 'புகைப்படம், வீடியோ, அழைப்புப் பதிவு & ரசீதுகள்',
    attachMediaSub: 'இந்தச் சாதனத்தின் உலாவியில் மட்டும் இருக்கும்; பதிவேற்றப்படாது. உலாவியை அழித்தால் இவையும் அழியும்.',
    attachMediaBtn: 'கோப்பு சேர்',
    trapsTitle: 'கவனிக்க வேண்டியவை',
    trapsSub: 'பாதுகாப்பு விதிகளை இயக்கினால் ஒப்பந்தத்தில் தானாகச் சேரும்.',
    activateAllBtn: 'அனைத்தையும் இயக்கு',
    safeguardOn: 'பாதுகாப்பு உள்ளது',
    safeguardOff: 'பாதுகாப்பு சேர்',
    proofEyebrow: 'அடுத்த படி',
    proofTitle: 'ஒப்புதல் பெறுங்கள்',
    proofSub: 'இணைப்பில் அனுப்பும் ஒப்பந்தமே வலுவான பதிவு. வாட்ஸ்அப் பதில் அதற்கு அடுத்தது.',
    stepVault: 'தனிப்பட்ட காப்பு',
    stepConfirm: 'இருதரப்பு உறுதி',
    stepTrack: 'பெட்டக கண்காணிப்பு',
    recLinkLabel: 'பரிந்துரை',
    recLinkDesc: 'இந்த விவரங்களுடன் வரைவைத் திறக்கும். அங்கே சேமித்தால் அனுப்ப வேண்டிய இணைப்பு கிடைக்கும். அவர்களுக்குக் கணக்கு தேவையில்லை.',
    recLinkBtn: 'ஒப்பந்தத்துக்குத் தொடர்க',
    fallbackWaToggle: 'இணைப்பைத் திறக்க மாட்டார்களா? வாட்ஸ்அப் சுருக்கம்',
    fallbackWaDesc: 'விதிமுறைகளுடன் வாட்ஸ்அப்பைத் திறக்கும். “Confirmed” என்று பதிலளிக்கக் கேட்டு, திரைப்பிடிப்பை வைத்திருங்கள்.',
    openWaBtn: 'வாட்ஸ்அப்பில் அனுப்பு',
    copyWaBtn: 'நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது',
    fallbackSmsToggle: 'வாட்ஸ்அப் இல்லையா? SMS / மின்னஞ்சல் நகலெடு',
    fallbackSmsDesc: 'SMS/மின்னஞ்சலில் அனுப்பி, கீழே தனிப்பட்ட பெட்டகத்தில் சேமிக்கவும்.',
    copySmsBtn: 'உரை நகலெடு',
    vaultAlwaysTitle: 'இந்தச் சாதனத்தில் தனிப்பட்ட குறிப்பு',
    vaultAlwaysDesc: 'விவரங்கள், புகைப்படம், வீடியோ & அழைப்புப் பதிவுகளை இந்தச் சாதனத்தில் பாதுகாப்பாகச் சேமிக்கும்.',
    saveVaultBtn: 'பெட்டகத்தில் சேமி',
    waLangLabel: 'செய்தி மொழி',
    statusSavedMsg: 'இந்தச் சாதனத்தின் பெட்டகத்தில் சேமிக்கப்பட்டது.',
  },
  vault: {
    eyebrow: 'தனிப்பட்ட ஆதாரப் பெட்டகம் · உங்களுக்கு மட்டும்',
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
    eyebrow: 'நிகழ்வு & வெண்டர் மையம் · ஒருங்கிணைந்த ஆதாரம் & பெட்டகம்',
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
    yourWorkspace: 'உங்கள் பணியிடம்',
    headingPre: 'ஒப்பந்தங்கள் &',
    headingEm: 'விதிமுறைகள்',
    quickFillBtn: 'விரைவுத் தொடக்கம்',
    newScopeBtn: 'புதிய ஒப்பந்தம்',
    fullWidthEdit: 'முழுத் திரை',
    splitView: 'இரு பகுதி',
    fullSheet: 'முழு தாள்',
    liveSheet: 'நேரடி ஒப்பந்தத் தாள்',
    lockedSheet: 'பூட்டப்பட்ட தாள்',
    testReviewLink: 'இணைப்பு முன்னோட்டம்',
    printPdf: 'அச்சு / PDF',
    tryBannerBold: 'கணக்கு இல்லாமல் பயன்படுத்துகிறீர்கள்.',
    tryBannerBody: 'உங்கள் வரைவு இந்த உலாவியில் மட்டுமே இருக்கும். சேமித்து அனுப்ப இலவச கணக்கு உருவாக்கவும்.',
    createAccount: 'கணக்கு உருவாக்கு',
    backOverview: 'முகப்புக்குத் திரும்பு',
  },
};

const HI: AppStrings = {
  nav: {
    projects: 'प्रोजेक्ट्स',
    allDeals: 'सभी सौदे',
    vault: 'वॉल्ट',
    events: 'इवेंट्स',
    rightsCheck: 'अधिकार जांच',
    templates: 'टेम्पलेट्स',
    account: 'खाता',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    signingOut: 'साइन आउट…',
    menu: 'मेनू',
  },
  landing: {
    eyebrow: 'आपका क्लाइंट मिनटों में मंज़ूरी दे सकता है',
    heroPre: 'लिखकर तय करें,',
    heroEm: 'पैसे देने से पहले।',
    tagline:
      'लिखें कि क्या काम होगा, कब तक और कितने में। क्लाइंट को निजी लिंक भेजें; वे बिना अकाउंट के ब्राउज़र में मंज़ूरी दे सकते हैं। हर बदलाव, डिलीवरी और भुगतान एक ही हस्ताक्षरित रिकॉर्ड में जुड़ता है जिसे आप दोनों जांच सकते हैं।',
    ctaPrimarySignedOut: 'एग्रीमेंट लिखें',
    ctaPrimarySignedIn: 'मेरा वर्कस्पेस खोलें',
    ctaCheckQuote: 'मिला हुआ कोट जांचें',
    fallbackNote: 'अगर वे लिंक न खोलें, तो वही शर्तें व्हाट्सएप या SMS पर भेजें और उनका जवाब अपने निजी नोट्स में रखें। यह हस्ताक्षरित रिकॉर्ड से कमज़ोर है।',
    fallbackLink: 'व्हाट्सएप मैसेज लिखें',
    fineNoAccount: 'लिखना मुफ़्त है और अकाउंट नहीं चाहिए। लिंक भेजने के लिए',
    fineCreateAccount: 'मुफ़्त अकाउंट बनाएं',
    scenariosEyebrow: 'लोग इसे किस लिए इस्तेमाल करते हैं',
    scenariosPre: 'क्लाइंट का काम,',
    scenariosEm: 'या आपका अपना सौदा',
    verticalsEyebrow: '14 तरह के सौदे',
    verticalsHeading: 'कोट जांचें, फिर जो तय हुआ उसे लिखें',
    openAllDeals: 'सभी सौदे देखें',
    ladderEyebrow: 'यह कैसे काम करता है',
    ladderPre: 'काम तय करने से',
    ladderEm: 'पैसे मिलने तक',
    utilVault: 'निजी नोट्स और फ़ॉलो-अप',
    utilMsme: 'MSME ब्याज कैलकुलेटर',
    utilVerify: 'रिकॉर्ड जांचें',
    ctaEndPre: 'अगला सौदा',
    ctaEndEm: 'लिखकर करें।',
    ctaEndSub: 'काम और कीमत से शुरू करें। बाकी भेजने से पहले जोड़ सकते हैं।',
    ctaEndBtn: 'एग्रीमेंट लिखें',
    scenarios: [
      {eyebrow: 'क्लाइंट का काम', title: 'काम का ब्योरा जिस पर क्लाइंट सहमत हो', body: 'तय कीमत, घंटे के हिसाब से या चरणों में। एडवांस, बदलाव के राउंड और काम कब पूरा माना जाएगा, यह तय करके एक लिंक भेजें।', cta: 'टेम्पलेट से शुरू करें'},
      {eyebrow: 'किराया और डिपॉज़िट', title: 'किराये की शर्तें जांचें', body: 'डिपॉज़िट, पेंटिंग और नोटिस की शर्तें पेस्ट करें। पैसे देने से पहले क्या पूछना है, यह आसान भाषा में मिलेगा।', cta: 'किराया शर्तें जांचें'},
      {eyebrow: 'शादी और इवेंट', title: 'सभी वेंडर एक सूची में', body: 'हर फंक्शन के लिए क्या तय हुआ, कितना दिया और किसे फ़ोन करना है, यह रखें और हर वेंडर को शर्तें कन्फ़र्म करने के लिए भेजें।', cta: 'इवेंट की योजना बनाएं'},
      {eyebrow: 'मूवर्स, पुरानी कार, उधार', title: 'पैसे देने से पहले कोट जांचें', body: 'मिला हुआ मैसेज पेस्ट करें। क्या छूटा है और क्या जोखिम है, यह दिखेगा और पूछने के लिए सही शब्द मिलेंगे।', cta: 'कोट जांचें'},
    ],
    ladder: [
      {rank: 'चरण 1', title: 'काम का ब्योरा लिखें', body: 'काम, कीमत, तारीखें और कितने बदलाव शामिल हैं, यह लिखें। जो बात साफ़ नहीं है, पेज उसे दिखाता है।'},
      {rank: 'चरण 2', title: 'निजी लिंक भेजें', body: 'क्लाइंट किसी भी फ़ोन पर पढ़कर बदलाव मांग सकता है या मंज़ूरी दे सकता है। अकाउंट नहीं चाहिए, और उनका फ़ैसला आपको दिखता है।'},
      {rank: 'चरण 3', title: 'सब कुछ एक रिकॉर्ड पर', body: 'अतिरिक्त काम, डिलीवरी, इनवॉइस और भुगतान उसी एग्रीमेंट में जुड़ते हैं। एंट्री हस्ताक्षरित होती हैं; बदलने या हटाने पर पता चल जाता है।'},
    ],
  },
  hub: {
    eyebrow: '14 तरह के सौदे',
    titlePre: 'सौदा जांचें,',
    titleEm: 'पैसे देने से पहले',
    subtitle: 'सौदे का प्रकार चुनें और मिला हुआ कोट पेस्ट करें। देखें क्या छूटा है, ज़रूरी शर्तें जोड़ें और मंज़ूरी के लिए भेजें।',
    myVaultBtn: 'प्राइवेट वॉल्ट',
    searchPlaceholder: 'सौदा खोजें (किराया, मूवर्स, कार, उधार, शादी…)',
    allCat: 'सभी (14)',
    catHome: 'घर और जीवन',
    catMoney: 'पैसा और संपत्ति',
    catWork: 'काम और व्यापार',
    catEvents: 'इवेंट और यात्रा',
    riskLevel: 'जोखिम',
    moneyExposed: 'जोखिम में राशि',
    moneyShielded: 'शर्तों से सुरक्षित',
    advanceBalance: 'एडवांस / बकाया',
    scannerToggleOpen: 'आपको मिला कोट यहाँ चिपकाएं',
    scannerToggleClose: 'कोट स्कैनर छुपाएं',
    scannerHint: 'नियम-जांच इसी डिवाइस पर होती है। “AI से पढ़ें” टेक्स्ट हमारी AI सेवा को भेजता है।',
    scannerHintLocal: 'जाँच इसी डिवाइस पर होती है। आप जो चिपकाते हैं, वह बाहर नहीं जाता।',
    uploadQuotePhoto: 'फ़ोटो अपलोड करें',
    scanQuoteNow: 'टेक्स्ट जांचें',
    deepScanBtn: 'AI से पढ़ें',
    dealDetailsTitle: 'सौदे का विवरण और सबूत फ़ाइलें',
    dealDetailsSub: 'ये विवरण एग्रीमेंट, व्हाट्सएप मैसेज और आपके निजी नोट्स में जाते हैं।',
    yourNameLabel: 'आपका नाम',
    dealTitleLabel: 'यह सौदा किस बारे में है?',
    agreedTotalLabel: 'कुल तय राशि',
    advancePctLabel: 'एडवांस %',
    handoverDateLabel: 'तारीख़',
    utrLabel: 'पेमेंट UTR / रेफ़रेंस',
    attachMediaTitle: 'फ़ोटो, वीडियो, कॉल रिकॉर्डिंग और रसीदें (सिर्फ़ आपके डिवाइस पर)',
    attachMediaSub: 'सिर्फ़ इस डिवाइस के ब्राउज़र में रहती हैं, अपलोड नहीं होतीं। ब्राउज़र डेटा मिटाने पर ये भी मिट जाएंगी।',
    attachMediaBtn: 'फ़ाइलें जोड़ें',
    trapsTitle: 'किन बातों पर ध्यान दें',
    trapsSub: 'सुरक्षा शर्तें चालू करें ताकि वे आपके समझौते में अपने आप जुड़ जाएं।',
    activateAllBtn: 'सभी चालू करें',
    safeguardOn: 'सुरक्षा सक्रिय',
    safeguardOff: 'सुरक्षा जोड़ें',
    proofEyebrow: 'अगला कदम',
    proofTitle: 'मंज़ूरी लें',
    proofSub: 'लिंक से भेजा एग्रीमेंट सबसे मज़बूत रिकॉर्ड है। व्हाट्सएप जवाब उसके बाद आता है।',
    stepVault: 'प्राइवेट बैकअप',
    stepConfirm: 'आपसी कन्फ़र्मेशन',
    stepTrack: 'वॉल्ट में ट्रैक',
    recLinkLabel: 'सुझाव',
    recLinkDesc: 'इन विवरणों के साथ ड्राफ़्ट खोलता है। वहाँ सेव करने पर भेजने का लिंक मिलेगा। सामने वाले को अकाउंट नहीं चाहिए।',
    recLinkBtn: 'एग्रीमेंट पर जाएं',
    fallbackWaToggle: 'लिंक नहीं खोलेंगे? व्हाट्सएप रीकैप भेजें',
    fallbackWaDesc: 'शर्तों के साथ व्हाट्सएप खोलता है। “Confirmed” जवाब मांगें और स्क्रीनशॉट रखें।',
    openWaBtn: 'व्हाट्सएप पर भेजें',
    copyWaBtn: 'मैसेज कॉपी करें',
    copied: 'कॉपी हो गया',
    fallbackSmsToggle: 'व्हाट्सएप नहीं है या जवाब नहीं दे रहे? SMS / ईमेल कॉपी करें',
    fallbackSmsDesc: 'व्हाट्सएप के बिना भी काम करता है। SMS/ईमेल से भेजें और नीचे प्राइवेट वॉल्ट में रिकॉर्ड सेव कर लें।',
    copySmsBtn: 'सादा टेक्स्ट कॉपी करें',
    vaultAlwaysTitle: 'इस डिवाइस पर निजी नोट्स',
    vaultAlwaysDesc: 'आपके विवरण, शर्तें, फ़ोटो, वीडियो और कॉल रिकॉर्डिंग इस डिवाइस पर प्राइवेट सेव करता है।',
    saveVaultBtn: 'वॉल्ट में सेव करें',
    waLangLabel: 'मैसेज की भाषा',
    statusSavedMsg: 'इस डिवाइस के वॉल्ट में सेव हो गया।',
  },
  vault: {
    eyebrow: 'प्राइवेट एविडेंस वॉल्ट · सिर्फ़ आप देख सकते हैं',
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
    eyebrow: 'मल्टी-इवेंट और वेंडर हब · यूनिफाइड प्रूफ और वॉल्ट से जुड़ा',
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
    yourWorkspace: 'आपका वर्कस्पेस',
    headingPre: 'स्कोप और',
    headingEm: 'एग्रीमेंट',
    quickFillBtn: 'जल्दी शुरू करें',
    newScopeBtn: 'नया एग्रीमेंट',
    fullWidthEdit: 'फुल-विड्थ एडिट',
    splitView: 'स्प्लिट व्यू',
    fullSheet: 'पूरी शीट',
    liveSheet: 'लाइव एग्रीमेंट शीट',
    lockedSheet: 'लॉक की गई शीट',
    testReviewLink: 'रिव्यू लिंक जांचें',
    printPdf: 'प्रिंट / PDF',
    tryBannerBold: 'आप बिना अकाउंट के उपयोग कर रहे हैं।',
    tryBannerBody: 'आपका ड्राफ्ट अभी केवल इसी टैब में है। सेव करने और भेजने के लिए मुफ़्त अकाउंट बनाएं।',
    createAccount: 'अकाउंट बनाएं',
    backOverview: 'होम पर लौटें',
  },
};

export const APP_STRINGS: Record<Lang, AppStrings> = {en: EN, ta: TA, hi: HI};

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
