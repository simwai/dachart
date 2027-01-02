// hi messages for the stock fundamentals block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires every locale to carry
// identical keys.
export default {
  title: 'फ़ंडामेंटल',
  marketCap: 'बाज़ार पूंजीकरण',
  trailingPe: 'P/E (TTM)',
  epsTtm: 'EPS (TTM)',
  dividendYield: 'डिविडेंड यील्ड',
  range52Week: '52-सप्ताह की रेंज',
  nextEarnings: 'अगली आय रिपोर्ट',
  loading: 'लोड हो रहा है…',
  unavailable: 'फ़ंडामेंटल उपलब्ध नहीं हैं।',
  sourceNote: 'स्रोत: Yahoo Finance · {time}',
  back: 'वॉचलिस्ट पर वापस',
  scoreTeaser: 'स्कोर {index}',
  insiderTitle: 'इनसाइडर लेन-देन',
  insiderBuy: 'खरीद',
  insiderSell: 'बिक्री',
  insiderOther: 'अन्य',
  insiderNet: 'पिछले 6 महीने: {buys} खरीद · {sells} बिक्री · शुद्ध {shares} शेयर',
  insiderNone: 'कोई इनसाइडर डेटा रिपोर्ट नहीं हुआ।',
  holdersTitle: 'संस्थागत धारक',
  holdersNote:
    'त्रैमासिक फ़ाइलिंग डेटा (13F), {date} तक का। पोज़िशन देरी से रिपोर्ट होती हैं, लाइव ट्रैक नहीं होतीं; बदलाव हर धारक की पिछली फ़ाइलिंग के मुकाबले हैं।',
  holdersSummary: '{pct} {count} संस्थाओं के पास',
  holdersNone: 'कोई संस्थागत डेटा रिपोर्ट नहीं हुआ।',
  sharesUnit: 'शेयर',
}
