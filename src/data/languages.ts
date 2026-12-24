export interface LanguageEntry {
  id: string;
  native: string;
  name: string;
  script: string;
  font: string;
  weight: number;
  rtl?: boolean;
}

/**
 * 60 ways to say "I love you", weighted toward rich multi-glyph scripts
 * (Devanagari, Bengali, Tamil, Korean, Chinese, Japanese, Arabic, etc.)
 * so the word field reads as unmistakably multilingual.
 */
export const LANGUAGES: LanguageEntry[] = [
  // Multi-glyph & high-weight Indic scripts
  { id: 'hi', native: 'मैं तुमसे प्यार करता हूँ', name: 'Hindi', script: 'Devanagari', font: '"Noto Sans Devanagari", "Noto Sans"', weight: 4.0 },
  { id: 'mr', native: 'माझं तुझ्यावर प्रेम आहे', name: 'Marathi', script: 'Devanagari', font: '"Noto Sans Devanagari", "Noto Sans"', weight: 3.4 },
  { id: 'ne', native: 'म तिमीलाई माया गर्छु', name: 'Nepali', script: 'Devanagari', font: '"Noto Sans Devanagari", "Noto Sans"', weight: 2.2 },
  { id: 'bn', native: 'আমি তোমায় ভালোবাসি', name: 'Bengali', script: 'Bengali', font: '"Noto Sans Bengali", "Noto Sans"', weight: 3.8 },
  { id: 'as', native: 'মই তোমাক ভাল পাওঁ', name: 'Assamese', script: 'Bengali', font: '"Noto Sans Bengali", "Noto Sans"', weight: 1.8 },
  { id: 'pa', native: 'ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ', name: 'Punjabi', script: 'Gurmukhi', font: '"Noto Sans Gurmukhi", "Noto Sans"', weight: 2.8 },
  { id: 'gu', native: 'હું તને પ્રેમ કરું છું', name: 'Gujarati', script: 'Gujarati', font: '"Noto Sans Gujarati", "Noto Sans"', weight: 2.8 },
  { id: 'ta', native: 'நான் உன்னை காதலிக்கிறேன்', name: 'Tamil', script: 'Tamil', font: '"Noto Sans Tamil", "Noto Sans"', weight: 3.8 },
  { id: 'te', native: 'నేను నిన్ను ప్రేమిస్తున్నాను', name: 'Telugu', script: 'Telugu', font: '"Noto Sans Telugu", "Noto Sans"', weight: 3.0 },
  { id: 'kn', native: 'ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ', name: 'Kannada', script: 'Kannada', font: '"Noto Sans Kannada", "Noto Sans"', weight: 2.8 },
  { id: 'ml', native: 'ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു', name: 'Malayalam', script: 'Malayalam', font: '"Noto Sans Malayalam", "Noto Sans"', weight: 2.8 },
  { id: 'sa', native: 'अहं त्वां स्नेहयामि', name: 'Sanskrit', script: 'Devanagari', font: '"Noto Sans Devanagari", "Noto Sans"', weight: 2.0 },

  // East & Southeast Asian scripts
  { id: 'zh', native: '我爱你', name: 'Chinese', script: 'Han', font: '"Noto Sans SC", "Noto Sans"', weight: 4.2 },
  { id: 'zh-tw', native: '我愛你', name: 'Mandarin', script: 'Han', font: '"Noto Sans SC", "Noto Sans"', weight: 2.6 },
  { id: 'ja', native: '愛してる', name: 'Japanese', script: 'Japanese', font: '"Noto Sans JP", "Noto Sans"', weight: 3.6 },
  { id: 'ja-2', native: '大好きだよ', name: 'Japanese', script: 'Japanese', font: '"Noto Sans JP", "Noto Sans"', weight: 1.8 },
  { id: 'ko', native: '사랑해', name: 'Korean', script: 'Hangul', font: '"Noto Sans KR", "Noto Sans"', weight: 4.2 },
  { id: 'th', native: 'ฉันรักเธอ', name: 'Thai', script: 'Thai', font: '"Noto Sans Thai", "Noto Sans"', weight: 3.0 },
  { id: 'vi', native: 'Anh yêu em', name: 'Vietnamese', script: 'Latin', font: '"Noto Sans"', weight: 1.6 },
  { id: 'id', native: 'Aku cinta kamu', name: 'Indonesian', script: 'Latin', font: '"Noto Sans"', weight: 1.2 },
  { id: 'ms', native: 'Saya cintakan awak', name: 'Malay', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'tl', native: 'Mahal kita', name: 'Tagalog', script: 'Latin', font: '"Noto Sans"', weight: 1.2 },

  // RTL scripts
  { id: 'ar', native: 'أحبك', name: 'Arabic', script: 'Arabic', font: '"Noto Sans Arabic", "Noto Sans"', weight: 4.0, rtl: true },
  { id: 'fa', native: 'دوستت دارم', name: 'Persian', script: 'Arabic', font: '"Noto Sans Arabic", "Noto Sans"', weight: 2.8, rtl: true },
  { id: 'ur', native: 'میں تم سے پیار کرتا ہوں', name: 'Urdu', script: 'Arabic', font: '"Noto Sans Arabic", "Noto Sans"', weight: 3.2, rtl: true },
  { id: 'he', native: 'אני אוהב אותך', name: 'Hebrew', script: 'Hebrew', font: '"Noto Sans Hebrew", "Noto Sans"', weight: 2.8, rtl: true },

  // Cyrillic & Greek
  { id: 'ru', native: 'Я тебя люблю', name: 'Russian', script: 'Cyrillic', font: '"Noto Sans"', weight: 2.4 },
  { id: 'uk', native: 'Я тебе кохаю', name: 'Ukrainian', script: 'Cyrillic', font: '"Noto Sans"', weight: 1.8 },
  { id: 'bg', native: 'Обичам те', name: 'Bulgarian', script: 'Cyrillic', font: '"Noto Sans"', weight: 1.2 },
  { id: 'sr', native: 'Волим те', name: 'Serbian', script: 'Cyrillic', font: '"Noto Sans"', weight: 1.2 },
  { id: 'be', native: 'Я цябе кахаю', name: 'Belarusian', script: 'Cyrillic', font: '"Noto Sans"', weight: 1.0 },
  { id: 'mk', native: 'Те сакам', name: 'Macedonian', script: 'Cyrillic', font: '"Noto Sans"', weight: 1.0 },
  { id: 'el', native: 'Σ’ αγαπώ', name: 'Greek', script: 'Greek', font: '"Noto Sans"', weight: 2.4 },

  // European & global Latin scripts
  { id: 'en', native: 'I love you', name: 'English', script: 'Latin', font: '"Noto Sans"', weight: 2.4 },
  { id: 'fr', native: 'Je t’aime', name: 'French', script: 'Latin', font: '"Noto Sans"', weight: 2.0 },
  { id: 'es', native: 'Te amo', name: 'Spanish', script: 'Latin', font: '"Noto Sans"', weight: 2.0 },
  { id: 'it', native: 'Ti amo', name: 'Italian', script: 'Latin', font: '"Noto Sans"', weight: 1.9 },
  { id: 'pt', native: 'Eu te amo', name: 'Portuguese', script: 'Latin', font: '"Noto Sans"', weight: 1.6 },
  { id: 'de', native: 'Ich liebe dich', name: 'German', script: 'Latin', font: '"Noto Sans"', weight: 1.6 },
  { id: 'nl', native: 'Ik hou van jou', name: 'Dutch', script: 'Latin', font: '"Noto Sans"', weight: 1.1 },
  { id: 'sv', native: 'Jag älskar dig', name: 'Swedish', script: 'Latin', font: '"Noto Sans"', weight: 1.2 },
  { id: 'no', native: 'Jeg elsker deg', name: 'Norwegian', script: 'Latin', font: '"Noto Sans"', weight: 1.1 },
  { id: 'da', native: 'Jeg elsker dig', name: 'Danish', script: 'Latin', font: '"Noto Sans"', weight: 1.1 },
  { id: 'is', native: 'Ég elska þig', name: 'Icelandic', script: 'Latin', font: '"Noto Sans"', weight: 1.4 },
  { id: 'fi', native: 'Rakastan sinua', name: 'Finnish', script: 'Latin', font: '"Noto Sans"', weight: 1.2 },
  { id: 'et', native: 'Ma armastan sind', name: 'Estonian', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'lv', native: 'Es tevi mīlu', name: 'Latvian', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'lt', native: 'Aš tave myliu', name: 'Lithuanian', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'pl', native: 'Kocham cię', name: 'Polish', script: 'Latin', font: '"Noto Sans"', weight: 1.4 },
  { id: 'cs', native: 'Miluji tě', name: 'Czech', script: 'Latin', font: '"Noto Sans"', weight: 1.1 },
  { id: 'sk', native: 'Ľúbim ťa', name: 'Slovak', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'hu', native: 'Szeretlek', name: 'Hungarian', script: 'Latin', font: '"Noto Sans"', weight: 1.2 },
  { id: 'ro', native: 'Te iubesc', name: 'Romanian', script: 'Latin', font: '"Noto Sans"', weight: 1.2 },
  { id: 'hr', native: 'Volim te', name: 'Croatian', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'sl', native: 'Ljubim te', name: 'Slovenian', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'tr', native: 'Seni seviyorum', name: 'Turkish', script: 'Latin', font: '"Noto Sans"', weight: 1.6 },
  { id: 'ca', native: 'T’estimo', name: 'Catalan', script: 'Latin', font: '"Noto Sans"', weight: 1.1 },
  { id: 'ga', native: 'Grá agam ort', name: 'Irish', script: 'Latin', font: '"Noto Sans"', weight: 1.1 },
  { id: 'cy', native: 'Rwy’n dy garu di', name: 'Welsh', script: 'Latin', font: '"Noto Sans"', weight: 1.0 },
  { id: 'sw', native: 'Nakupenda', name: 'Swahili', script: 'Latin', font: '"Noto Sans"', weight: 1.3 },
];

export const LANGUAGE_COUNT = LANGUAGES.length; // 60

/** Build a cumulative distribution table for deterministic weighted sampling. */
export function buildLanguageCDF(): Float64Array {
  const cdf = new Float64Array(LANGUAGES.length);
  let total = 0;
  for (let i = 0; i < LANGUAGES.length; i++) {
    total += LANGUAGES[i].weight;
    cdf[i] = total;
  }
  for (let i = 0; i < LANGUAGES.length; i++) {
    cdf[i] /= total;
  }
  return cdf;
}

export function pickWeightedLanguage(cdf: Float64Array, rand01: number): number {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rand01 > cdf[mid]) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
