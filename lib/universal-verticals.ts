import {formatMoney} from './currency';
import {blank, itemLine, type Item, type Scope} from './scope';

export type VerticalCategory = 'Home & Life' | 'Money & Assets' | 'Work & Business' | 'Events & Travel';

export type VerticalId =
  | 'housing-rent'
  | 'weddings-events'
  | 'interiors-trades'
  | 'packers-movers'
  | 'used-vehicles-resale'
  | 'personal-loans-iou'
  | 'freelance-creators'
  | 'domestic-care'
  | 'healthcare-wellness'
  | 'education-coaching'
  | 'travel-villas'
  | 'b2b-wholesale'
  | 'cofounders-collabs'
  | 'pets-boarding';

export type VerticalTrap = {
  id: string;
  title: string;
  severity: 'high' | 'medium';
  /** Fraction of total deal value typically exposed if this trap triggers (0.05 to 0.6). */
  exposurePct: number;
  /** Regexes that indicate the predatory clause is explicitly present. */
  patterns: RegExp[];
  /** Optional regexes whose ABSENCE indicates a dangerous missing safeguard. */
  missingUnless?: RegExp[];
  whyItHurts: string;
  lawOrNorm: string;
  safeguardId: string;
  safeguardLabel: string;
  safeguardClause: string;
};

export type UniversalVertical = {
  id: VerticalId;
  name: string;
  shortName: string;
  /** What the work is called on the agreement until the person names it. */
  workName: string;
  category: VerticalCategory;
  tagline: string;
  powerAsymmetry: string;
  userRole: string;
  counterpartyRole: string;
  /** The person writing the deal is the one paying (a tenant, a host, a buyer, a lender handing over the loan). */
  userPays?: boolean;
  keywords: string[];
  defaultDeal: {
    partyName: string;
    subject: string;
    amountINR: number;
    amountUSD: number;
    advancePct: number;
    sampleMessyQuote: string;
  };
  traps: VerticalTrap[];
};

export const VERTICAL_CATEGORIES: VerticalCategory[] = [
  'Home & Life',
  'Money & Assets',
  'Work & Business',
  'Events & Travel',
];

