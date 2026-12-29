// The failures an owner meets most, in the app's other languages. The server answers in English (its messages are
// also the API's); a message without a line here is shown as it is, because its detail matters more than its language. $1 is the detail (an amount, a number) of the rule.
// Loaded only when something failed and the app is not in English. The client's page has its own (errors.ts).
import type {AppLang} from './core';

type Said = Record<Exclude<AppLang, 'en'>, string>;
const RULES: [RegExp, Said][] = [
  [/^Add your business name in Settings/, {hi: 'पहले सेटिंग में अपने कारोबार का नाम लिखें (कारोबार के ब्योरे): वह इसी कागज़ पर छपता है।', ta: 'முதலில் அமைப்புகளில் உங்கள் தொழில் பெயரை எழுதுங்கள் (தொழில் விவரங்கள்): அது இந்த ஆவணத்தில் அச்சாகும்.'}],
  [/^Only (.+) is left to invoice on this/, {hi: 'अब सिर्फ़ $1 का इनवॉइस बनाना बाकी है।', ta: 'இன்னும் $1 க்கு மட்டுமே விலைப்பட்டியல் போட முடியும்.'}],
  [/^Nothing is left to invoice|has already been invoiced in full/, {hi: 'इसका पूरा इनवॉइस बन चुका है।', ta: 'இதற்கு முழுவதும் விலைப்பட்டியல் போட்டாகிவிட்டது.'}],
  [/^(?:The amount must be more than zero|Give an amount)/, {hi: 'शून्य से ज़्यादा रकम लिखें।', ta: 'பூஜ்ஜியத்தைவிட அதிகமான தொகையை எழுதுங்கள்.'}],
  [/^This invoice is smaller than the advances/, {hi: 'यह इनवॉइस उस एडवांस से छोटा है जो इसमें घटेगा। पूरी बाकी रकम का इनवॉइस बनाएँ।', ta: 'இந்த விலைப்பட்டியல் கழிக்க வேண்டிய முன்பணத்தைவிடச் சிறியது. மீதி முழுவதற்கும் விலைப்பட்டியல் போடுங்கள்.'}],
  [/^Another (?:invoice|refund)/, {hi: 'ठीक इसी समय एक और दर्ज हुआ। पेज फिर से लोड करके देखें कि क्या बाकी है।', ta: 'இதே நேரத்தில் இன்னொன்று பதிவானது. பக்கத்தை மீண்டும் திறந்து மீதி என்ன என்று பாருங்கள்.'}],
  [/GST rule 46/, {hi: 'GST नियम 46 के हिसाब से इनवॉइस नंबर ज़्यादा से ज़्यादा 16 अक्षर का और सिर्फ़ अक्षर, अंक, “-” और “/” वाला हो सकता है। सेटिंग में छोटा प्रीफ़िक्स रखें।', ta: 'GST விதி 46 இன்படி விலைப்பட்டியல் எண் 16 எழுத்துகளுக்குள், எழுத்து, எண், “-”, “/” மட்டும் இருக்க வேண்டும். அமைப்புகளில் சிறிய முன்னொட்டை வையுங்கள்.'}],
  [/^Reference (.+) is already on the record: (.+) received/, {hi: 'रेफ़रेंस $1 रिकॉर्ड में पहले से है ($2)। दोबारा तभी दर्ज करें जब यह दूसरा भुगतान हो।', ta: 'குறிப்பு எண் $1 ஏற்கனவே பதிவில் உள்ளது ($2). இது வேறு பணம் என்றால் மட்டும் மீண்டும் பதிவு செய்யுங்கள்.'}],
  [/^A refund cannot be more than the (.+) paid so far/, {hi: 'लौटाई रकम अब तक मिले $1 से ज़्यादा नहीं हो सकती।', ta: 'திருப்பும் தொகை இதுவரை வந்த $1 ஐ விட அதிகமாக இருக்க முடியாது.'}],
  [/^At most (.+) of this payment can still be refunded/, {hi: 'इस भुगतान में से अब ज़्यादा से ज़्यादा $1 लौटाए जा सकते हैं।', ta: 'இந்தப் பணத்தில் இன்னும் அதிகபட்சம் $1 திருப்பலாம்.'}],
  [/^Refund an online payment with/, {hi: 'ऑनलाइन भुगतान को उसी भुगतान के “पैसा लौटाएँ” बटन से लौटाएँ, ताकि पैसा सच में वापस जाए।', ta: 'ஆன்லைன் பணத்தை அந்தப் பணத்தின் “பணத்தைத் திருப்பு” பொத்தானால் திருப்புங்கள்; அப்போதுதான் பணம் உண்மையில் திரும்பும்.'}],
  [/^The refund was issued|^This refund is already/, {hi: 'पैसा लौटाया जा रहा है। थोड़ी देर में रिकॉर्ड में दिखेगा।', ta: 'பணம் திருப்பப்படுகிறது. சிறிது நேரத்தில் பதிவில் தெரியும்.'}],
  [/^This refund request was refused|account that took this payment is not available/, {hi: 'ऑनलाइन पैसा नहीं लौट सका। किसी और तरीके से लौटाकर यहाँ दर्ज करें।', ta: 'ஆன்லைனில் பணத்தைத் திருப்ப முடியவில்லை. வேறு வழியில் திருப்பி, இங்கே பதிவு செய்யுங்கள்.'}],
  [/^Your client has already said something is missing in this delivery/, {hi: 'क्लाइंट बता चुके हैं कि इस डिलीवरी में कुछ कमी है, इसलिए इसे सिर्फ़ वे ही अपने लिंक पर मंज़ूर कर सकते हैं। ठीक करके डिलीवरी दोबारा दर्ज करें।', ta: 'இந்த ஒப்படைப்பில் குறை இருப்பதாக வாடிக்கையாளர் சொல்லியிருக்கிறார்; எனவே அவர் மட்டுமே தன் இணைப்பில் அதை ஏற்க முடியும். சரிசெய்து, ஒப்படைப்பை மீண்டும் பதியுங்கள்.'}],
  [/^CO-\d+ (?:is already|does not exist)|^This change order has already been settled/, {hi: 'इस बदलाव का फ़ैसला हो चुका है। पेज फिर से लोड करें।', ta: 'இந்த மாற்றத்துக்கு முடிவு சொல்லப்பட்டுவிட்டது. பக்கத்தை மீண்டும் திறங்கள்.'}],
  [/^The approved baseline is version (\d+)/, {hi: 'मंज़ूर संस्करण अब $1 है। कुछ जोड़ने से पहले समझौता फिर पढ़ें।', ta: 'ஒப்புக்கொண்ட பதிப்பு இப்போது $1. எதையும் சேர்க்கும் முன் ஒப்பந்தத்தை மீண்டும் படியுங்கள்.'}],
  [/^Invoices are issued once|^Receipt vouchers are issued once/, {hi: 'क्लाइंट की मंज़ूरी के बाद यह बन सकता है।', ta: 'வாடிக்கையாளர் ஒப்புக்கொண்ட பிறகே இதை உருவாக்க முடியும்.'}],
  [/^(?:Too many (?:requests|attempts|checks|changes)|Write limit reached)/, {hi: 'बहुत जल्दी-जल्दी कोशिश हुई। एक मिनट बाद फिर कोशिश करें।', ta: 'மிக வேகமாக முயற்சித்தீர்கள். ஒரு நிமிடம் கழித்து மீண்டும் முயலுங்கள்.'}],
  [/^Sign in (?:or provide|required|to |on )|^Unauthorized/, {hi: 'पहले साइन इन करें, फिर दोबारा कोशिश करें।', ta: 'முதலில் உள்நுழைந்து, பிறகு மீண்டும் முயலுங்கள்.'}],
  [/signed in to a different account/, {hi: 'इस ब्राउज़र में अब दूसरा अकाउंट खुला है। पेज फिर से लोड करें।', ta: 'இந்த உலாவியில் இப்போது வேறு கணக்கு திறந்துள்ளது. பக்கத்தை மீண்டும் ஏற்றுங்கள்.'}],
  [/^Origin not allowed|^Provide valid JSON|^Invalid JSON/, {hi: 'पेज फिर से लोड करें और दोबारा कोशिश करें।', ta: 'பக்கத்தை மீண்டும் ஏற்றி மறுபடி முயலுங்கள்.'}],
  [/^(?:Project|Version|Invoice|Template|Payment account) not found/, {hi: 'यह नहीं मिला। शायद हटा दिया गया है। पेज फिर से लोड करें।', ta: 'இது கிடைக்கவில்லை. நீக்கப்பட்டிருக்கலாம். பக்கத்தை மீண்டும் ஏற்றுங்கள்.'}],
  [/^This project is archived/, {hi: 'यह प्रोजेक्ट आर्काइव है। बदलाव से पहले इसे वापस लाएँ।', ta: 'இந்தத் திட்டம் காப்பகத்தில் உள்ளது. மாற்றும் முன் அதை மீட்டெடுங்கள்.'}],
  [/^Your plan includes/, {hi: 'आपके प्लान के सभी चालू प्रोजेक्ट भर गए हैं। एक को आर्काइव करें या “Plans” पेज पर प्लान बदलें।', ta: 'உங்கள் திட்டத்தின் செயலில் உள்ள திட்டப்பணிகள் நிறைந்துவிட்டன. ஒன்றைக் காப்பகப்படுத்துங்கள் அல்லது “Plans” பக்கத்தில் மாற்றுங்கள்.'}],
  [/already (?:approved|decided|has a decision)|newer version|changed (?:elsewhere|at the same time)/, {hi: 'इस बीच यह रिकॉर्ड बदल गया है। नया रूप देखने के लिए पेज फिर से लोड करें।', ta: 'இதற்கிடையில் இந்தப் பதிவு மாறிவிட்டது. புதியதைப் பார்க்க பக்கத்தை மீண்டும் ஏற்றுங்கள்.'}],
  [/^The client approved this retainer in (\d{4}-\d\d), so (\d{4}-\d\d)/, {hi: 'क्लाइंट ने यह रिटेनर $1 में मंज़ूर किया था, इसलिए $2 शुरू नहीं हो सकता। उससे पहले का काम बदलाव (change order) में डालें।', ta: 'வாடிக்கையாளர் இந்த மாதாந்திர ஒப்பந்தத்தை $1 இல் ஒப்புக்கொண்டார்; எனவே $2 ஐத் தொடங்க முடியாது. அதற்கு முந்தைய வேலையை ஒரு மாற்றமாக (change order) சேர்க்கவும்.'}],
  [/^The ledger opens once|once this version is approved/, {hi: 'क्लाइंट के मंज़ूर करने के बाद यह खुलेगा।', ta: 'வாடிக்கையாளர் ஒப்புதல் அளித்த பிறகு இது திறக்கும்.'}],
  [/sent a moment ago|recently sent|already sent/, {hi: 'ईमेल अभी-अभी भेजा गया था। थोड़ी देर बाद फिर भेजें।', ta: 'மின்னஞ்சல் சற்றுமுன் அனுப்பப்பட்டது. சிறிது நேரம் கழித்து அனுப்புங்கள்.'}],
  [/[Ee]mail (?:delivery|sending)? ?is not (?:configured|set up)|email provider/, {hi: 'ईमेल अभी नहीं भेजा जा सकता। लिंक कॉपी करके खुद भेजें।', ta: 'இப்போது மின்னஞ்சல் அனுப்ப முடியவில்லை. இணைப்பை நகலெடுத்து நீங்களே அனுப்புங்கள்.'}],
  [/can’t be signed right now|Signing is unavailable/, {hi: 'अभी साइन नहीं हो सकता। कुछ भी सेव नहीं हुआ। थोड़ी देर बाद कोशिश करें।', ta: 'இப்போது கையொப்பமிட முடியவில்லை. எதுவும் சேமிக்கப்படவில்லை. சிறிது நேரம் கழித்து முயலுங்கள்.'}],
  [/^(?:You are offline|Failed to fetch|Load failed|NetworkError|The server did not answer|Request failed|Something went wrong)/i, {hi: 'सर्वर तक नहीं पहुँच सके। इंटरनेट देखें और फिर कोशिश करें।', ta: 'சேவையகத்தை அடைய முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயலுங்கள்.'}],
];
export function sayOwnerError(message: string, lang: AppLang): string {
  if (lang === 'en') return message;
  for (const [rule, said] of RULES) { const m = rule.exec(message); if (m) return said[lang].replace(/\$(\d)/g, (_, n: string) => m[Number(n)] ?? ''); }
  return message;
}
