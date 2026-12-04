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
    ctaDraft: string;
    ctaAllVerticals: string;
    ctaVault: string;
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
    eyebrow: '14 Verticals · Quote Trap Scanner · Private Vault',
    heroPre: 'Lock every deal in 30 seconds —',
    heroEm: 'even when they won’t sign a contract.',
    tagline:
      'Protect rent deposits, movers, weddings, home repairs, used cars, IOUs & client work. Spot hidden traps and lock proof via 1-tap link, WhatsApp, or your private Vault.',
    ctaPrimarySignedOut: 'Protect a deal (14 verticals)',
    ctaPrimarySignedIn: 'Open my workspace',
    ctaDraft: 'Draft an agreement',
    ctaAllVerticals: 'All 14 verticals',
    ctaVault: 'Private Vault',
    fineNoAccount: 'Start free with zero signup — scan quotes or save photos locally. Need cloud sync & live links?',
    fineCreateAccount: 'Create a free account',
    scenariosEyebrow: 'Everyday high-stakes deals',
    scenariosPre: 'Where verbal promises',
    scenariosEm: 'cost you money',
    verticalsEyebrow: '14 verticals · live trap radar',
    verticalsHeading: 'Pick any deal to scan quotes & lock terms',
    openAllDeals: 'Open All Deals',
    ladderEyebrow: 'One unified proof progression',
    ladderPre: 'Best proof first —',
    ladderEm: 'automatic fallback if they won’t sign',
    utilVault: 'Private Vault & Disputes',
    utilMsme: 'MSME interest calculator',
    utilVerify: 'Verify a receipt',
    ctaEndPre: 'Lock the terms in',
    ctaEndEm: '30 seconds.',
    ctaEndSub: 'Before the advance leaves your account.',
    ctaEndBtn: 'Protect a deal now',
    scenarios: [
      {
        eyebrow: 'Renters & Deposits',
        title: 'Stop unfair painting & deposit deductions',
        body: 'Check landlord clauses, attach timestamped move-in photos or videos, and send a Day-1 record they can confirm fast.',
        cta: 'Check rental clauses',
      },
      {
        eyebrow: 'Weddings & Events',
        title: 'Keep every sub-event & advance locked',
        body: 'Track Engagement, Mehendi, Haldi, Sangeet, Ceremony & Reception — vendor phones, advances, plate caps, and 1-tap confirms.',
        cta: 'Open Event Hub',
      },
      {
        eyebrow: 'Packers, Used Cars & IOUs',
        title: 'Scan any WhatsApp quote in 30s',
        body: 'Catch post-loading mover ransoms, used-car RC traps, coaching EMIs, dental extras, and informal friend loans before paying.',
        cta: 'Open all 14 verticals',
      },
      {
        eyebrow: 'Private Vault & Disputes',
        title: 'Tamper-checked proof & 5-stage escalation',
        body: 'Keep photos, videos, call recordings & UTRs privately on your device, and escalate calmly from a polite nudge to Small Claims or e-Daakhil.',
        cta: 'Open Private Vault',
      },
    ],
    ladder: [
      {
        rank: 'Step 1 · Optimal (Both agree)',
        title: '1-Tap Review Link',
        body: 'Strongest two-sided proof. Share one clean link so they confirm scope, price & rules with zero signup.',
      },
      {
        rank: 'Step 2 · Smart Fallback',
        title: 'WhatsApp or SMS Recap',
        body: 'If they won’t open a link, fall back in 1 tap to a polite recap in English, Tamil, or Hindi — their “Confirmed” reply + UTR locks proof.',
      },
      {
        rank: 'Step 3 · Always-On Private Backup',
        title: 'Private Evidence Vault',
        body: 'Only you see it unless you export a dispute pack. Save photos, videos, call recordings & receipts privately on your device.',
      },
    ],
  },
  hub: {
    eyebrow: '14 Verticals · Live Trap Radar',
    titlePre: 'Protect',
    titleEm: 'any deal',
    subtitle: 'Pick a deal, spot hidden traps, attach photos, videos or call recordings, and lock proof in one flow.',
    myVaultBtn: 'Private Vault',
    searchPlaceholder: 'Search deal (rent, movers, car, loan, wedding…)',
    allCat: 'All (14)',
    catHome: 'Home & Life',
    catMoney: 'Money & Assets',
    catWork: 'Work & Business',
    catEvents: 'Events & Travel',
    riskLevel: 'Risk score',
    moneyExposed: 'Exposed',
    moneyShielded: 'Shielded',
    advanceBalance: 'Advance / Bal',
    scannerToggleOpen: 'Paste WhatsApp quote or photo to auto-fill',
    scannerToggleClose: 'Hide quote scanner',
    scannerHint: 'Auto-fills the terms below and highlights hidden traps immediately.',
    uploadQuotePhoto: 'Upload photo',
    scanQuoteNow: 'Scan quote',
    deepScanBtn: 'Deep scan',
    dealDetailsTitle: 'Deal details & proof files',
    dealDetailsSub: 'Live edits update your Review Link, WhatsApp recap & Private Vault together.',
    yourNameLabel: 'Your name',
    dealTitleLabel: 'What is this deal for?',
    agreedTotalLabel: 'Agreed total',
    advancePctLabel: 'Advance %',
    handoverDateLabel: 'Target date',
    utrLabel: 'Payment UTR / ref',
    attachMediaTitle: 'Photos, videos, call recordings & receipts (private on device)',
    attachMediaSub: 'Move-in videos, wall photos, call recordings, voice notes, or UPI screenshots — saved privately on your device with silent tamper-check.',
    attachMediaBtn: 'Attach files',
    trapsTitle: 'Detected traps & safeguards',
    trapsSub: 'Toggle safeguards to auto-add protective terms.',
    activateAllBtn: 'Activate all',
    safeguardOn: 'Safeguard active',
    safeguardOff: 'Add safeguard',
    proofEyebrow: 'Unified proof flow',
    proofTitle: 'Confirm & back up this deal in one flow',
    proofSub: 'Start with the strongest option. If they skip the link or don’t use WhatsApp, fall back in 1 tap — your Private Vault tracks every step.',
    stepVault: 'Private backup',
    stepConfirm: 'Mutual confirm',
    stepTrack: 'Tracked in Vault',
    recLinkLabel: 'Best · Both parties confirm',
    recLinkDesc: 'Creates a 1-tap review link with all active safeguards. Zero signup needed for the other side.',
    recLinkBtn: 'Build & send 1-tap review link',
    fallbackWaToggle: 'They won’t open a link? Use WhatsApp recap',
    fallbackWaDesc: 'Fast fallback for landlords, movers & local vendors. Their “Confirmed” reply + UTR becomes written proof.',
    openWaBtn: 'Send on WhatsApp',
    copyWaBtn: 'Copy message',
    copied: 'Copied',
    fallbackSmsToggle: 'No WhatsApp or they refuse to reply? Copy SMS / Email',
    fallbackSmsDesc: 'Works even without WhatsApp. Send via SMS or email, and keep your private Vault backup below so nothing is lost.',
    copySmsBtn: 'Copy plain-text recap',
    vaultAlwaysTitle: 'Always-on Private Backup (Only you see)',
    vaultAlwaysDesc: 'Saves your terms, photos, videos, and call recordings privately on this device and tracks confirmation status.',
    saveVaultBtn: 'Save & track in Private Vault',
    waLangLabel: 'Message language',
    statusSavedMsg: 'Saved to your Private Vault with confirmation tracking.',
  },
  vault: {
    eyebrow: 'Private Evidence Vault · Only You See This',
    titlePre: 'Your private proof timeline —',
    titleEm: 'ready if promises break.',
    subtitle: 'Photos, videos, call recordings, voice notes & UTRs stay private on your device until you choose to download a dispute pack.',
    scanNewQuote: 'Protect a deal',
    newDealVault: 'New Vault',
    privateVaultsStat: 'Deals',
    sealedRecordsStat: 'Records',
    yourDealVaults: 'Your Saved Deals',
    editDetails: 'Edit details',
    doneEditing: 'Done editing',
    chainVerified: 'Tamper-checked',
    chainTampered: 'Record altered',
    reverify: 'Check again',
    tabTimeline: 'Timeline',
    tabAddProof: '+ Add Proof',
    tabDisputes: 'Disputes (5)',
    proofProgressLabel: 'Status',
    proofStates: {
      vault_only: 'Saved privately',
      link_sent: 'Review link sent',
      whatsapp_sent: 'Waiting for reply',
      confirmed: 'Agreed by both',
      unresponsive: 'No reply · Escalating',
    },
    proofHints: {
      vault_only: 'Saved privately for your eyes only. Send a 1-tap link or WhatsApp recap whenever you’re ready.',
      link_sent: 'Waiting for them to tap Approve. If they ignore the link, switch to WhatsApp fallback below.',
      whatsapp_sent: 'Waiting for their “Confirmed” reply. Once they reply, mark agreed or attach a screenshot / call recording.',
      confirmed: 'Both sides agreed. Keep photos, videos, call recordings & UTRs here as your backup.',
      unresponsive: 'They didn’t confirm. Your private timeline is intact — open Disputes (5) to escalate step by step.',
    },
    markConfirmedBtn: 'Mark agreed',
    markNoReplyBtn: 'No reply → Escalate',
    fallbackWaNow: 'Send WhatsApp fallback',
    addProofHeading: 'Add photos, videos, call recordings, or UTRs',
    addProofSub: 'Saved privately on your device so you can view or play them back anytime. Integrity is verified silently in the background.',
    sealBtn: 'Save to timeline',
    attachBtn: 'Attach files',
    disputeHeading: '5-Stage Dispute Escalator',
    copyNotice: 'Copy notice',
    sendWa: 'Send via WhatsApp',
    exportDossier: 'Download legal pack',
    recordVoiceBtn: 'Record voice note',
    stopVoiceBtn: 'Stop',
    proofCodeToggle: 'Verification code',
  },
  events: {
    eyebrow: 'Multi-Event & Vendor Hub · Linked to Unified Proof & Vault',
    titlePre: 'One hub for',
    titleEm: 'every sub-event & vendor.',
    subtitle: 'Coordinate weddings, renovations, or multi-day events — every vendor gets 1-tap review links, localized WhatsApp fallbacks, and Private Vault backup.',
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
    quickFillBtn: '30-sec Quick-Fill',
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
    eyebrow: '14 துறைகள் · ஒப்பந்த அபாய சோதனை · தனிப்பட்ட ஆதாரப் பெட்டகம்',
    heroPre: '30 வினாடிகளில் ஒப்பந்தத்தைப் பாதுகாக்கவும் —',
    heroEm: 'அவர்கள் கையொப்பமிட மறுத்தாலும்.',
    tagline:
      'வீட்டு முன்பணம், பேக்கர்ஸ் & மூவர்ஸ், திருமணம், வீட்டு பராமரிப்பு, பழைய வாகனம், கடன் மற்றும் வாடிக்கையாளர் பணிகளைப் பாதுகாக்கவும். 1-தட்டல் இணைப்பு, வாட்ஸ்அப் அல்லது தனிப்பட்ட பெட்டகத்தில் ஆதாரத்தைப் பதிவு செய்யுங்கள்.',
    ctaPrimarySignedOut: 'ஒப்பந்தத்தைப் பாதுகாக்க (14 துறைகள்)',
    ctaPrimarySignedIn: 'என் பணியிடம்',
    ctaDraft: 'ஒப்பந்தம் உருவாக்குக',
    ctaAllVerticals: '14 துறைகள்',
    ctaVault: 'தனிப்பட்ட பெட்டகம்',
    fineNoAccount: 'பதிவு இல்லாமலேயே இலவசமாகத் தொடங்கவும். கிளவுட் சேமிப்பு & நேரடி இணைப்புகள் வேண்டுமா?',
    fineCreateAccount: 'இலவச கணக்கு உருவாக்குக',
    scenariosEyebrow: 'அன்றாட முக்கிய ஒப்பந்தங்கள்',
    scenariosPre: 'வாய்மொழி வாக்குறுதிகள்',
    scenariosEm: 'பண இழப்பை ஏற்படுத்தும் இடங்கள்',
    verticalsEyebrow: '14 துறைகள் · நேரடி அபாய எச்சரிக்கை',
    verticalsHeading: 'எந்த ஒப்பந்தத்தையும் தேர்ந்தெடுத்து விதிமுறைகளைப் பூட்டுங்கள்',
    openAllDeals: 'அனைத்து ஒப்பந்தங்கள்',
    ladderEyebrow: 'ஒரே ஒருங்கிணைந்த ஆதாரப் பாதை',
    ladderPre: 'சிறந்த ஆதாரம் முதலில் —',
    ladderEm: 'மறுத்தால் உடனடி மாற்று வழி',
    utilVault: 'ஆதாரப் பெட்டகம் & புகார்',
    utilMsme: 'MSME வட்டி கணக்கீடு',
    utilVerify: 'ரசீதை சரிபார்க்க',
    ctaEndPre: 'விதிமுறைகளைப் பூட்டுங்கள்',
    ctaEndEm: '30 வினாடிகளில்.',
    ctaEndSub: 'முன்பணம் செலுத்துவதற்கு முன்பே.',
    ctaEndBtn: 'இப்போதே ஒப்பந்தத்தைப் பாதுகாக்க',
    scenarios: [
      {
        eyebrow: 'வாடகை & முன்பணம்',
        title: 'நியாயமற்ற பெயிண்டிங் & டெபாசிட் பிடித்தத்தைத் தடுங்கள்',
        body: 'வாடகை விதிகளைச் சரிபார்த்து, முதல் நாள் புகைப்படம்/வீடியோவுடன் உடனடி ஒப்புதல் பதிவை அனுப்பவும்.',
        cta: 'வாடகை விதிகளைச் சரிபார்',
      },
      {
        eyebrow: 'திருமணம் & நிகழ்வுகள்',
        title: 'ஒவ்வொரு நிகழ்வு, வெண்டர் & முன்பணத்தையும் பூட்டுங்கள்',
        body: 'நிச்சயதார்த்தம், மெஹந்தி, ஹல்தி, சங்கீத், திருமணம் & வரவேற்பு — வெண்டர் எண்கள், முன்பணம் & உறுதிப்படுத்தல் அனைத்தும் ஒரே இடத்தில்.',
        cta: 'நிகழ்வு மையம்',
      },
      {
        eyebrow: 'மூவர்ஸ், பழைய கார் & கடன்',
        title: 'எந்த வாட்ஸ்அப் கோட்டையும் 30 வினாடிகளில் சோதனை செய்க',
        body: 'மூவர்ஸ் கூடுதல் கட்டணம், கார் RC சிக்கல், கோச்சிங் EMI மற்றும் நண்பர் கடன் அபாயங்களை முன்பே கண்டறியுங்கள்.',
        cta: '14 துறைகளைப் பார்க்க',
      },
      {
        eyebrow: 'தனிப்பட்ட பெட்டகம் & புகார்',
        title: 'SHA-256 ஆதாரச் சங்கிலி & 5-நிலை நடவடிக்கை',
        body: 'புகைப்படம், வீடியோ மற்றும் UTR ரசீதுகளை உங்கள் சாதனத்தில் பாதுகாப்பாகச் சேமித்து, தேவைப்பட்டால் 5-நிலை சட்ட நோட்டீஸ் உருவாக்குங்கள்.',
        cta: 'தனிப்பட்ட பெட்டகம்',
      },
    ],
    ladder: [
      {
        rank: 'படி 1 · சிறந்தது (இருவரும் ஒப்புதல்)',
        title: '1-தட்டல் ஒப்புதல் இணைப்பு',
        body: 'மிக வலுவான ஆதாரம். கணக்கு உருவாக்காமலேயே விலை, பணி மற்றும் பாதுகாப்பு விதிகளை உறுதிப்படுத்த இணைப்பைப் பகிரவும்.',
      },
      {
        rank: 'படி 2 · விரைவான மாற்று வழி',
        title: 'வாட்ஸ்அப் அல்லது SMS சுருக்கம்',
        body: 'இணைப்பைத் திறக்க மறுத்தால், தமிழ்/ஆங்கிலம்/இந்தியில் மரியாதையான 5-வரி சுருக்கத்தை அனுப்பவும் — அவர்களின் “Confirmed” பதில் + UTR போதும்.',
      },
      {
        rank: 'படி 3 · எப்போதும் தயார் தனிப்பட்ட காப்பு',
        title: 'SHA-256 ஆதாரப் பெட்டகம்',
        body: 'உங்களுக்கு மட்டுமே தெரியும். புகைப்படம், வீடியோ & ரசீதுகளைச் சேமித்து ஒப்புதல் நிலையை முழுமையாகக் கண்காணிக்கவும்.',
      },
    ],
  },
  hub: {
    eyebrow: '14 துறைகள் · நேரடி அபாய சோதனை',
    titlePre: 'எந்த ஒப்பந்தத்தையும்',
    titleEm: 'பாதுகாக்கவும்',
    subtitle: 'துறையைத் தேர்ந்தெடுத்து, அபாயங்களைப் பார்த்து, விவரங்களைத் திருத்தி ஒரே திரையில் ஆதாரத்தைப் பூட்டுங்கள்.',
    myVaultBtn: 'பெட்டகம்',
    searchPlaceholder: 'தேடு (வாடகை, மூவர்ஸ், கார், கடன், திருமணம்…)',
    allCat: 'அனைத்தும் (14)',
    catHome: 'வீடு & வாழ்க்கை',
    catMoney: 'பணம் & சொத்து',
    catWork: 'வேலை & வணிகம்',
    catEvents: 'நிகழ்வு & பயணம்',
    riskLevel: 'அபாயம்',
    moneyExposed: 'ஆபத்தில்',
    moneyShielded: 'பாதுகாப்பு',
    advanceBalance: 'முன்பணம் / மீதி',
    scannerToggleOpen: 'வாட்ஸ்அப் கோட் / புகைப்படம் ஒட்டவும்',
    scannerToggleClose: 'ஸ்கேனரை மறை',
    scannerHint: 'விவரங்களைத் தானாக நிரப்பி மறைந்திருக்கும் அபாயங்களைக் காட்டும்.',
    uploadQuotePhoto: 'புகைப்படம்',
    scanQuoteNow: 'சோதனை செய்க',
    deepScanBtn: 'ஆழமான சோதனை',
    dealDetailsTitle: 'ஒப்பந்த விவரங்கள் & கோப்புகள்',
    dealDetailsSub: 'மாற்றங்கள் இணைப்பு, வாட்ஸ்அப் & பெட்டகத்தில் உடனுக்குடன் புதுப்பிக்கப்படும்.',
    yourNameLabel: 'உங்கள் பெயர்',
    dealTitleLabel: 'ஒப்பந்தத்தின் தலைப்பு',
    agreedTotalLabel: 'மொத்தத் தொகை',
    advancePctLabel: 'முன்பணம் %',
    handoverDateLabel: 'இலக்கு தேதி',
    utrLabel: 'பணம் UTR / குறிப்பு',
    attachMediaTitle: 'புகைப்படம், வீடியோ, அழைப்புப் பதிவு & ரசீதுகள்',
    attachMediaSub: 'புகைப்படம், வீடியோ, அழைப்புப் பதிவு அல்லது UPI ரசீது — உங்கள் சாதனத்தில் மட்டுமே பாதுகாப்பாகச் சேமிக்கப்படும்.',
    attachMediaBtn: 'கோப்பு சேர்',
    trapsTitle: 'கண்டறியப்பட்ட அபாயங்கள் & பாதுகாப்புகள்',
    trapsSub: 'பாதுகாப்பு விதிகளை இயக்கினால் ஒப்பந்தத்தில் தானாகச் சேரும்.',
    activateAllBtn: 'அனைத்தையும் இயக்கு',
    safeguardOn: 'பாதுகாப்பு உள்ளது',
    safeguardOff: 'பாதுகாப்பு சேர்',
    proofEyebrow: 'ஒருங்கிணைந்த ஆதாரப் பாதை',
    proofTitle: 'உறுதிப்படுத்தி சேமிக்கவும்',
    proofSub: 'முதலில் 1-தட்டல் இணைப்பைப் பயன்படுத்துங்கள்; தேவைப்பட்டால் வாட்ஸ்அப் அல்லது SMS மாற்று வழிக்கு மாறலாம்.',
    stepVault: 'தனிப்பட்ட காப்பு',
    stepConfirm: 'இருதரப்பு உறுதி',
    stepTrack: 'பெட்டக கண்காணிப்பு',
    recLinkLabel: 'சிறந்தது · இருவரும் ஒப்புதல்',
    recLinkDesc: 'அனைத்து பாதுகாப்பு விதிகளுடன் 1-தட்டல் ஒப்புதல் இணைப்பை உருவாக்கும். கணக்கு தேவையில்லை.',
    recLinkBtn: '1-தட்டல் இணைப்பு உருவாக்கு',
    fallbackWaToggle: 'இணைப்பைத் திறக்க மாட்டார்களா? வாட்ஸ்அப் சுருக்கம்',
    fallbackWaDesc: 'விரைவான மாற்று வழி — “Confirmed” பதில் + UTR வலுவான எழுத்துப்பூர்வ ஆதாரம்.',
    openWaBtn: 'வாட்ஸ்அப்பில் அனுப்பு',
    copyWaBtn: 'நகலெடு',
    copied: 'நகலெடுக்கப்பட்டது',
    fallbackSmsToggle: 'வாட்ஸ்அப் இல்லையா? SMS / மின்னஞ்சல் நகலெடு',
    fallbackSmsDesc: 'SMS/மின்னஞ்சலில் அனுப்பி, கீழே தனிப்பட்ட பெட்டகத்தில் சேமிக்கவும்.',
    copySmsBtn: 'உரை நகலெடு',
    vaultAlwaysTitle: 'தனிப்பட்ட பெட்டக காப்பு (உங்களுக்கு மட்டும்)',
    vaultAlwaysDesc: 'விவரங்கள், புகைப்படம், வீடியோ & அழைப்புப் பதிவுகளை இந்தச் சாதனத்தில் பாதுகாப்பாகச் சேமிக்கும்.',
    saveVaultBtn: 'பெட்டகத்தில் சேமி',
    waLangLabel: 'செய்தி மொழி',
    statusSavedMsg: 'தனிப்பட்ட பெட்டகத்தில் சேமிக்கப்பட்டது.',
  },
  vault: {
    eyebrow: 'தனிப்பட்ட ஆதாரப் பெட்டகம் · உங்களுக்கு மட்டும்',
    titlePre: 'உங்கள் தனிப்பட்ட ஆதார வரிசை —',
    titleEm: 'வாக்குறுதி மீறப்பட்டால் தயார்.',
    subtitle: 'புகைப்படங்கள், வீடியோக்கள், அழைப்புப் பதிவுகள் & UTR உங்கள் சாதனத்தில் மட்டுமே பாதுகாப்பாக இருக்கும்.',
    scanNewQuote: 'புதிய ஒப்பந்தம்',
    newDealVault: 'புதிய பெட்டகம்',
    privateVaultsStat: 'ஒப்பந்தங்கள்',
    sealedRecordsStat: 'பதிவுகள்',
    yourDealVaults: 'உங்கள் சேமித்த ஒப்பந்தங்கள்',
    editDetails: 'விவரங்களைத் திருத்து',
    doneEditing: 'முடிந்தது',
    chainVerified: 'மாற்றமற்ற பதிவு',
    chainTampered: 'மாற்றம் கண்டறியப்பட்டது',
    reverify: 'மறுசரிபார்ப்பு',
    tabTimeline: 'காலவரிசை',
    tabAddProof: '+ ஆதாரம் சேர்',
    tabDisputes: 'புகார் (5)',
    proofProgressLabel: 'நிலை',
    proofStates: {
      vault_only: 'தனிப்பட்ட சேமிப்பு',
      link_sent: 'இணைப்பு அனுப்பப்பட்டது',
      whatsapp_sent: 'பதிலுக்குக் காத்திருக்கிறது',
      confirmed: 'இருவரும் ஒப்புக்கொண்டனர்',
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
    disputeHeading: '5-நிலை புகார் & சட்ட நடவடிக்கை',
    copyNotice: 'நோட்டீஸை நகலெடு',
    sendWa: 'வாட்ஸ்அப்பில் அனுப்பு',
    exportDossier: 'சட்ட ஆதாரக் கோப்பைப் பதிவிறக்கு',
    recordVoiceBtn: 'குரல் குறிப்பு பதிவு',
    stopVoiceBtn: 'நிறுத்து',
    proofCodeToggle: 'சரிபார்ப்புக் குறியீடு',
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
    quickFillBtn: '30-வினாடி நிரப்பு',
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
    eyebrow: '14 श्रेणियाँ · कोट ट्रैप स्कैनर · प्राइवेट एविडेंस वॉल्ट',
    heroPre: '30 सेकंड में हर सौदा पक्का करें —',
    heroEm: 'भले ही सामने वाला कॉन्ट्रैक्ट साइन न करे।',
    tagline:
      'किराया डिपॉज़िट, पैकर्स-मूवर्स, शादी, होम रिपेयर, पुरानी गाड़ी, उधार और क्लाइंट काम सुरक्षित करें। छुपे ट्रैप पकड़ें और 1-टैप लिंक, व्हाट्सएप या प्राइवेट वॉल्ट से सबूत लॉक करें।',
    ctaPrimarySignedOut: 'सौदा सुरक्षित करें (14 श्रेणियाँ)',
    ctaPrimarySignedIn: 'मेरा वर्कस्पेस खोलें',
    ctaDraft: 'एग्रीमेंट बनाएं',
    ctaAllVerticals: 'सभी 14 श्रेणियाँ',
    ctaVault: 'प्राइवेट वॉल्ट',
    fineNoAccount: 'बिना साइन-अप के मुफ़्त शुरू करें — कोट स्कैन करें या फ़ोटो/वीडियो लोकली सेव करें। क्लाउड सिंक चाहिए?',
    fineCreateAccount: 'मुफ़्त खाता बनाएं',
    scenariosEyebrow: 'रोज़मर्रा के बड़े सौदे',
    scenariosPre: 'जहाँ ज़ुबानी वादे',
    scenariosEm: 'आपका पैसा डुबोते हैं',
    verticalsEyebrow: '14 श्रेणियाँ · लाइव ट्रैप रडार',
    verticalsHeading: 'कोई भी सौदा चुनें, कोट स्कैन करें और शर्तें लॉक करें',
    openAllDeals: 'सभी सौदे खोलें',
    ladderEyebrow: 'एक यूनिफाइड प्रूफ प्रोसेस',
    ladderPre: 'सबसे मज़बूत सबूत पहले —',
    ladderEm: 'मना करने पर तुरंत फ़ॉलबैक',
    utilVault: 'प्राइवेट वॉल्ट और विवाद',
    utilMsme: 'MSME ब्याज कैलकुलेटर',
    utilVerify: 'रसीद सत्यापित करें',
    ctaEndPre: 'शर्तें लॉक करें सिर्फ़',
    ctaEndEm: '30 सेकंड में।',
    ctaEndSub: 'एडवांस पैसे भेजने से पहले।',
    ctaEndBtn: 'अभी सौदा सुरक्षित करें',
    scenarios: [
      {
        eyebrow: 'किराया और डिपॉज़िट',
        title: 'मनमाने पेंटिंग और डिपॉज़िट कटौती को रोकें',
        body: 'मकान मालिक की शर्तें जांचें, मूव-इन फ़ोटो/वीडियो जोड़ें और पहले दिन का रिकॉर्ड तुरंत कन्फ़र्म कराएं।',
        cta: 'किराया शर्तें जांचें',
      },
      {
        eyebrow: 'शादी और इवेंट्स',
        title: 'हर फंक्शन, वेंडर और एडवांस एक जगह लॉक करें',
        body: 'सगाई, मेहंदी, हल्दी, संगीत, शादी और रिसेप्शन — वेंडर फ़ोन नंबर, एडवांस और प्लेट कैप 1-टैप में कन्फ़र्म करें।',
        cta: 'इवेंट हब खोलें',
      },
      {
        eyebrow: 'मूवर्स, पुरानी कार और उधार',
        title: 'कोई भी व्हाट्सएप कोट 30 सेकंड में स्कैन करें',
        body: 'लोडिंग के बाद मूवर्स की ज़बरदस्ती, पुरानी कार RC ट्रैप, कोचिंग EMI और दोस्त के उधार के जोखिम पहले ही पकड़ें।',
        cta: 'सभी 14 श्रेणियाँ देखें',
      },
      {
        eyebrow: 'प्राइवेट वॉल्ट और विवाद',
        title: 'SHA-256 सबूत और 5-स्टेज एस्केलेशन',
        body: 'फ़ोटो, वीडियो और UTR अपने डिवाइस पर प्राइवेट रखें और ज़रूरत पड़ने पर 5-स्टेज कानूनी नोटिस या ई-दाखिल पैक बनाएं।',
        cta: 'प्राइवेट वॉल्ट खोलें',
      },
    ],
    ladder: [
      {
        rank: 'स्टेप 1 · सर्वश्रेष्ठ (दोनों की मंज़ूरी)',
        title: '1-टैप रिव्यू लिंक',
        body: 'सबसे मज़बूत सबूत। एक साफ़ लिंक भेजें जिस पर सामने वाला बिना अकाउंट बनाए कीमत और शर्तें कन्फ़र्म करे।',
      },
      {
        rank: 'स्टेप 2 · तेज़ फ़ॉलबैक',
        title: 'व्हाट्सएप या SMS रीकैप',
        body: 'अगर वे लिंक न खोलें, तो 1 टैप में हिन्दी, तमिल या अंग्रेज़ी में विनम्र 5-लाइन मैसेज भेजें — उनका “Confirmed” रिप्लाई + UTR काफ़ी है।',
      },
      {
        rank: 'स्टेप 3 · हमेशा तैयार प्राइवेट बैकअप',
        title: 'SHA-256 एविडेंस वॉल्ट',
        body: 'सिर्फ़ आपको दिखता है। फ़ोटो, वीडियो और रसीदें डिवाइस पर सील करें और कन्फ़र्मेशन स्टेटस ट्रैक करें।',
      },
    ],
  },
  hub: {
    eyebrow: '14 श्रेणियाँ · लाइव ट्रैप रडार',
    titlePre: 'हर सौदे को',
    titleEm: 'सुरक्षित करें',
    subtitle: 'सौदा चुनें, छुपे ट्रैप देखें, शर्तें एडिट करें, फ़ोटो/वीडियो जोड़ें और एक ही स्क्रीन में सबूत लॉक करें।',
    myVaultBtn: 'प्राइवेट वॉल्ट',
    searchPlaceholder: 'सौदा खोजें (किराया, मूवर्स, कार, उधार, शादी…)',
    allCat: 'सभी (14)',
    catHome: 'घर और जीवन',
    catMoney: 'पैसा और संपत्ति',
    catWork: 'काम और व्यापार',
    catEvents: 'इवेंट और यात्रा',
    riskLevel: 'जोखिम स्कोर',
    moneyExposed: 'जोखिम में राशि',
    moneyShielded: 'सुरक्षित राशि',
    advanceBalance: 'एडवांस / बकाया',
    scannerToggleOpen: 'ऑटो-फ़िल के लिए व्हाट्सएप कोट या फ़ोटो पेस्ट करें',
    scannerToggleClose: 'कोट स्कैनर छुपाएं',
    scannerHint: 'नीचे के विवरण अपने आप भरता है और छुपे ट्रैप तुरंत दिखाता है।',
    uploadQuotePhoto: 'फ़ोटो अपलोड करें',
    scanQuoteNow: 'कोट स्कैन करें',
    deepScanBtn: 'डीप स्कैन',
    dealDetailsTitle: 'सौदे का विवरण और सबूत फ़ाइलें',
    dealDetailsSub: 'यहाँ किया गया हर बदलाव आपके लिंक, व्हाट्सएप रीकैप और प्राइवेट वॉल्ट में तुरंत अपडेट होता है।',
    yourNameLabel: 'आपका नाम',
    dealTitleLabel: 'यह सौदा किस बारे में है?',
    agreedTotalLabel: 'कुल तय राशि',
    advancePctLabel: 'एडवांस %',
    handoverDateLabel: 'तारीख़',
    utrLabel: 'पेमेंट UTR / रेफ़रेंस',
    attachMediaTitle: 'फ़ोटो, वीडियो, कॉल रिकॉर्डिंग और रसीदें (सिर्फ़ आपके डिवाइस पर)',
    attachMediaSub: 'मूव-इन वीडियो, दीवार की फ़ोटो, कॉल रिकॉर्डिंग, वॉइस नोट या UPI स्क्रीनशॉट — आपके डिवाइस पर प्राइवेट सेव।',
    attachMediaBtn: 'फ़ाइलें जोड़ें',
    trapsTitle: 'पहचाने गए ट्रैप और सुरक्षा शर्तें',
    trapsSub: 'सुरक्षा शर्तें चालू करें ताकि वे आपके समझौते में अपने आप जुड़ जाएं।',
    activateAllBtn: 'सभी चालू करें',
    safeguardOn: 'सुरक्षा सक्रिय',
    safeguardOff: 'सुरक्षा जोड़ें',
    proofEyebrow: 'यूनिफाइड प्रूफ प्रोसेस',
    proofTitle: 'एक ही फ्लो में कन्फ़र्म और सेव करें',
    proofSub: 'सबसे मज़बूत विकल्प से शुरू करें। अगर वे लिंक न खोलें या व्हाट्सएप न हो, तो 1 टैप में फ़ॉलबैक करें जबकि प्राइवेट वॉल्ट सब ट्रैक रखेगा।',
    stepVault: 'प्राइवेट बैकअप',
    stepConfirm: 'आपसी कन्फ़र्मेशन',
    stepTrack: 'वॉल्ट में ट्रैक',
    recLinkLabel: 'सर्वश्रेष्ठ · दोनों पक्ष कन्फ़र्म करें',
    recLinkDesc: 'सभी सुरक्षा शर्तों के साथ 1-टैप रिव्यू लिंक बनाता है। सामने वाले को अकाउंट की ज़रूरत नहीं।',
    recLinkBtn: '1-टैप रिव्यू लिंक बनाएं और भेजें',
    fallbackWaToggle: 'लिंक नहीं खोलेंगे? व्हाट्सएप रीकैप भेजें',
    fallbackWaDesc: 'मकान मालिक, मूवर्स और लोकल वेंडर्स के लिए तेज़ फ़ॉलबैक। उनका “Confirmed” रिप्लाई + UTR पक्का सबूत है।',
    openWaBtn: 'व्हाट्सएप पर भेजें',
    copyWaBtn: 'मैसेज कॉपी करें',
    copied: 'कॉपी हो गया',
    fallbackSmsToggle: 'व्हाट्सएप नहीं है या जवाब नहीं दे रहे? SMS / ईमेल कॉपी करें',
    fallbackSmsDesc: 'व्हाट्सएप के बिना भी काम करता है। SMS/ईमेल से भेजें और नीचे प्राइवेट वॉल्ट में रिकॉर्ड सेव कर लें।',
    copySmsBtn: 'सादा टेक्स्ट कॉपी करें',
    vaultAlwaysTitle: 'हमेशा उपलब्ध प्राइवेट बैकअप (सिर्फ़ आपके लिए)',
    vaultAlwaysDesc: 'आपके विवरण, शर्तें, फ़ोटो, वीडियो और कॉल रिकॉर्डिंग इस डिवाइस पर प्राइवेट सेव करता है।',
    saveVaultBtn: 'प्राइवेट वॉल्ट में सेव और ट्रैक करें',
    waLangLabel: 'मैसेज की भाषा',
    statusSavedMsg: 'कन्फ़र्मेशन ट्रैकिंग के साथ प्राइवेट वॉल्ट में सेव हो गया।',
  },
  vault: {
    eyebrow: 'प्राइवेट एविडेंस वॉल्ट · सिर्फ़ आप देख सकते हैं',
    titlePre: 'आपकी प्राइवेट सबूत टाइमलाइन —',
    titleEm: 'वादा टूटने पर तुरंत तैयार।',
    subtitle: 'फ़ोटो, वीडियो, कॉल रिकॉर्डिंग, वॉइस नोट और UTR आपके डिवाइस पर प्राइवेट रहते हैं जब तक आप विवाद फ़ाइल डाउनलोड न करें।',
    scanNewQuote: 'नया सौदा सुरक्षित करें',
    newDealVault: 'नया वॉल्ट',
    privateVaultsStat: 'सौदे',
    sealedRecordsStat: 'रिकॉर्ड',
    yourDealVaults: 'आपके सेव किए गए सौदे',
    editDetails: 'विवरण एडिट करें',
    doneEditing: 'एडिट पूरा',
    chainVerified: 'रिकॉर्ड सुरक्षित',
    chainTampered: 'बदलाव पाया गया',
    reverify: 'फिर से जांचें',
    tabTimeline: 'टाइमलाइन',
    tabAddProof: '+ सबूत जोड़ें',
    tabDisputes: 'विवाद (5)',
    proofProgressLabel: 'स्टेटस',
    proofStates: {
      vault_only: 'प्राइवेट सेव किया गया',
      link_sent: 'रिव्यू लिंक भेजा गया',
      whatsapp_sent: 'जवाब का इंतज़ार',
      confirmed: 'दोनों की सहमति',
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
    disputeHeading: '5-स्टेज विवाद एस्केलेटर',
    copyNotice: 'नोटिस कॉपी करें',
    sendWa: 'व्हाट्सएप पर भेजें',
    exportDossier: 'कानूनी विवाद पैक डाउनलोड करें',
    recordVoiceBtn: 'वॉइस नोट रिकॉर्ड करें',
    stopVoiceBtn: 'रोकें',
    proofCodeToggle: 'सत्यापन कोड',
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
    quickFillBtn: '30-सेकंड क्विक-फ़िल',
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
      `• இலக்கு தேதி: ${date}`,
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
      `• तय तारीख़: ${date}`,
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
    `• Target Date: ${date}`,
  ];
  if (safeguards.length > 0) {
    lines.push('', 'Key agreed terms:');
    for (const s of safeguards.slice(0, 4)) lines.push(`✓ ${s}`);
  }
  lines.push('', 'Please reply "Confirmed" so we both have this saved. Thanks! (ContractLock record)');
  return lines.join('\n');
}