export const UNIVERSAL_VERTICALS: UniversalVertical[] = [
  {
    id: 'housing-rent',
    name: 'Renting, PG & Security Deposits',
    shortName: 'Rent & Deposits',
    workName: 'Flat or room rent',
    category: 'Home & Life',
    tagline: 'Stop arbitrary painting deductions, lock-in forfeitures & deposit ghosting.',
    powerAsymmetry: 'Landlords and brokers hold 2–10 months of cash deposit and rarely amend standard broker leases.',
    userRole: 'Tenant',
    userPays: true,
    counterpartyRole: 'Landlord / Owner',
    keywords: ['rent', 'landlord', 'tenant', 'deposit', 'painting', 'flat', 'apartment', 'lease', 'bhk', 'pg', 'hostel', 'brokerage'],
    defaultDeal: {
      partyName: 'Rajesh Sharma (Owner)',
      subject: 'Flat 402, Palm Grove Residency — 11-Month Leave & License',
      amountINR: 150000,
      amountUSD: 2800,
      advancePct: 100,
      sampleMessyQuote:
        'Hi beta, rent is 28,000/mo and security deposit is Rs 1,50,000. Mandatory 1 month rent will be deducted for painting at move out. Entire deposit forfeited if leaving before 6 months lock in. Deposit refund within 60 days after inspection as per owner discretion.',
    },
    traps: [
      {
        id: 'rent-blanket-painting',
        title: 'Blanket painting / cleaning deduction',
        severity: 'high',
        exposurePct: 0.25,
        patterns: [/mandatory.*paint|1\s*month.*paint|deduct.*paint|deep\s*clean.*deduct/i],
        whyItHurts: 'Turns ordinary wear and tear into an automatic 1-month fee even when you leave the flat spotless.',
        lawOrNorm: 'Model Tenancy Act & Contract Act s.74 (India) / CA AB 12 & NY GOL §7-108 (US): only actual itemized damage beyond normal wear.',
        safeguardId: 'sg-rent-wear',
        safeguardLabel: 'Exclude normal wear & require itemized bills',
        safeguardClause: 'Normal wear and tear is excluded. Any deduction from the security deposit requires actual third-party repair bills against the Day-1 move-in photo baseline.',
      },
      {
        id: 'rent-total-forfeiture',
        title: '100% deposit forfeiture / vague owner discretion',
        severity: 'high',
        exposurePct: 0.45,
        patterns: [/forfeit|sole\s*discretion|owner\s*discretion|non[- ]?refundable/i],
        whyItHurts: 'Penalties unrelated to actual loss are routinely used to swallow the entire security deposit.',
        lawOrNorm: 'Indian Contract Act s.74 voids unconscionable penalties; only reasonable actual loss is recoverable.',
        safeguardId: 'sg-rent-refund-deadline',
        safeguardLabel: 'Lock 14-day refund deadline & key handover receipt',
        safeguardClause: 'Security deposit shall be refunded via bank transfer/UPI within 14 calendar days of key handover, less only documented unpaid utilities or billed damage.',
      },
      {
        id: 'rent-no-baseline',
        title: 'No Day-1 move-in photo & meter baseline',
        severity: 'medium',
        exposurePct: 0.15,
        patterns: [],
        missingUnless: [/photo|video|move[- ]?in.*condition|baseline|meter\s*reading/i],
        whyItHurts: 'Without timestamped move-in proof, pre-existing scuffs, broken latches, or seepage get blamed on you at exit.',
        lawOrNorm: 'Dated photos can be used as evidence, in India with a BSA s.63 certificate.',
        safeguardId: 'sg-rent-baseline',
        safeguardLabel: 'Keep dated Day-1 photos & meter readings',
        safeguardClause: 'Both parties acknowledge the timestamped Day-1 move-in photo & utility meter record as the sole condition baseline for move-out inspection.',
      },
    ],
  },
  {
    id: 'packers-movers',
    name: 'Packers, Movers & Relocation',
    shortName: 'Packers & Movers',
    workName: 'House move',
    category: 'Home & Life',
    tagline: 'Prevent the classic "double the price after loading the truck" trap.',
    powerAsymmetry: 'Once your household goods are locked inside their truck, shady movers demand 2–3× extra for "volume/GST/unloading".',
    userRole: 'Customer',
    userPays: true,
    counterpartyRole: 'Relocation Company',
    keywords: ['packers', 'movers', 'shifting', 'relocation', 'truck', 'tempo', 'carton', 'household', 'luggage', 'storage', 'warehouse'],
    defaultDeal: {
      partyName: 'SwiftLine Packers & Movers',
      subject: '2BHK Door-to-Door Relocation — Bengaluru to Pune',
      amountINR: 34000,
      amountUSD: 2400,
      advancePct: 25,
      sampleMessyQuote:
        'Sir quote is Rs 34,000 approx for 2BHK shifting. Final amount based on actual volume and weight after loading. GST, toll, society unloading and floor charges extra as actuals. No liability for fragile items or transit delay.',
    },
    traps: [
      {
        id: 'movers-post-load-hike',
        title: 'Open-ended "final weight/volume after loading" price hike',
        severity: 'high',
        exposurePct: 0.5,
        patterns: [/after\s*load|actual\s*(volume|weight)|approx|subject\s*to\s*change|as\s*actuals/i],
        whyItHurts: 'With everything you own on their truck, you cannot refuse a higher price.',
        lawOrNorm: 'Consumer Protection Act (unfair trade practice) & US FMCSA binding-estimate standards.',
        safeguardId: 'sg-movers-fixed-cap',
        safeguardLabel: 'Lock all-inclusive ceiling price before truck loads',
        safeguardClause: 'The total door-to-door price (packing, loading, transport, toll, GST, unloading & reassembly) is fixed for the listed inventory. No price revision is valid after loading begins.',
      },
      {
        id: 'movers-zero-liability',
        title: 'Blanket zero-liability for transit damage or delay',
        severity: 'high',
        exposurePct: 0.3,
        patterns: [/no\s*liability|not\s*responsible|owner.?s\s*risk|no\s*claim/i],
        whyItHurts: 'If something breaks or arrives weeks late, the loss is yours.',
        lawOrNorm: 'Carriage by Road Act / Consumer Forums invalidate blanket negligence disclaimers.',
        safeguardId: 'sg-movers-transit-cover',
        safeguardLabel: 'Bind delivery window & pre-pack photo inventory',
        safeguardClause: 'Delivery is guaranteed within the agreed window. Pre-packing photos establish item condition; transit damage or missing cartons will be reimbursed or settled via declared transit insurance.',
      },
      {
        id: 'movers-payment-before-unload',
        title: 'No balance-on-unloading safeguard',
        severity: 'medium',
        exposurePct: 0.2,
        patterns: [],
        missingUnless: [/on\s*delivery|after\s*unload|balance.*unloading/i],
        whyItHurts: 'Demanding 100% payment while goods are still locked in the truck removes all leverage for safe unloading.',
        lawOrNorm: 'Industry best practice: max 20–30% booking/loading, remaining 70% only upon arrival and intact unloading.',
        safeguardId: 'sg-movers-split',
        safeguardLabel: 'Pay 70% balance only after delivery & carton count',
        safeguardClause: 'Booking/loading advance is capped at 25%. The remaining 75% balance is payable strictly after delivery, unloading, and verified carton count at destination.',
      },
    ],
  },
  {
    id: 'weddings-events',
    name: 'Weddings & Multi-Vendor Events',
    shortName: 'Weddings & Events',
    workName: 'Event booking',
    category: 'Events & Travel',
    tagline: 'Lock extra-plate caps, venue corkage, overtime & 100% advance traps across sub-events.',
    powerAsymmetry: 'A wedding date cannot be moved, so caterers, venues, and decor teams inflate last-minute extras.',
    userRole: 'Host / Family',
    userPays: true,
    counterpartyRole: 'Event Vendor / Venue',
    keywords: ['wedding', 'marriage', 'catering', 'plate', 'banquet', 'mehendi', 'haldi', 'sangeet', 'reception', 'decor', 'photographer', 'dj', 'makeup'],
    defaultDeal: {
      partyName: 'Royal Saffron Catering & Banquets',
      subject: 'Reception Dinner — 300 Guaranteed Plates + Live Counters',
      amountINR: 360000,
      amountUSD: 9500,
      advancePct: 50,
      sampleMessyQuote:
        'Confirmed for 300 guests at Rs 1,200/plate. 100% advance non-refundable under any circumstances. Extra plates billed at 1.5x spot rate. Generator, corkage, kitchen cleaning and late-night overtime extra as decided on event night.',
    },
    traps: [
      {
        id: 'wed-extra-plate',
        title: 'Unverified extra-plate & hidden night-of surcharges',
        severity: 'high',
        exposurePct: 0.3,
        patterns: [/1\.5x|spot\s*rate|extra\s*as\s*decided|corkage|generator.*extra|overtime\s*extra/i],
        whyItHurts: 'On the night nobody counts plates or hours, and you see the extra bill the next day.',
        lawOrNorm: 'Joint plate counter sign-off + pre-agreed per-unit rate card prevents post-event billing disputes.',
        safeguardId: 'sg-wed-plate-cap',
        safeguardLabel: 'Lock extra-plate rate & joint headcount sign-off',
        safeguardClause: 'Extra plates beyond guarantee are billed at the same base plate rate (never surge pricing) and only when verified jointly by host representative and catering captain.',
      },
      {
        id: 'wed-100-nonrefundable',
        title: '100% non-refundable advance even on reschedule or vendor failure',
        severity: 'high',
        exposurePct: 0.45,
        patterns: [/100%.*non[- ]?refundable|non[- ]?refundable\s*under\s*any|no\s*refund/i],
        whyItHurts: 'If a family emergency forces a date shift—or if the vendor cancels—you lose everything paid.',
        lawOrNorm: 'Indian Contract Act s.74 & Consumer Protection: forfeiture must reflect actual proven expense, not a windfall.',
        safeguardId: 'sg-wed-refund-slab',
        safeguardLabel: 'Add reschedule credit & vendor-cancellation refund',
        safeguardClause: 'One free date reschedule with 30+ days notice; if the vendor cancels or fails to deliver, 100% of advances paid are refunded within 7 days.',
      },
      {
        id: 'wed-holdback',
        title: 'No post-delivery / post-event holdback',
        severity: 'medium',
        exposurePct: 0.2,
        patterns: [],
        missingUnless: [/after\s*event|on\s*delivery|holdback|album\s*delivery/i],
        whyItHurts: 'Paying 100% before the event or before edited photos/videos arrive leads to months of chasing.',
        lawOrNorm: 'Keep 15–20% payable upon clean event completion or final gallery/album delivery.',
        safeguardId: 'sg-wed-holdback',
        safeguardLabel: 'Hold 20% balance until completion / final delivery',
        safeguardClause: 'At least 20% of the total fee is held back and released within 48 hours of satisfactory event completion or final edited media delivery.',
      },
    ],
  },
  {
    id: 'interiors-trades',
    name: 'Home Interiors, Renovation & Trades',
    shortName: 'Interiors & Trades',
    workName: 'Interior work',
    category: 'Home & Life',
    tagline: 'Lock plywood/hardware brands, BOQ quantities & a 15% snag-list holdback.',
    powerAsymmetry: 'Contractors swap BWP plywood or branded hinges mid-work and inflate "billed as actuals" civil extras.',
    userRole: 'Homeowner',
    userPays: true,
    counterpartyRole: 'Interior Contractor / Builder',
    keywords: ['interior', 'renovation', 'carpenter', 'plywood', 'kitchen', 'wardrobe', 'plumber', 'electrician', 'boq', 'false ceiling', 'tiles', 'contractor'],
    defaultDeal: {
      partyName: 'Studio Craft Interiors',
      subject: '3BHK Modular Kitchen, Wardrobes & False Ceiling BOQ',
      amountINR: 680000,
      amountUSD: 24000,
      advancePct: 50,
      sampleMessyQuote:
        'Total estimate Rs 6.8L for modular kitchen and 3 wardrobes. 50% booking advance, 40% before factory dispatch, 10% on delivery. Equivalent plywood and fittings will be used based on availability. Civil and electrical billed as actuals.',
    },
    traps: [
      {
        id: 'int-equivalent-swap',
        title: '"Equivalent brand / based on availability" material downgrade',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/equivalent|or\s*similar|based\s*on\s*availability|subject\s*to\s*stock/i],
        whyItHurts: 'Lets contractors substitute cheap commercial ply or unbranded channels while charging you Century/Hettich rates.',
        lawOrNorm: 'Named brand + grade + thickness specification is required to prove breach of quality.',
        safeguardId: 'sg-int-brand-lock',
        safeguardLabel: 'Lock exact material brands, grades & thicknesses',
        safeguardClause: 'Exact specified brands, grades (e.g. IS:710 BWP plywood, Hettich/Hafele soft-close hardware) and laminate codes are mandatory; any substitution requires prior written owner approval.',
      },
      {
        id: 'int-actuals',
        title: 'Uncapped "billed as actuals" civil/electrical extras',
        severity: 'high',
        exposurePct: 0.25,
        patterns: [/as\s*actuals|extra\s*work.*charged|variations\s*billed/i],
        whyItHurts: 'Changes agreed by word of mouth turn into a large bill just before handover.',
        lawOrNorm: 'Written priced change orders before execution prevent unauthorized cost overruns.',
        safeguardId: 'sg-int-change-order',
        safeguardLabel: 'Require written priced approval before any extra work',
        safeguardClause: 'No extra civil, electrical, or carpentry work is billable unless priced and approved in writing (via WhatsApp or change order) before execution.',
      },
      {
        id: 'int-snag-holdback',
        title: 'Front-loaded payments with no snag-list holdback',
        severity: 'medium',
        exposurePct: 0.15,
        patterns: [/90%.*dispatch|before\s*installation|100%.*delivery/i],
        missingUnless: [/snag|handover.*15%|retention/i],
        whyItHurts: 'Once 90–100% is paid before installation finishes, contractors vanish with misaligned doors and leaking joints.',
        lawOrNorm: 'Standard interior contract protection: retain 15% until joint snag-list closure.',
        safeguardId: 'sg-int-snag',
        safeguardLabel: 'Retain 15% until joint snag-list handover sign-off',
        safeguardClause: '15% of the total BOQ value is held back until full installation, deep cleaning, and written sign-off on the joint snag checklist.',
      },
    ],
  },
  {
    id: 'used-vehicles-resale',
    name: 'Used Vehicles & High-Value Resale',
    shortName: 'Used Cars & Resale',
    workName: 'Used vehicle sale',
    category: 'Money & Assets',
    tagline: 'Lock odometer truth, pending challan clearance, RC transfer & escrow handover.',
    powerAsymmetry: 'Private car/bike/camera/watch deals happen over cash/UPI with verbal "no accident, zero challan" promises.',
    userRole: 'Buyer',
    userPays: true,
    counterpartyRole: 'Seller',
    keywords: ['car', 'bike', 'scooter', 'vehicle', 'odometer', 'rc transfer', 'challan', 'accident', 'iphone', 'macbook', 'camera', 'watch', 'used', 'second hand'],
    defaultDeal: {
      partyName: 'Vikram Nair (Seller)',
      subject: '2021 Hyundai Creta SX — KA-01-MX-4821 (42,500 km)',
      amountINR: 1120000,
      amountUSD: 14500,
      advancePct: 10,
      sampleMessyQuote:
        'Brother vehicle is sold strictly as-is where-is. Token Rs 1,00,000 non-refundable. RC transfer is buyer responsibility after full payment. Seller not responsible for any issues, challans, or loan clearance delays later.',
    },
    traps: [
      {
        id: 'veh-as-is-liens',
        title: 'Blanket "as-is" hiding unpaid challans, flood/accident or active loan',
        severity: 'high',
        exposurePct: 0.4,
        patterns: [/as[- ]?is|not\s*responsible.*(challan|loan|issue)|no\s*guarantee/i],
        whyItHurts: 'Unpaid fines, a running loan or a changed odometer become the buyer’s problem.',
        lawOrNorm: 'Sale of Goods Act implied title warranty: seller must deliver clean, unencumbered title free of prior liabilities.',
        safeguardId: 'sg-veh-clean-title',
        safeguardLabel: 'Warrant clean title, zero prior challans & genuine odometer',
        safeguardClause: 'Seller warrants the vehicle has a genuine odometer reading, zero undisclosed major structural/flood damage, and all traffic challans, taxes, and hypothecation prior to handover date are cleared by Seller.',
      },
      {
        id: 'veh-rc-holdback',
        title: 'Full payment before Form 29/30 & RC transfer filing',
        severity: 'high',
        exposurePct: 0.25,
        patterns: [/buyer\s*responsibility\s*after\s*full|full\s*payment.*before.*rc/i],
        missingUnless: [/form\s*29|form\s*30|rc\s*transfer.*holdback|noc/i],
        whyItHurts: 'If the seller stops answering OTPs for Parivahan / RTO transfer, you cannot legally transfer ownership.',
        lawOrNorm: 'Hold 10–15% until RTO Form 29/30 / Parivahan Aadhaar e-KYC transfer receipt is generated.',
        safeguardId: 'sg-veh-rc-holdback',
        safeguardLabel: 'Hold 10% until RTO / RC transfer receipt is filed',
        safeguardClause: '10% of the sale price is released only upon delivery of signed Form 29/30, NOC/loan closure letter, and official RTO/Parivahan RC transfer filing receipt.',
      },
    ],
  },
  {
    id: 'personal-loans-iou',
    name: 'Personal Loans, Friend IOUs & Split Costs',
    shortName: 'Personal IOUs',
    workName: 'Personal loan',
    category: 'Money & Assets',
    tagline: 'Lend to friends, family, or roommates politely — with clear repayment dates & UTR proof.',
    powerAsymmetry: 'Informal loans fail because nobody wants to look awkward asking for a legal contract, so dates stay vague forever.',
    userRole: 'Lender',
    userPays: true,
    counterpartyRole: 'Borrower',
    keywords: ['loan', 'lend', 'borrow', 'iou', 'friend', 'relative', 'repay', 'repayment', 'return money', 'split', 'flatmate', 'roommate', 'udhaar'],
    defaultDeal: {
      partyName: 'Arjun Mehta',
      subject: 'Short-Term Personal Loan — Medical / Bridge Support',
      amountINR: 120000,
      amountUSD: 2500,
      advancePct: 100,
      sampleMessyQuote:
        'Bro please send Rs 1,20,000 on UPI today, really urgent. I will return it as soon as my bonus or client money comes in, dont worry we are family.',
    },
    traps: [
      {
        id: 'iou-no-date',
        title: 'Vague "as soon as money comes in" — zero fixed repayment date',
        severity: 'high',
        exposurePct: 0.6,
        patterns: [/as\s*soon\s*as|when.*bonus|when.*money\s*comes|soon|don.?t\s*worry/i],
        missingUnless: [/due\s*on|by\s*\d{4}-\d{2}-\d{2}|installment|repay.*by/i],
        whyItHurts: 'Open-ended timelines destroy friendships and make recovery nearly impossible because there is never a clear due date.',
        lawOrNorm: 'A polite, dated repayment schedule with bank/UPI UTR creates an enforceable written acknowledgment of debt.',
        safeguardId: 'sg-iou-schedule',
        safeguardLabel: 'Fix exact repayment date(s) & link bank/UPI UTR',
        safeguardClause: 'Principal amount transferred via documented bank/UPI UTR is acknowledged as a repayable personal loan (0% interest unless stated) due in full or scheduled installments by the agreed date.',
      },
      {
        id: 'iou-no-proof-gift-defense',
        title: 'No written loan acknowledgment (risk of "it was a gift" claim)',
        severity: 'high',
        exposurePct: 0.4,
        patterns: [],
        missingUnless: [/acknowledge.*loan|repayable|not\s*a\s*gift/i],
        whyItHurts: 'A bare UPI transfer shows money moved, not *why*—borrowers later claim it was a gift or shared expense.',
        lawOrNorm: 'A short written confirmation with a payment reference helps show it was a loan, not a gift.',
        safeguardId: 'sg-iou-ack',
        safeguardLabel: 'Record explicit "repayable loan, not a gift" confirmation',
        safeguardClause: 'Both parties confirm this transfer is a repayable personal loan (not a gift or business investment) and any revised date requires written mutual confirmation.',
      },
    ],
  },
  {
    id: 'freelance-creators',
    name: 'Freelancers, Agencies & Creator Collabs',
    shortName: 'Freelance & Creators',
    workName: 'Freelance project',
    category: 'Work & Business',
    tagline: 'End unlimited revisions, perpetual brand ad-usage grabs & 90-day unpaid invoices.',
    powerAsymmetry: 'Clients and brands slip "unlimited revisions", "perpetual worldwide ad rights", and "Net-90" into casual briefs.',
    userRole: 'Creator / Freelancer',
    counterpartyRole: 'Client / Brand',
    keywords: ['freelance', 'agency', 'website', 'design', 'logo', 'influencer', 'ugc', 'reel', 'sponsorship', 'brand deal', 'revision', 'retainer', 'developer'],
    defaultDeal: {
      partyName: 'Nova Glow Skincare Brand',
      subject: '3 Instagram Reels + Usage Rights Campaign',
      amountINR: 85000,
      amountUSD: 2200,
      advancePct: 0,
      sampleMessyQuote:
        'Deliver 3 edited reels with unlimited revisions until brand team approves. Brand gets full perpetual rights to run paid ads worldwide. Payment 60 days after final posting, no advance.',
    },
    traps: [
      {
        id: 'free-unlimited-rev',
        title: 'Unlimited revisions & subjective "until satisfied" approval',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/unlimited\s*revision|until.*approv|until.*satisf/i],
        whyItHurts: 'Turns a 1-week project into 2 months of unpaid reshoots and stalls payment indefinitely.',
        lawOrNorm: 'Standard scope protection: 2 consolidated revision rounds + 5-business-day deemed approval window.',
        safeguardId: 'sg-free-revs',
        safeguardLabel: 'Cap at 2 revision rounds + priced extra rounds',
        safeguardClause: 'Includes up to 2 consolidated revision rounds within 5 business days of delivery. Additional rounds or script/scope changes are billed via priced change order.',
      },
      {
        id: 'free-perpetual-ip',
        title: 'Unpriced perpetual paid-ad usage / IP transfer before payment',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/perpetual|paid\s*ads\s*worldwide|all\s*rights\s*in\s*perpetuity|full\s*ip\s*on\s*draft/i],
        whyItHurts: 'Brands run your face or source code in paid ads for years without paying usage fees or even settling the invoice.',
        lawOrNorm: 'Copyright/IP licensing transfers strictly upon 100% cleared payment and for the specified usage window.',
        safeguardId: 'sg-free-ip',
        safeguardLabel: 'Tie IP & ad-usage rights strictly to full payment',
        safeguardClause: 'Usage rights / IP transfer take effect strictly upon receipt of 100% cleared payment. Paid-ad whitelisting is licensed for 90 days unless extended separately.',
      },
      {
        id: 'free-zero-advance',
        title: 'Zero booking advance & Net-60/90 payment drag',
        severity: 'medium',
        exposurePct: 0.3,
        patterns: [/no\s*advance|60\s*days|90\s*days|net\s*60|net\s*90/i],
        whyItHurts: 'You fund production out of pocket while carrying 100% non-payment risk.',
        lawOrNorm: 'MSMED Act s.15 (India) caps MSME credit at 45 days max with 3× RBI bank-rate statutory interest.',
        safeguardId: 'sg-free-milestone',
        safeguardLabel: 'Require 40% kickoff advance & 15-day final settlement',
        safeguardClause: '40% non-refundable kickoff advance before work starts; remaining 60% due within 15 days of final delivery (statutory late-payment interest applies beyond 45 days for registered MSMEs).',
      },
    ],
  },
  {
    id: 'domestic-care',
    name: 'Domestic Staff, Caregivers & Home Tutors',
    shortName: 'Caregivers & Tutors',
    workName: 'Home care or tuition',
    category: 'Home & Life',
    tagline: 'Clear salary, paid leave, notice period & salary-advance records — fair for both sides.',
    powerAsymmetry: 'Verbal promises around advances, festival bonuses, working hours, and sudden exits create stressful disputes for families and workers alike.',
    userRole: 'Household / Parent',
    userPays: true,
    counterpartyRole: 'Caregiver / Driver / Tutor',
    keywords: ['nanny', 'maid', 'cook', 'driver', 'caregiver', 'elder care', 'babysitter', 'tutor', 'tuition', 'domestic', 'salary advance'],
    defaultDeal: {
      partyName: 'Sunita Devi (Full-Time Nanny / Caregiver)',
      subject: 'Full-Time Childcare Support — Mon to Sat (9 AM – 6 PM)',
      amountINR: 22000,
      amountUSD: 2800,
      advancePct: 50,
      sampleMessyQuote:
        'Monthly salary Rs 22,000, requesting Rs 20,000 salary advance upfront today. No fixed leave count discussed, working hours flexible as needed, no notice period agreed.',
    },
    traps: [
      {
        id: 'dom-untracked-advance',
        title: 'Untracked salary advance with no monthly adjustment schedule',
        severity: 'high',
        exposurePct: 0.45,
        patterns: [/salary\s*advance|upfront\s*advance|loan\s*from\s*salary/i],
        missingUnless: [/deduct.*per\s*month|installment|adjustment/i],
        whyItHurts: 'When the job ends, nobody agrees on how much of the advance is still owed.',
        lawOrNorm: 'Signed/WhatsApp monthly advance ledger protects both household and worker from memory disputes.',
        safeguardId: 'sg-dom-advance',
        safeguardLabel: 'Log advance UTR & fixed monthly adjustment cap',
        safeguardClause: 'Any salary advance is logged with transfer UTR and adjusted in agreed monthly installments; unadjusted balance is settled fairly on exit.',
      },
      {
        id: 'dom-no-hours-notice',
        title: 'Undefined hours, paid leave & notice period',
        severity: 'medium',
        exposurePct: 0.25,
        patterns: [/no\s*fixed\s*leave|flexible\s*as\s*needed|no\s*notice/i],
        whyItHurts: 'Sudden 1-day walkouts or unexpected overtime demands cause resentment and abrupt breakdowns.',
        lawOrNorm: 'Written mutual terms on weekly off, paid leaves, overtime rate, and 15-day notice keep trust high.',
        safeguardId: 'sg-dom-terms',
        safeguardLabel: 'Set clear hours, weekly off, paid leave & 15-day notice',
        safeguardClause: 'Fixed daily hours, 1 weekly off, 2 paid leaves/month, agreed overtime pay, and mutual 15-day notice period (or equivalent notice pay).',
      },
    ],
  },
  {
    id: 'healthcare-wellness',
    name: 'Clinics, Dental, Cosmetic & Gym Packages',
    shortName: 'Health & Wellness',
    workName: 'Treatment plan',
    category: 'Home & Life',
    tagline: 'Lock itemized medical/dental/fitness package inclusions & pro-rata refund rights.',
    powerAsymmetry: 'Clinics and fitness studios collect ₹50k–₹3L upfront in "all-inclusive packages" then bill consumables, crowns, or freeze fees separately.',
    userRole: 'Patient / Member',
    userPays: true,
    counterpartyRole: 'Clinic / Studio',
    keywords: ['dental', 'implant', 'braces', 'aligner', 'clinic', 'hospital', 'surgery', 'ivf', 'maternity', 'cosmetic', 'laser', 'gym', 'personal trainer', 'fitness'],
    defaultDeal: {
      partyName: 'Aurelia Dental & Implant Centre',
      subject: '2 Zirconia Dental Implants + Crowns Complete Package',
      amountINR: 92000,
      amountUSD: 4200,
      advancePct: 100,
      sampleMessyQuote:
        'Package cost Rs 92,000 payable 100% upfront today. Strictly non-refundable once started. Bone graft, CBCT scans, lab consumables and follow-up visits billed extra as required.',
    },
    traps: [
      {
        id: 'med-hidden-consumables',
        title: 'Hidden consumables, scans, lab fees & follow-ups billed extra',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/consumables.*extra|scans.*extra|follow[- ]?up.*extra|billed\s*extra\s*as\s*required/i],
        whyItHurts: 'An "all-inclusive" price grows after treatment has begun, when you cannot walk away.',
        lawOrNorm: 'Patients’ Rights Charter & Consumer Protection Act require transparent itemized estimates before consent.',
        safeguardId: 'sg-med-itemized',
        safeguardLabel: 'Require itemized inclusion list & prior consent for extras',
        safeguardClause: 'Package price explicitly lists included brand of implant/material, scans, lab charges, and post-procedure follow-ups. Any medically necessary add-on requires prior written patient approval with price.',
      },
      {
        id: 'med-100-nonrefund',
        title: '100% upfront payment with zero pro-rata refund on undelivered stages',
        severity: 'high',
        exposurePct: 0.4,
        patterns: [/100%\s*upfront|strictly\s*non[- ]?refundable/i],
        whyItHurts: 'If treatment pauses due to medical reasons or studio closure, you forfeit all unused sessions/stages.',
        lawOrNorm: 'Consumer commissions have held that keeping fees for unrendered medical/fitness sessions is an unfair trade practice.',
        safeguardId: 'sg-med-prorata',
        safeguardLabel: 'Tie payments to treatment stages + pro-rata refund',
        safeguardClause: 'Payments are split by treatment stage; if discontinued before completion, unused future stages/sessions are refunded pro-rata less documented lab/material costs already incurred.',
      },
    ],
  },
  {
    id: 'education-coaching',
    name: 'Coaching, Bootcamps & Study-Abroad Consultants',
    shortName: 'Coaching & EdTech',
    workName: 'Coaching course',
    category: 'Home & Life',
    tagline: 'Defeat "strictly no refund after Day 1" & fake job/visa guarantee traps.',
    powerAsymmetry: 'EdTech, test-prep, and study-abroad agencies pressure families into instant EMI loans with verbal "100% placement/visa" promises.',
    userRole: 'Student / Parent',
    userPays: true,
    counterpartyRole: 'Institute / Consultant',
    keywords: ['coaching', 'bootcamp', 'edtech', 'course', 'tuition', 'ielts', 'gre', 'upsc', 'jee', 'neet', 'study abroad', 'visa', 'consultant', 'placement', 'emi'],
    defaultDeal: {
      partyName: 'Apex Global Career & Visa Academy',
      subject: 'Full-Stack Job-Ready Bootcamp + Placement Assistance (6 Months)',
      amountINR: 135000,
      amountUSD: 4800,
      advancePct: 100,
      sampleMessyQuote:
        'Verbal assurance of 100% job placement guarantee! Pay Rs 1,35,000 full fee via partner EMI today. Fees once paid are strictly non-refundable under any circumstances after orientation.',
    },
    traps: [
      {
        id: 'edu-no-refund',
        title: '"Strictly non-refundable after Day 1" & locked EMI financing',
        severity: 'high',
        exposurePct: 0.55,
        patterns: [/strictly\s*non[- ]?refundable|fees\s*once\s*paid|no\s*refund\s*after\s*orientation/i],
        whyItHurts: 'Locks students into full multi-lakh EMI repayments even if classes are cancelled or misrepresented.',
        lawOrNorm: 'CCPA / Ministry of Education Coaching Guidelines (India) & FTC rules mandate pro-rata refunds for unused duration.',
        safeguardId: 'sg-edu-prorata',
        safeguardLabel: 'Add 10-day cooling-off & pro-rata refund schedule',
        safeguardClause: 'Includes a 10-day cooling-off window and pro-rata refund for unused months/modules within 15 days of written withdrawal, including cancellation of partner EMI.',
      },
      {
        id: 'edu-verbal-guarantee',
        title: 'Unwritten "100% placement / visa guarantee" sales claim',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/100%.*(placement|job|visa)\s*guarantee|verbal\s*assurance|guaranteed\s*(job|visa|admission)/i],
        whyItHurts: 'Sales counselors promise guaranteed jobs/visas on calls while the fine print disclaims everything.',
        lawOrNorm: 'CCPA Guidelines on Prevention of Misleading Advertisements prohibit unsubstantiated guarantee claims.',
        safeguardId: 'sg-edu-written-criteria',
        safeguardLabel: 'Put exact eligibility & refund triggers in writing',
        safeguardClause: 'Any placement, interview count, or university/visa service guarantee must list objective written eligibility criteria and exact fee-refund trigger if unmet.',
      },
    ],
  },
  {
    id: 'travel-villas',
    name: 'Group Trips, Tour Operators & Villa Stays',
    shortName: 'Travel & Villas',
    workName: 'Holiday stay',
    category: 'Events & Travel',
    tagline: 'Lock itinerary hotels, villa deposit returns & weather/flight cancellation rules.',
    powerAsymmetry: 'Local tour agents and villa hosts swap promised hotels for cheaper ones and withhold cash security deposits after checkout.',
    userRole: 'Traveller / Group Host',
    userPays: true,
    counterpartyRole: 'Tour Operator / Villa Host',
    keywords: ['travel', 'trip', 'tour', 'villa', 'homestay', 'airbnb', 'resort', 'trek', 'safari', 'goa', 'bali', 'itinerary', 'package', 'hotel'],
    defaultDeal: {
      partyName: 'Coastal Escape Villas Goa',
      subject: '4BHK Private Pool Villa — 3 Nights (10 Guests)',
      amountINR: 114000,
      amountUSD: 2100,
      advancePct: 50,
      sampleMessyQuote:
        'Total Rs 1,14,000 for 3 nights. 50% advance non-refundable even for flight cancellation or weather. Rs 25,000 cash security deposit at check-in refunded within 15 days. Property may be substituted with similar villa if overbooked.',
    },
    traps: [
      {
        id: 'trv-similar-swap',
        title: '"Similar hotel/villa" downgrade clause',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/similar\s*(villa|hotel|property|resort)|may\s*be\s*substituted|subject\s*to\s*availability/i],
        whyItHurts: 'Lets operators bump your group from a beachfront pool villa to a cramped property 4 km inland.',
        lawOrNorm: 'Confirmed named property + same-day full refund option if unavailable protects your group.',
        safeguardId: 'sg-trv-named-prop',
        safeguardLabel: 'Lock exact named property or 100% instant refund',
        safeguardClause: 'Booking is strictly for the named property/hotel and room category. If unavailable at check-in, host provides an equal-or-higher upgrade at zero cost or an immediate 100% refund.',
      },
      {
        id: 'trv-cash-deposit-delay',
        title: 'Cash security deposit with delayed post-checkout refund',
        severity: 'medium',
        exposurePct: 0.25,
        patterns: [/cash\s*security\s*deposit|refunded\s*within\s*(15|30)\s*days/i],
        whyItHurts: 'Once your group flies home, hosts invent broken glasses or pool-cleaning charges to keep the deposit.',
        lawOrNorm: 'Joint check-out walkthrough + instant UPI/bank deposit release at key return.',
        safeguardId: 'sg-trv-checkout-refund',
        safeguardLabel: 'Require joint check-out inspection & same-day deposit return',
        safeguardClause: 'Security deposit is paid via traceable UPI/bank transfer and refunded the same day at check-out following a joint 5-minute room walkthrough.',
      },
    ],
  },
  {
    id: 'b2b-wholesale',
    name: 'Small Business Supply, Wholesale & B2B',
    shortName: 'B2B & Wholesale',
    workName: 'Bulk supply order',
    category: 'Work & Business',
    tagline: 'Lock MOQ quality tolerances, dispatch timelines & 45-day MSME statutory payment rights.',
    powerAsymmetry: 'Small manufacturers and wholesalers ship custom goods on WhatsApp POs and then face 120-day payment stalls or arbitrary rejections.',
    userRole: 'Supplier / Buyer',
    counterpartyRole: 'Trade Counterparty',
    keywords: ['wholesale', 'supplier', 'factory', 'manufacturing', 'moq', 'gst', 'b2b', 'dispatch', 'purchase order', 'po', 'stock', 'msme', 'distributor', 'kirana'],
    defaultDeal: {
      partyName: 'Vanguard Retail Mart Pvt Ltd',
      subject: 'Custom Printed Packaging Boxes — 5,000 Units (300 GSM)',
      amountINR: 245000,
      amountUSD: 5200,
      advancePct: 20,
      sampleMessyQuote:
        'PO for 5,000 boxes at Rs 49/unit + GST. Payment 90 days after buyer sells stock or final QC approval. Buyer can reject entire batch for minor shade variation at supplier transport cost.',
    },
    traps: [
      {
        id: 'b2b-pay-when-sold',
        title: '90 days, or "pay after stock sells"',
        severity: 'high',
        exposurePct: 0.5,
        patterns: [/90\s*days|120\s*days|after\s*buyer\s*sells|when\s*sold|open\s*credit/i],
        whyItHurts: 'Turns small suppliers into interest-free banks while exposing them to buyer default.',
        lawOrNorm: 'India MSMED Act s.15–16 mandates max 45-day payment for registered MSEs with 3× RBI rate compound interest.',
        safeguardId: 'sg-b2b-msme-45',
        safeguardLabel: 'Enforce 30-day payment & MSMED Act s.16 statutory interest',
        safeguardClause: 'Invoices are payable within 30 days of delivery (and never exceeding 45 days under MSMED Act s.15), with statutory compound interest on overdue balances.',
      },
      {
        id: 'b2b-arbitrary-rejection',
        title: 'Open-ended batch rejection without inspection window',
        severity: 'high',
        exposurePct: 0.35,
        patterns: [/reject\s*entire\s*batch|minor\s*shade|at\s*supplier.*cost/i],
        whyItHurts: 'Buyers use tiny cosmetic excuses weeks later to demand steep retroactive discounts.',
        lawOrNorm: 'Sale of Goods Act: set a 5-day post-delivery QC inspection window against an approved pre-production sample.',
        safeguardId: 'sg-b2b-qc-window',
        safeguardLabel: 'Lock 5-day QC window against approved golden sample',
        safeguardClause: 'Quality is judged against the approved pre-production sample within 5 business days of delivery; defects above 2% tolerance are replaced/credited pro-rata, not full-batch refused.',
      },
    ],
  },
  {
    id: 'cofounders-collabs',
    name: 'Co-Founders, Side-Projects & Revenue Splits',
    shortName: 'Co-Founders & Splits',
    workName: 'Shared project',
    category: 'Work & Business',
    tagline: 'Lock equity vesting, IP ownership & exit splits before writing line 1 of code or content.',
    powerAsymmetry: 'Friends launch apps, YouTube channels, or agencies on a handshake—then one quits after 2 months and still claims 50% forever.',
    userRole: 'Co-Founder A',
    counterpartyRole: 'Co-Founder B / Partner',
    keywords: ['cofounder', 'co-founder', 'equity', 'startup', 'partnership', 'revenue share', 'split', 'youtube', 'channel', 'side project', 'vesting', 'indie'],
    defaultDeal: {
      partyName: 'Rohan Kulkarni (Co-Founder)',
      subject: 'SaaS & Creator Tool Joint Venture — 50/50 Equity & Revenue Split',
      amountINR: 500000,
      amountUSD: 25000,
      advancePct: 0,
      sampleMessyQuote:
        'Let us split everything 50-50 from day one. No vesting needed since we trust each other. Both keep working on it whenever free, and we will figure out IP and buyout later once revenue comes.',
    },
    traps: [
      {
        id: 'cf-no-vesting',
        title: 'Day-1 50/50 split with zero vesting cliff (dead-equity trap)',
        severity: 'high',
        exposurePct: 0.5,
        patterns: [/no\s*vesting|50[- ]?50\s*from\s*day\s*one|equal\s*from\s*day\s*1/i],
        missingUnless: [/vesting|cliff|milestone.*equity/i],
        whyItHurts: 'If a partner leaves in month 3, they walk away owning half of everything you spend the next 4 years building.',
        lawOrNorm: 'Standard founder hygiene: 4-year monthly vesting with a 6-to-12-month cliff.',
        safeguardId: 'sg-cf-vesting',
        safeguardLabel: 'Add 4-year vesting with 6-month cliff & buyout rule',
        safeguardClause: 'Equity vests over 48 months with a 6-month cliff. If a co-founder exits early, unvested equity returns to the project and vested shares follow a clear fair-value buyout option.',
      },
      {
        id: 'cf-unassigned-ip',
        title: 'Unassigned code, domain & social-account ownership',
        severity: 'high',
        exposurePct: 0.4,
        patterns: [/figure\s*out\s*ip.*later|personal\s*account/i],
        missingUnless: [/ip\s*belongs\s*to|assigned\s*to\s*the\s*(company|venture|project)/i],
        whyItHurts: 'If the domain, Stripe account, or repo sits under one person’s personal login without assignment, they can lock out the team.',
        lawOrNorm: 'Written IP assignment to the joint venture + shared admin custody for domains, repos, and payout accounts.',
        safeguardId: 'sg-cf-ip',
        safeguardLabel: 'Assign project IP to the venture & share admin custody',
        safeguardClause: 'All code, domains, brand assets, and social channels created for the venture belong jointly to the venture with shared admin access and transparent revenue accounting.',
      },
    ],
  },
  {
    id: 'pets-boarding',
    name: 'Pet Boarding, Training & Breeder Care',
    shortName: 'Pets & Boarding',
    workName: 'Pet boarding',
    category: 'Home & Life',
    tagline: 'Lock emergency vet limits, daily updates, diet rules & kennel accountability.',
    powerAsymmetry: 'Pet parents travel away from home while boarders or trainers hold their pet with casual WhatsApp agreements.',
    userRole: 'Pet Parent',
    userPays: true,
    counterpartyRole: 'Boarder / Trainer',
    keywords: ['pet', 'dog', 'cat', 'boarding', 'kennel', 'trainer', 'grooming', 'breeder', 'vet', 'puppy'],
    defaultDeal: {
      partyName: 'Paws & Play Home Boarding',
      subject: '7-Night Home Boarding for Milo (Golden Retriever)',
      amountINR: 14000,
      amountUSD: 560,
      advancePct: 50,
      sampleMessyQuote:
        'Rs 2,000/night for home boarding. Pet left strictly at owner risk. No liability for escape, injury, or illness. Any vet bills incurred will be reimbursed by owner without prior cap.',
    },
    traps: [
      {
        id: 'pet-zero-duty',
        title: 'Blanket "owner’s risk" with no safety or update commitment',
        severity: 'high',
        exposurePct: 0.45,
        patterns: [/owner.?s\s*risk|no\s*liability.*escape|not\s*responsible.*injury/i],
        whyItHurts: 'Removes basic supervision standards (double-gated enclosure, leash walks, daily photo updates).',
        lawOrNorm: 'Reasonable bailee duty of care: boarder must maintain safe containment and notify immediately of any incident.',
        safeguardId: 'sg-pet-care',
        safeguardLabel: 'Mandate secure enclosure, twice-daily video updates & diet log',
        safeguardClause: 'Boarder guarantees supervised leash walks, secure double-gated containment, strict adherence to supplied food/meds, and twice-daily timestamped photo/video updates.',
      },
      {
        id: 'pet-uncapped-vet',
        title: 'Uncapped emergency vet spending without owner authorization',
        severity: 'medium',
        exposurePct: 0.3,
        patterns: [/without\s*prior\s*cap|any\s*vet\s*bills/i],
        whyItHurts: 'Leaves you exposed to unverified veterinary bills or delayed emergency action without consent rules.',
        lawOrNorm: 'Pre-authorize urgent stabilization up to a clear cap, with immediate call/WhatsApp approval beyond that.',
        safeguardId: 'sg-pet-vet-cap',
        safeguardLabel: 'Set named vet + emergency stabilization cap with instant call',
        safeguardClause: 'In an emergency, boarder contacts the pet parent immediately and may authorize urgent vet stabilization at the preferred clinic up to the agreed cap, sharing itemized vet receipts.',
      },
    ],
  },
];

