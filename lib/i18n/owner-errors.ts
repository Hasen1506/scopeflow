// The failures an owner meets most, in the app's other languages. The server answers in English (its messages are
// also the API's); a message without a line here is shown as it is, because its detail matters more than its language.
// Loaded only when something failed and the app is not in English. The client's page has its own (errors.ts).
import type {AppLang} from './core';

type Said = Record<Exclude<AppLang, 'en'>, string>;
const RULES: [RegExp, Said][] = [
  [/^(?:Too many (?:requests|attempts|checks|changes)|Write limit reached)/, {hi: 'बहुत जल्दी-जल्दी कोशिश हुई। एक मिनट बाद फिर कोशिश करें।', ta: 'மிக வேகமாக முயற்சித்தீர்கள். ஒரு நிமிடம் கழித்து மீண்டும் முயலுங்கள்.'}],
  [/^Sign in (?:or provide|required|to |on )|^Unauthorized/, {hi: 'पहले साइन इन करें, फिर दोबारा कोशिश करें।', ta: 'முதலில் உள்நுழைந்து, பிறகு மீண்டும் முயலுங்கள்.'}],
  [/signed in to a different account/, {hi: 'इस ब्राउज़र में अब दूसरा अकाउंट खुला है। पेज फिर से लोड करें।', ta: 'இந்த உலாவியில் இப்போது வேறு கணக்கு திறந்துள்ளது. பக்கத்தை மீண்டும் ஏற்றுங்கள்.'}],
  [/^Origin not allowed|^Provide valid JSON|^Invalid JSON/, {hi: 'पेज फिर से लोड करें और दोबारा कोशिश करें।', ta: 'பக்கத்தை மீண்டும் ஏற்றி மறுபடி முயலுங்கள்.'}],
  [/^(?:Project|Version|Invoice|Template|Payment account) not found/, {hi: 'यह नहीं मिला। शायद हटा दिया गया है। पेज फिर से लोड करें।', ta: 'இது கிடைக்கவில்லை. நீக்கப்பட்டிருக்கலாம். பக்கத்தை மீண்டும் ஏற்றுங்கள்.'}],
  [/^This project is archived/, {hi: 'यह प्रोजेक्ट आर्काइव है। बदलाव से पहले इसे वापस लाएँ।', ta: 'இந்தத் திட்டம் காப்பகத்தில் உள்ளது. மாற்றும் முன் அதை மீட்டெடுங்கள்.'}],
  [/^Your plan includes/, {hi: 'आपके प्लान के सभी चालू प्रोजेक्ट भर गए हैं। एक को आर्काइव करें या “Plans” पेज पर प्लान बदलें।', ta: 'உங்கள் திட்டத்தின் செயலில் உள்ள திட்டப்பணிகள் நிறைந்துவிட்டன. ஒன்றைக் காப்பகப்படுத்துங்கள் அல்லது “Plans” பக்கத்தில் மாற்றுங்கள்.'}],
  [/already (?:approved|decided|has a decision)|newer version|changed (?:elsewhere|at the same time)/, {hi: 'इस बीच यह रिकॉर्ड बदल गया है। नया रूप देखने के लिए पेज फिर से लोड करें।', ta: 'இதற்கிடையில் இந்தப் பதிவு மாறிவிட்டது. புதியதைப் பார்க்க பக்கத்தை மீண்டும் ஏற்றுங்கள்.'}],
  [/^The ledger opens once|once this version is approved/, {hi: 'क्लाइंट के मंज़ूर करने के बाद यह खुलेगा।', ta: 'வாடிக்கையாளர் ஒப்புதல் அளித்த பிறகு இது திறக்கும்.'}],
  [/sent a moment ago|recently sent|already sent/, {hi: 'ईमेल अभी-अभी भेजा गया था। थोड़ी देर बाद फिर भेजें।', ta: 'மின்னஞ்சல் சற்றுமுன் அனுப்பப்பட்டது. சிறிது நேரம் கழித்து அனுப்புங்கள்.'}],
  [/[Ee]mail (?:delivery|sending)? ?is not (?:configured|set up)|email provider/, {hi: 'ईमेल अभी नहीं भेजा जा सकता। लिंक कॉपी करके खुद भेजें।', ta: 'இப்போது மின்னஞ்சல் அனுப்ப முடியவில்லை. இணைப்பை நகலெடுத்து நீங்களே அனுப்புங்கள்.'}],
  [/can’t be signed right now|Signing is unavailable/, {hi: 'अभी साइन नहीं हो सकता। कुछ भी सेव नहीं हुआ। थोड़ी देर बाद कोशिश करें।', ta: 'இப்போது கையொப்பமிட முடியவில்லை. எதுவும் சேமிக்கப்படவில்லை. சிறிது நேரம் கழித்து முயலுங்கள்.'}],
  [/^(?:You are offline|Failed to fetch|Load failed|NetworkError|The server did not answer|Request failed|Something went wrong)/i, {hi: 'सर्वर तक नहीं पहुँच सके। इंटरनेट देखें और फिर कोशिश करें।', ta: 'சேவையகத்தை அடைய முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயலுங்கள்.'}],
];
export function sayOwnerError(message: string, lang: AppLang): string {
  return lang === 'en' ? message : RULES.find(([r]) => r.test(message))?.[1][lang] ?? message;
}
