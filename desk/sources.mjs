// Where the AI desk looks for news. It reads the public headline feeds of known publishers and government offices,
// respects each site's robots.txt, uses facts only (never their sentences or photos) and links to every page it used.
export const AGENT = 'TKSNewsDesk/1.0 (+https://news.thekisanstore.in/about/)';

export const FEEDS = [
  ['The Hindu', 'https://www.thehindu.com/news/national/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/business/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/sport/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/sci-tech/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/entertainment/feeder/default.rss'],
  ['The Indian Express', 'https://indianexpress.com/feed/'],
  ['The Indian Express', 'https://indianexpress.com/section/technology/feed/'],
  ['The Indian Express', 'https://indianexpress.com/section/entertainment/feed/'],
  ['The Indian Express', 'https://indianexpress.com/section/sports/feed/'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-top-stories'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvprofit-latest'],
  ['NDTV', 'https://feeds.feedburner.com/gadgets360-latest'],
  ['The Times of India', 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/business/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/entertainment/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/cricket/rssfeed.xml'],
  ['Mint', 'https://www.livemint.com/rss/news'],
  ['Mint', 'https://www.livemint.com/rss/money'],
  ['Mint', 'https://www.livemint.com/rss/technology'],
  ['The Economic Times', 'https://economictimes.indiatimes.com/rssfeedsdefault.cms'],
  ['India Today', 'https://www.indiatoday.in/rss/home'],
  ['News18', 'https://www.news18.com/commonfeeds/v1/eng/rss/india.xml'],
  ['The Tribune', 'https://www.tribuneindia.com/feed'],
  ['Deccan Herald', 'https://www.deccanherald.com/feed'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/technology/rss.xml'],
  ['Press Information Bureau', 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3'],
  ['Reserve Bank of India', 'https://www.rbi.org.in/pressreleases_rss.xml'],
];
export const TRENDS = 'https://trends.google.com/trending/rss?geo=IN';

// One page from these is enough, because the office itself is speaking.
export const OFFICIAL = /(^|\.)(gov\.in|nic\.in|rbi\.org\.in|isro\.gov\.in|bcci\.tv|icc-cricket\.com)$/;

// Never written by the desk, whatever a model says. A person can still cover these in the panel.
export const NEVER = new RegExp('\\b(' + [
  'elections?', 'polls?', 'votes?', 'voters?', 'evm', 'sir roll', 'bjp', 'congress', 'aap', 'tmc', 'rss chief', 'rahul gandhi', 'opposition',
  'hindus?', 'muslims?', 'christians?', 'sikhs?', 'temples?', 'mosques?', 'church(es)?', 'communal', 'caste', 'conversion', 'waqf', 'blasphemy',
  'murder(s|ed)?', 'kill(s|ed|ing)?', 'dead', 'death', 'dies', 'died', 'suicide', 'rape[ds]?', 'assault(ed)?', 'molest\\w*', 'sexual\\w*', 'abuse[ds]?', 'pocso', 'minor girl', 'minor boy', 'kidnap\\w*', 'stabbed', 'shot dead', 'gang',
  'arrest(s|ed)?', 'accused', 'alleg\\w+', 'fir', 'cbi', 'enforcement directorate', 'bail', 'chargesheet', 'court', 'judge', 'lawsuit', 'defamation', 'scam',
  'crash(es|ed)?', 'accident', 'blast', 'explosion', 'terror\\w*', 'militants?', 'encounter', 'riot\\w*', 'war', 'missiles? strike', 'airstrikes?', 'hostages?', 'pakistan', 'israel', 'gaza', 'ukraine',
  'cancer', 'cure[ds]?', 'vaccines?', 'virus', 'outbreak', 'weight loss', 'pregnan\\w+', 'divorce', 'affair', 'leaked (video|mms)', 'nude', 'horoscope', 'rashifal', 'astrolog\\w+',
  'share price', 'stocks? to buy', 'target price', 'multibagger', 'should you (buy|invest|subscribe)', 'gmp', 'bitcoin', 'crypto\\w*', 'betting', 'lottery', 'satta', 'live updates', 'live score', 'photos', 'watch:', 'opinion', 'editorial', 'quiz', 'wordle',
].join('|') + ')\\b', 'i');