export function verticalById(id: string): UniversalVertical {
  return UNIVERSAL_VERTICALS.find((v) => v.id === id) ?? UNIVERSAL_VERTICALS[0];
}

export function classifyVertical(rawText: string): VerticalId {
  const lower = rawText.toLowerCase();
  let bestId: VerticalId = 'housing-rent';
  let bestScore = 0;

  for (const v of UNIVERSAL_VERTICALS) {
    let score = 0;
    for (const kw of v.keywords) {
      if (lower.includes(kw)) score += kw.includes(' ') ? 3 : 2;
    }
    for (const trap of v.traps) {
      if (trap.patterns.some((rx) => rx.test(rawText))) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = v.id;
    }
  }
  return bestId;
}

export type DealEvaluationInput = {
  verticalId: VerticalId;
  rawText: string;
  currency: string;
  amount: number;
  advancePct: number;
  partyName: string;
  yourName: string;
  subject: string;
  date: string;
  enabledSafeguardIds: string[];
};

export type TriggeredTrap = {
  trap: VerticalTrap;
  reason: 'clause-detected' | 'safeguard-missing';
  mitigated: boolean;
  exposureAmount: number;
};

export type DealEvaluationResult = {
  vertical: UniversalVertical;
  triggered: TriggeredTrap[];
  activeRiskCount: number;
  riskScore: number;
  riskBand: 'Low' | 'Moderate' | 'High' | 'Critical';
  moneyAtRisk: number;
  moneyProtected: number;
  advanceAmount: number;
  balanceAmount: number;
  whatsappSoftConfirm: string;
  unilateralRecord: string;
};

