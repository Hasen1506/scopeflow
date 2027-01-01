import type {AppLang as Lang} from './core';

/**
 * Generates a polite WhatsApp / SMS confirmation message in the language chosen.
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
