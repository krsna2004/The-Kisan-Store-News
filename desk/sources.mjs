// Where the desk looks for news. It reads the public headline feeds of known publishers and government offices,
// respects each site's robots.txt, uses facts only (never their sentences or photos) and links to every page it used.
export const AGENT = 'TKSNewsDesk/1.0 (+https://news.thekisanstore.in/about/)';

export const FEEDS = [
  ['The Hindu', 'https://www.thehindu.com/news/national/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/business/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/sport/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/sci-tech/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/entertainment/feeder/default.rss'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-top-stories'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvprofit-latest'],
  ['NDTV', 'https://feeds.feedburner.com/gadgets360-latest'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-offbeat-news'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-trending-news'],
  ['The Times of India', 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/business/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/entertainment/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/cricket/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/trending/rssfeed.xml'],
  ['Hindustan Times', 'https://www.hindustantimes.com/feeds/rss/technology/rssfeed.xml'],
  ['Mint', 'https://www.livemint.com/rss/news'],
  ['Mint', 'https://www.livemint.com/rss/money'],
  ['Mint', 'https://www.livemint.com/rss/technology'],
  ['The Economic Times', 'https://economictimes.indiatimes.com/rssfeedsdefault.cms'],
  ['India Today', 'https://www.indiatoday.in/rss/home'],
  ['Outlook India', 'https://www.outlookindia.com/feed'],
  ['The Free Press Journal', 'https://www.freepressjournal.in/stories.rss'],
  ['Business Standard', 'https://www.business-standard.com/rss/latest.rss'],
  ['Moneycontrol', 'https://www.moneycontrol.com/rss/latestnews.xml'],
  ['BusinessLine', 'https://www.thehindubusinessline.com/feeder/default.rss'],
  ['Deccan Herald', 'https://www.deccanherald.com/feed'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/technology/rss.xml'],
  ['Reserve Bank of India', 'https://www.rbi.org.in/pressreleases_rss.xml'],
];
export const TRENDS = 'https://trends.google.com/trending/rss?geo=IN';

// A story may rest only on publishers named here, so nobody can slip in a page of their own. Two of them are needed.
export const TRUSTED = Object.fromEntries(`
thehindu.com|The Hindu, thehindubusinessline.com|BusinessLine, sportstar.thehindu.com|Sportstar, indianexpress.com|The Indian Express, ndtv.com|NDTV, ndtvprofit.com|NDTV Profit, gadgets360.com|Gadgets 360
timesofindia.indiatimes.com|The Times of India, economictimes.indiatimes.com|The Economic Times, navbharattimes.indiatimes.com|Navbharat Times, hindustantimes.com|Hindustan Times, livehindustan.com|Hindustan, livemint.com|Mint
indiatoday.in|India Today, businesstoday.in|Business Today, aajtak.in|Aaj Tak, news18.com|News18, firstpost.com|Firstpost, moneycontrol.com|Moneycontrol, cnbctv18.com|CNBC-TV18, tribuneindia.com|The Tribune, deccanherald.com|Deccan Herald
newindianexpress.com|The New Indian Express, telegraphindia.com|The Telegraph, business-standard.com|Business Standard, financialexpress.com|The Financial Express, theprint.in|ThePrint, thefederal.com|The Federal, outlookindia.com|Outlook India, theweek.in|The Week
freepressjournal.in|The Free Press Journal, indiatvnews.com|India TV News, asianetnews.com|Asianet News, sundayguardianlive.com|The Sunday Guardian, wionews.com|WION, zeenews.india.com|Zee News, abplive.com|ABP Live, jagran.com|Jagran, amarujala.com|Amar Ujala, bhaskar.com|Dainik Bhaskar, patrika.com|Patrika
aninews.in|ANI, ptinews.com|PTI, reuters.com|Reuters, apnews.com|AP News, bbc.com|BBC News, bbc.co.uk|BBC News, theguardian.com|The Guardian, espncricinfo.com|ESPNcricinfo, cricbuzz.com|Cricbuzz, olympics.com|Olympics.com, guinnessworldrecords.com|Guinness World Records, nasa.gov|NASA
pib.gov.in|Press Information Bureau, rbi.org.in|Reserve Bank of India, isro.gov.in|ISRO, bcci.tv|BCCI, icc-cricket.com|ICC`.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean).map((x) => x.split('|')));

// The section a page most likely belongs to, read from its address. The writer may correct it.
export const sectionOf = (url) => [['sports', /\/(sports?|cricket|football|ipl|hockey|tennis)[\/-]/], ['entertainment', /\/(entertainment|movies?|bollywood|music|web-series|ott)[\/-]|entertainment/], ['technology', /\/(tech|technology|science|sci-tech|gadgets|space|ai)[\/-]|gadgets360/], ['viral', /\/(viral|trending|offbeat|its-viral)[\/-]/], ['business', /\/(business|companies|money|economy|markets?|industry|personal-finance|auto|wealth)[\/-]|ndtvprofit|rbi\.org/]].find(([, r]) => r.test(url))?.[0] || 'india';

// One page from these is enough, because the office itself is speaking.
export const OFFICIAL = /(^|\.)(gov\.in|nic\.in|rbi\.org\.in|isro\.gov\.in|bcci\.tv|icc-cricket\.com)$/;

// Never written by the desk, whatever a model says. A person can still cover these in the panel.
export const NEVER = new RegExp('\\b(' + [
  'elections?', 'polls?', 'votes?', 'voters?', 'evm', 'sir roll', 'bjp', 'congress', 'aap', 'tmc', 'rss chief', 'rahul gandhi', 'opposition',
  'hindus?', 'muslims?', 'christians?', 'sikhs?', 'temples?', 'mosques?', 'church(es)?', 'communal', 'caste', 'conversion', 'waqf', 'blasphemy', 'goddess', 'puja', 'religious sentiments?', 'unrest', 'protests?', 'protesters?', 'legal notice',
  'murder(s|ed)?', 'kill(s|ed|ing)?', 'dead', 'death', 'dies', 'died', 'suicide', 'rape[ds]?', 'assault(ed)?', 'molest\\w*', 'sexual\\w*', 'abuse[ds]?', 'pocso', 'minor girl', 'minor boy', 'kidnap\\w*', 'stabbed', 'shot dead', 'gang',
  'arrest(s|ed)?', 'accused', 'alleg\\w+', 'fir', 'cbi', 'enforcement directorate', 'bail', 'chargesheet', 'court', 'judge', 'lawsuit', 'defamation', 'scam',
  'crash(es|ed)?', 'accident', 'blast', 'explosion', 'terror\\w*', 'militants?', 'encounter', 'riot\\w*', 'war', 'missiles? strike', 'airstrikes?', 'hostages?', 'pakistan', 'israel', 'gaza', 'ukraine',
  'cancer', 'cure[ds]?', 'vaccines?', 'virus', 'outbreak', 'weight loss', 'pregnan\\w+', 'divorce', 'affair', 'leaked (video|mms)', 'nude', 'horoscope', 'rashifal', 'astrolog\\w+',
  'share price', 'stocks? to buy', 'target price', 'multibagger', 'should you (buy|invest|subscribe)', 'gmp', 'bitcoin', 'crypto\\w*', 'betting', 'lottery', 'satta', 'live updates', 'live score', 'photos', 'watch:', 'opinion', 'editorial', 'quiz', 'wordle',
].join('|') + ')\\b', 'i');