/** Paise and cents are shown when there are any, and a negative amount stays negative. */
export const formatCurrencyAmount = (amount: number, currency: string) => formatMoney(Math.round((Number(amount) || 0) * 100) / 100, currency).replace(/[.,]00(?=\D*$)/, '');

export function evaluateDeal(input: DealEvaluationInput): DealEvaluationResult {
  const vertical = verticalById(input.verticalId);
  const amount = Math.max(0, Number(input.amount) || 0);
  const advancePct = Math.min(100, Math.max(0, Number(input.advancePct) || 0));
  const advanceAmount = Math.round((amount * advancePct) / 100);
  const balanceAmount = Math.max(0, amount - advanceAmount);
  const enabled = new Set(input.enabledSafeguardIds);

  const triggered: TriggeredTrap[] = [];
  let rawExposurePct = 0;
  let mitigatedExposurePct = 0;

  for (const trap of vertical.traps) {
    const hasPatternMatch = trap.patterns.some((rx) => rx.test(input.rawText));
    const missingSafeguard =
      Boolean(trap.missingUnless?.length) &&
      !trap.missingUnless!.some((rx) => rx.test(input.rawText));

    if (hasPatternMatch || missingSafeguard) {
      const mitigated = enabled.has(trap.safeguardId);
      const exposureAmount = Math.round(amount * trap.exposurePct);
      triggered.push({
        trap,
        reason: hasPatternMatch ? 'clause-detected' : 'safeguard-missing',
        mitigated,
        exposureAmount,
      });
      rawExposurePct += trap.exposurePct;
      if (mitigated) mitigatedExposurePct += trap.exposurePct;
    }
  }

  // Also check if advance > 50% without a safeguard
  const cappedTotalPct = Math.min(0.95, rawExposurePct);
  const remainingPct = Math.max(0.05, Math.min(0.95, rawExposurePct - mitigatedExposurePct));
  const activeTraps = triggered.filter((t) => !t.mitigated);
  const moneyAtRisk = activeTraps.length === 0 ? 0 : Math.round(amount * remainingPct);
  const moneyProtected = Math.round(amount * Math.min(cappedTotalPct, mitigatedExposurePct));

  // Risk score 0-100 based strictly on unmitigated severity weights
  let score = 8; // baseline residual friction
  for (const t of activeTraps) {
    score += t.trap.severity === 'high' ? 32 : 18;
  }
  if (advancePct >= 75 && activeTraps.length > 0) score += 12;
  const riskScore = activeTraps.length === 0 ? 8 : Math.min(98, score);

  const riskBand: DealEvaluationResult['riskBand'] =
    riskScore >= 75 ? 'Critical' : riskScore >= 50 ? 'High' : riskScore >= 25 ? 'Moderate' : 'Low';

  const party = input.partyName.trim() || vertical.counterpartyRole;
  const you = input.yourName.trim() || vertical.userRole;
  const subj = input.subject.trim() || vertical.workName;
  const totalFormatted = formatCurrencyAmount(amount, input.currency);
  const advFormatted = formatCurrencyAmount(advanceAmount, input.currency);
  const balFormatted = formatCurrencyAmount(balanceAmount, input.currency);

  const activeSafeguards = vertical.traps
    .filter((t) => enabled.has(t.safeguardId))
    .map((t) => `• ${t.safeguardClause}`);

  const whatsappSoftConfirm = [
    `Hi ${party}, just putting our agreed terms for ${subj} in writing so everything stays crystal clear for both of us:`,
    `• Total agreed amount: ${totalFormatted}`,
    `• Advance (${advancePct}%): ${advFormatted} | Balance: ${balFormatted}`,
    ...(input.date ? [`• Date: ${input.date}`] : []),
    ...activeSafeguards,
    `Please reply "Confirmed" if this looks right — thank you! — ${you}`,
  ].join('\n');

  const unilateralRecord = [
    `MY OWN RECORD OF THIS DEAL (not confirmed by the other side)`,
    `Vertical: ${vertical.name}`,
    ...(input.date ? [`Agreed date: ${input.date}`] : []),
    `Prepared by (${vertical.userRole}): ${you}`,
    `Counterparty (${vertical.counterpartyRole}): ${party}`,
    `Subject: ${subj}`,
    `Total: ${totalFormatted} (Advance: ${advFormatted}, Balance: ${balFormatted})`,
    ``,
    `ORIGINAL QUOTE / STATEMENT RECORDED:`,
    input.rawText.trim() || '(none supplied)',
    ``,
    `TERMS I ASKED FOR:`,
    ...(activeSafeguards.length
      ? activeSafeguards
      : ['• Standard fair-dealing terms, itemized billing, and documented handover apply.']),
    ``,
    `NOTE: This is one side’s record. It does not show that the other side agreed.`,
  ].join('\n');

  return {
    vertical,
    triggered,
    activeRiskCount: activeTraps.length,
    riskScore,
    riskBand,
    moneyAtRisk,
    moneyProtected,
    advanceAmount,
    balanceAmount,
    whatsappSoftConfirm,
    unilateralRecord,
  };
}

