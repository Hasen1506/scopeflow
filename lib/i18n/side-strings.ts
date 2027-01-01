import type {AppLang} from './core';

/** The owner's words around what is kept and what is asked (app/side/). `{who}` is the other side's name. */
export interface SideStrings {
  keepTitle: string; keepBody: string; addPhotos: string; addNote: string;
  photosOn: string; what: string; kinds: {photo: string; message: string; document: string; note: string};
  name: string; namePh: string; happened: string; saidBy: string; noteLabel: string; notePh: string; noteOnly: string;
  show: string; showHint: string; hideHint: string;
  save: string; saving: string; cancel: string; reading: string; badType: string; badSize: string; remove: string; more: string;
  empty: string; kept: string; seen: string; agreed: string; disputed: string; private: string; showNow: string; showNowBody: string; dated: string;
  gone: string; open: string; onRecord: string; broken: string; theyKeep: string;
  askTitle: string; askBody: string; ask: string; topic: string; topicPh: string; text: string; textPh: string; amount: string; amountIs: string; extra: string; total: string; wantsPrice: string;
  options: string; optionsPh: string; send: string; sending: string; waiting: string; yourTurn: string; youSaid: string; theySaid: string; agree: string; offer: string; no: string; reply: string; meet: string;
  settled: string; refused: string; makeChange: string; toDraft: string; onChange: string; earlier: string; tellThem: string; copied: string; copyLink: string; message: string;
  adds: string; price: string; days: string; sendChange: string; needsYes: string; inDraft: string;
}
const sideEn: SideStrings = {
  keepTitle: 'Photos and messages', keepBody: 'A photo of the room, a screenshot of a chat, what was said on a call. Each one is dated and sealed here, and {who} can say it is right.',
  addPhotos: 'Add photos or a screenshot', addNote: 'Write down what was said',
  photosOn: 'Photos, {date}', what: 'What is it?', kinds: {photo: 'A photo', message: 'A message or call', document: 'A document', note: 'A note'},
  name: 'Name it', namePh: 'e.g. Kitchen wall before the work', happened: 'When did it happen?', saidBy: 'Who said it?', noteLabel: 'Anything to add? (optional)', notePh: 'e.g. The crack under the window was already there', noteOnly: 'What was said?',
  show: 'Let {who} see it and answer', showHint: 'They get “Yes, that is right” and “It is not right” on their link.', hideHint: 'Only you see it. {who} sees that a private item exists, not what it is. You can show it later.',
  save: 'Keep it on the record', saving: 'Keeping {n} of {total}…', cancel: 'Cancel', reading: 'Getting the photos ready…', badType: '“{name}” is not a photo or a PDF, so it was left out.', badSize: '“{name}” is over 4 MB, so it was left out. A photo of it works.', remove: 'Leave out {name}', more: 'Add more',
  empty: 'Nothing kept yet. The best time for a photo is the first day.', kept: 'You kept it on {date}', seen: 'They opened the link after you showed it', agreed: '{name} said on {date} it is right', disputed: '{name} said on {date} it is not right', private: 'Only you see this', showNow: 'Show it to {who}', showNowBody: 'They will be able to see it from now on. This cannot be taken back.', dated: 'An outside clock confirmed the date',
  gone: 'copy removed, fingerprint kept', open: 'Open {name}', onRecord: 'Kept items cannot be edited or deleted.', broken: 'This part of the record does not check out: {reason}', theyKeep: 'Keep your own original too. It matches the fingerprint here.',
  askTitle: 'Questions and offers', askBody: 'Settle one thing at a time. Nothing in the agreement changes until {who} agrees to the change itself.', ask: 'Ask {who} something', topic: 'What is it about?', topicPh: 'e.g. Extra guests', text: 'What do you want to ask or suggest?', textPh: 'e.g. We are now 240 people, not 200. Can you do it?', amount: 'Your price ({cur}, optional)', amountIs: 'This price is', extra: 'on top of what we agreed', total: 'the whole price for this', wantsPrice: 'Ask them for their price',
  options: 'Other answers you can live with (one per line)', optionsPh: 'e.g. Keep 200 meals and add snacks', send: 'Send to {who}', sending: 'Sending…', waiting: 'Waiting for {who}', yourTurn: 'Your turn', youSaid: 'You', theySaid: '{who}', agree: 'Agree to this', offer: 'Suggest something else', no: 'Say no', reply: 'Your answer', meet: 'Meet at {amount}',
  settled: 'Both said yes', refused: 'No agreement on this yet', makeChange: 'Send it as a change', toDraft: 'Put it in the agreement', onChange: 'On change CO-{seq}', earlier: 'What was said before ({n})', tellThem: 'Tell {who} on WhatsApp', copied: 'Copied', copyLink: 'Copy the message', message: 'A question about “{topic}” is waiting for you here. No account needed:',
  adds: 'What it adds', price: 'Price change ({cur})', days: 'Extra days', sendChange: 'Send the change', needsYes: '{who} says yes to the change itself once more, with one tap. Then it is part of the agreement.', inDraft: 'It is in your draft. Save it to send a new version.',
};
export const SIDE_STRINGS: Record<AppLang, SideStrings> = {
  en: sideEn,
  hi: {
    keepTitle: 'फ़ोटो और मैसेज', keepBody: 'कमरे की फ़ोटो, चैट का स्क्रीनशॉट, या फ़ोन पर हुई बात। हर चीज़ पर तारीख़ और मुहर लगती है, और {who} बता सकते हैं कि यह सही है।',
    addPhotos: 'फ़ोटो या स्क्रीनशॉट जोड़ें', addNote: 'जो बात हुई उसे लिखें',
    photosOn: 'फ़ोटो, {date}', what: 'यह क्या है?', kinds: {photo: 'फ़ोटो', message: 'मैसेज या कॉल', document: 'दस्तावेज़', note: 'नोट'},
    name: 'नाम दें', namePh: 'जैसे: काम से पहले रसोई की दीवार', happened: 'यह कब हुआ?', saidBy: 'किसने कहा?', noteLabel: 'कुछ और लिखना है? (ज़रूरी नहीं)', notePh: 'जैसे: खिड़की के नीचे की दरार पहले से थी', noteOnly: 'क्या कहा गया?',
    show: '{who} इसे देखें और जवाब दें', showHint: 'उनके लिंक पर “हाँ, यह सही है” और “यह सही नहीं है” दिखेगा।', hideHint: 'सिर्फ़ आप इसे देखते हैं। {who} को सिर्फ़ इतना दिखता है कि एक निजी चीज़ रखी है। आप बाद में दिखा सकते हैं।',
    save: 'रिकॉर्ड पर रखें', saving: '{total} में से {n} रखा जा रहा है…', cancel: 'रद्द करें', reading: 'फ़ोटो तैयार हो रही हैं…', badType: '“{name}” फ़ोटो या PDF नहीं है, इसलिए नहीं जोड़ा गया।', badSize: '“{name}” 4 MB से बड़ा है, इसलिए नहीं जोड़ा गया। उसकी फ़ोटो चलेगी।', remove: '{name} हटाएँ', more: 'और जोड़ें',
    empty: 'अभी कुछ नहीं रखा। फ़ोटो लेने का सबसे अच्छा समय पहला दिन है।', kept: 'आपने {date} को रखा', seen: 'दिखाने के बाद उन्होंने लिंक खोला', agreed: '{name} ने {date} को कहा कि यह सही है', disputed: '{name} ने {date} को कहा कि यह सही नहीं है', private: 'सिर्फ़ आप देखते हैं', showNow: '{who} को दिखाएँ', showNowBody: 'अब से वे इसे देख सकेंगे। इसे वापस नहीं लिया जा सकता।', dated: 'तारीख़ की पुष्टि बाहर की एक घड़ी ने की',
    gone: 'कॉपी हटाई, फ़िंगरप्रिंट रखा', open: '{name} खोलें', onRecord: 'रखी हुई चीज़ें बदली या मिटाई नहीं जा सकतीं।', broken: 'रिकॉर्ड का यह हिस्सा जाँच में सही नहीं निकला: {reason}', theyKeep: 'अपनी असली फ़ाइल भी रखें। वह यहाँ के फ़िंगरप्रिंट से मिलेगी।',
    askTitle: 'सवाल और प्रस्ताव', askBody: 'एक बार में एक बात तय करें। जब तक {who} बदलाव पर हाँ नहीं कहते, समझौते में कुछ नहीं बदलता।', ask: '{who} से कुछ पूछें', topic: 'किस बारे में?', topicPh: 'जैसे: और मेहमान', text: 'आप क्या पूछना या सुझाना चाहते हैं?', textPh: 'जैसे: अब 200 नहीं, 240 लोग हैं। क्या हो पाएगा?', amount: 'आपकी क़ीमत ({cur}, ज़रूरी नहीं)', amountIs: 'यह क़ीमत है', extra: 'तय रक़म के ऊपर', total: 'इसकी पूरी क़ीमत', wantsPrice: 'उनसे क़ीमत पूछें',
    options: 'और जवाब जो आपको मंज़ूर हैं (हर लाइन में एक)', optionsPh: 'जैसे: खाना 200 का, साथ में स्नैक्स', send: '{who} को भेजें', sending: 'भेजा जा रहा है…', waiting: '{who} के जवाब का इंतज़ार', yourTurn: 'अब आपकी बारी', youSaid: 'आप', theySaid: '{who}', agree: 'मंज़ूर है', offer: 'कुछ और सुझाएँ', no: 'मना करें', reply: 'आपका जवाब', meet: '{amount} पर मिलें',
    settled: 'दोनों ने हाँ कहा', refused: 'इस पर अभी सहमति नहीं', makeChange: 'इसे बदलाव के रूप में भेजें', toDraft: 'समझौते में डालें', onChange: 'बदलाव CO-{seq} में', earlier: 'पहले क्या कहा गया ({n})', tellThem: '{who} को WhatsApp पर बताएँ', copied: 'कॉपी हो गया', copyLink: 'मैसेज कॉपी करें', message: '“{topic}” के बारे में एक सवाल यहाँ आपका इंतज़ार कर रहा है। खाता नहीं चाहिए:',
    adds: 'इसमें क्या जुड़ता है', price: 'क़ीमत में बदलाव ({cur})', days: 'और दिन', sendChange: 'बदलाव भेजें', needsYes: '{who} बदलाव पर एक बार और हाँ कहेंगे, एक टैप से। तब यह समझौते का हिस्सा बनेगा।', inDraft: 'यह आपके ड्राफ़्ट में है। नया संस्करण भेजने के लिए सहेजें।',
  },
  ta: {
    keepTitle: 'படங்களும் செய்திகளும்', keepBody: 'அறையின் படம், உரையாடலின் ஸ்கிரீன்ஷாட், தொலைபேசியில் பேசியது. ஒவ்வொன்றுக்கும் தேதியும் முத்திரையும் இருக்கும்; அது சரி என்று {who} சொல்லலாம்.',
    addPhotos: 'படம் அல்லது ஸ்கிரீன்ஷாட் சேர்', addNote: 'பேசியதை எழுது',
    photosOn: 'படங்கள், {date}', what: 'இது என்ன?', kinds: {photo: 'படம்', message: 'செய்தி அல்லது அழைப்பு', document: 'ஆவணம்', note: 'குறிப்பு'},
    name: 'பெயர் கொடுங்கள்', namePh: 'எ.கா. வேலைக்கு முன் சமையலறை சுவர்', happened: 'இது எப்போது நடந்தது?', saidBy: 'யார் சொன்னது?', noteLabel: 'வேறு எதாவது சேர்க்கவா? (விருப்பம்)', notePh: 'எ.கா. ஜன்னலுக்குக் கீழே விரிசல் முன்பே இருந்தது', noteOnly: 'என்ன சொல்லப்பட்டது?',
    show: '{who} இதைப் பார்த்து பதில் சொல்லட்டும்', showHint: 'அவர்களின் இணைப்பில் “ஆம், இது சரி” மற்றும் “இது சரியில்லை” தெரியும்.', hideHint: 'நீங்கள் மட்டும் பார்க்கிறீர்கள். தனிப்பட்ட ஒன்று உள்ளது என்பது மட்டும் {who} க்குத் தெரியும். பிறகு காட்டலாம்.',
    save: 'பதிவில் வை', saving: '{total} இல் {n} வைக்கப்படுகிறது…', cancel: 'ரத்து செய்', reading: 'படங்கள் தயாராகின்றன…', badType: '“{name}” படமோ PDF ஓ அல்ல, அதனால் சேர்க்கவில்லை.', badSize: '“{name}” 4 MB க்கு மேல், அதனால் சேர்க்கவில்லை. அதன் படம் போதும்.', remove: '{name} ஐ நீக்கு', more: 'மேலும் சேர்',
    empty: 'இன்னும் எதுவும் வைக்கவில்லை. படம் எடுக்க சிறந்த நேரம் முதல் நாள்.', kept: '{date} அன்று நீங்கள் வைத்தது', seen: 'காட்டிய பிறகு அவர்கள் இணைப்பைத் திறந்தார்கள்', agreed: 'இது சரி என்று {name} {date} அன்று சொன்னார்', disputed: 'இது சரியில்லை என்று {name} {date} அன்று சொன்னார்', private: 'நீங்கள் மட்டும் பார்க்கிறீர்கள்', showNow: '{who} க்குக் காட்டு', showNowBody: 'இனி அவர்கள் இதைப் பார்க்க முடியும். இதைத் திரும்பப் பெற முடியாது.', dated: 'வெளி கடிகாரம் ஒன்று தேதியை உறுதி செய்தது',
    gone: 'நகல் நீக்கப்பட்டது, கைரேகை உள்ளது', open: '{name} ஐத் திற', onRecord: 'வைத்தவற்றை மாற்றவோ அழிக்கவோ முடியாது.', broken: 'பதிவின் இந்தப் பகுதி சரிபார்ப்பில் பொருந்தவில்லை: {reason}', theyKeep: 'உங்கள் அசல் கோப்பையும் வைத்திருங்கள். அது இங்குள்ள கைரேகையுடன் பொருந்தும்.',
    askTitle: 'கேள்விகளும் சலுகைகளும்', askBody: 'ஒரு நேரத்தில் ஒரு விஷயத்தை முடிவு செய்யுங்கள். மாற்றத்துக்கு {who} சம்மதிக்கும் வரை ஒப்பந்தத்தில் எதுவும் மாறாது.', ask: '{who} இடம் கேள்', topic: 'எதைப் பற்றி?', topicPh: 'எ.கா. கூடுதல் விருந்தினர்', text: 'என்ன கேட்க அல்லது சொல்ல விரும்புகிறீர்கள்?', textPh: 'எ.கா. இப்போது 200 அல்ல, 240 பேர். முடியுமா?', amount: 'உங்கள் விலை ({cur}, விருப்பம்)', amountIs: 'இந்த விலை', extra: 'ஒப்புக்கொண்டதற்கு மேல்', total: 'இதற்கான முழு விலை', wantsPrice: 'அவர்களின் விலையைக் கேள்',
    options: 'உங்களுக்குச் சரியான வேறு பதில்கள் (வரிக்கு ஒன்று)', optionsPh: 'எ.கா. 200 சாப்பாடு, கூடவே சிற்றுண்டி', send: '{who} க்கு அனுப்பு', sending: 'அனுப்புகிறது…', waiting: '{who} பதிலுக்குக் காத்திருக்கிறது', yourTurn: 'உங்கள் முறை', youSaid: 'நீங்கள்', theySaid: '{who}', agree: 'இதற்குச் சம்மதம்', offer: 'வேறு ஒன்றைச் சொல்', no: 'வேண்டாம்', reply: 'உங்கள் பதில்', meet: '{amount} இல் சந்திப்போம்',
    settled: 'இருவரும் ஆம் என்றனர்', refused: 'இதில் இன்னும் உடன்பாடு இல்லை', makeChange: 'மாற்றமாக அனுப்பு', toDraft: 'ஒப்பந்தத்தில் சேர்', onChange: 'மாற்றம் CO-{seq} இல்', earlier: 'முன்பு பேசியவை ({n})', tellThem: '{who} க்கு WhatsApp இல் சொல்', copied: 'நகலெடுக்கப்பட்டது', copyLink: 'செய்தியை நகலெடு', message: '“{topic}” பற்றிய கேள்வி இங்கே உங்களுக்காகக் காத்திருக்கிறது. கணக்கு தேவையில்லை:',
    adds: 'இதில் என்ன சேர்கிறது', price: 'விலை மாற்றம் ({cur})', days: 'கூடுதல் நாட்கள்', sendChange: 'மாற்றத்தை அனுப்பு', needsYes: 'மாற்றத்துக்கு {who} ஒரே தட்டலில் இன்னொரு முறை ஆம் சொல்வார். அப்போது அது ஒப்பந்தத்தில் சேரும்.', inDraft: 'இது உங்கள் வரைவில் உள்ளது. புதிய பதிப்பை அனுப்ப சேமிக்கவும்.',
  },
  ar: sideEn, // Arabic takes its place when it is loaded (ar-app.ts)
};
/** Fills `{who}`-style places. */
export {fill} from './core';

/** Private notes on this device → an agreement's signed record (app/vault/to-record.tsx). */
const moveEn = {button: 'Put this on a signed record', body: 'These notes live only on this device, and anyone could say you wrote them later. On an agreement’s record each one is sealed and dated today, and it stays if you lose this phone.', signIn: 'Sign in to do this', loading: 'Looking for your agreements…', none: 'You have no agreement yet.', start: 'Start one first', which: 'Which agreement?', show: 'Let {who} see these too', move: 'Put {n} on the record', moving: 'Saving {n} of {of}…', stays: 'Stays on this device: {names}. Its fingerprint is on the record, so the original can still be matched.', onlyPrint: 'Kept on my own device; its fingerprint:', done: 'These notes are on the signed record.', openIt: 'Open it'};
export type VaultMove = typeof moveEn;
export const VAULT_MOVE: Record<AppLang, VaultMove> = {
  en: moveEn,
  hi: {button: 'इसे साइन किए रिकॉर्ड पर रखें', body: 'ये नोट सिर्फ़ इस फ़ोन पर हैं, और कोई भी कह सकता है कि आपने बाद में लिखे। समझौते के रिकॉर्ड पर हर नोट आज की तारीख के साथ सील हो जाता है, और फ़ोन खो जाए तो भी रहता है।', signIn: 'इसके लिए साइन इन करें', loading: 'आपके समझौते खोजे जा रहे हैं…', none: 'अभी आपका कोई समझौता नहीं है।', start: 'पहले एक बनाएँ', which: 'कौन सा समझौता?', show: '{who} को भी ये दिखाएँ', move: '{n} रिकॉर्ड पर रखें', moving: '{of} में से {n} सेव हो रहा है…', stays: 'इस फ़ोन पर ही रहेगा: {names}। इसका फ़िंगरप्रिंट रिकॉर्ड पर है, इसलिए असली फ़ाइल का मिलान हो सकता है।', onlyPrint: 'फ़ाइल मेरे फ़ोन पर है; उसका फ़िंगरप्रिंट:', done: 'ये नोट साइन किए रिकॉर्ड पर हैं।', openIt: 'खोलें'},
  ta: {button: 'இதை கையொப்பமிட்ட பதிவில் வையுங்கள்', body: 'இந்தக் குறிப்புகள் இந்த ஃபோனில் மட்டுமே உள்ளன; பிறகு எழுதினீர்கள் என்று யாரும் சொல்லலாம். ஒப்பந்தத்தின் பதிவில் ஒவ்வொன்றும் இன்றைய தேதியுடன் முத்திரையிடப்படும்; ஃபோன் தொலைந்தாலும் இருக்கும்.', signIn: 'இதற்கு உள்நுழையுங்கள்', loading: 'உங்கள் ஒப்பந்தங்களைத் தேடுகிறது…', none: 'உங்களுக்கு இன்னும் ஒப்பந்தம் இல்லை.', start: 'முதலில் ஒன்றைத் தொடங்குங்கள்', which: 'எந்த ஒப்பந்தம்?', show: '{who} இவற்றைப் பார்க்கட்டும்', move: '{n} ஐ பதிவில் வையுங்கள்', moving: '{of} இல் {n} சேமிக்கிறது…', stays: 'இந்த ஃபோனிலேயே இருக்கும்: {names}. அதன் கைரேகை பதிவில் உள்ளது; அசலைப் பொருத்திப் பார்க்கலாம்.', onlyPrint: 'கோப்பு என் ஃபோனில் உள்ளது; அதன் கைரேகை:', done: 'இந்தக் குறிப்புகள் கையொப்பமிட்ட பதிவில் உள்ளன.', openIt: 'திறக்க'},
  ar: moveEn,
};