export function buildUniversalScope(input: DealEvaluationInput): Scope {
  const vertical = verticalById(input.verticalId);
  const amount = Math.max(0, Number(input.amount) || 0);
  const advancePct = Math.min(100, Math.max(0, Number(input.advancePct) || 0));
  const enabled = new Set(input.enabledSafeguardIds);

  const items: Item[] = [
    {
      id: 'u_main',
      title: input.subject.trim() || vertical.workName,
      qty: 1,
      unit: '',
      price: amount || null,
      acceptance: `Completed as agreed between ${input.yourName.trim() || vertical.userRole} and ${input.partyName.trim() || vertical.counterpartyRole}.`,
    },
    ...vertical.traps
      .filter((t) => enabled.has(t.safeguardId))
      .map((t, idx) => ({
        id: `u_sg_${idx + 1}`,
        title: t.safeguardLabel,
        qty: 1,
        unit: '',
        price: null,
        acceptance: t.safeguardClause,
      })),
  ];

  const milestones =
    advancePct > 0 && advancePct < 100
      ? [
          {id: 'm_adv', title: 'Initial booking / advance', pct: advancePct, due: input.date},
          {id: 'm_bal', title: 'Final verified completion / handover', pct: 100 - advancePct, due: ''},
        ]
      : undefined;

  return {
    ...blank,
    // Names nobody typed stay empty: an example name must never reach a real agreement (PRD-01).
    title: input.subject.trim(),
    client: input.partyName.trim(),
    currency: input.currency,
    fee: amount,
    ...(milestones ? {milestones} : advancePct > 0 ? {deposit_pct: advancePct} : {}),
    ...(vertical.userPays ? {payer: 'sender' as const} : {}),
    due: input.date,
    items,
    deliverables: items.map(itemLine).join('\n'),
    exclusions: 'Any unapproved extras, surge rates, or verbal add-ons not confirmed in writing before execution.',
  };
}
