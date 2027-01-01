// Where the desk looks for news. It reads the public headline feeds of the 24 approved authentic publishers
// and official government/science bodies, respects each site's robots.txt, uses facts only (never their sentences
// or copyrighted photos) and links to every page it used.
export const AGENT = 'TKSNewsDesk/1.0 (+https://news.thekisanstore.in/about/)';

export const FEEDS = [
  // --- CI-readable feeds from 15 authentic sources ---
  ['The Hindu', 'https://www.thehindu.com/news/national/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/news/international/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/business/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/sport/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/sci-tech/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindu.com/entertainment/feeder/default.rss'],
  ['The Hindu', 'https://www.thehindubusinessline.com/feeder/default.rss'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-top-stories'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-world-news'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvprofit-latest'],
  ['NDTV', 'https://feeds.feedburner.com/gadgets360-latest'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvsports-latest'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvmovies-latest'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-offbeat-news'],
  ['NDTV', 'https://feeds.feedburner.com/ndtvnews-trending-news'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/world/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/business/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/technology/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/sport/rss.xml'],
  ['BBC News', 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml'],
  ['The Guardian', 'https://www.theguardian.com/world/india/rss'],
  ['The Guardian', 'https://www.theguardian.com/world/rss'],
  ['The Guardian', 'https://www.theguardian.com/uk/business/rss'],
  ['The Guardian', 'https://www.theguardian.com/uk/technology/rss'],
  ['The Guardian', 'https://www.theguardian.com/uk/sport/rss'],
  ['The New York Times', 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml'],
  ['The New York Times', 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml'],
  ['The New York Times', 'https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml'],
  ['PBS NewsHour', 'https://www.pbs.org/newshour/feeds/rss/headlines'],
  ['PBS NewsHour', 'https://www.pbs.org/newshour/feeds/rss/world'],
  ['PBS NewsHour', 'https://www.pbs.org/newshour/feeds/rss/economy'],
  ['PBS NewsHour', 'https://www.pbs.org/newshour/feeds/rss/science'],
  ['Deutsche Welle', 'https://rss.dw.com/rdf/rss-en-all'],
  ['Deutsche Welle', 'https://rss.dw.com/xml/rss-en-asia'],
  ['Deutsche Welle', 'https://rss.dw.com/xml/rss-en-bus'],
  ['The Christian Science Monitor', 'https://rss.csmonitor.com/feeds/all'],
  ['NPR', 'https://feeds.npr.org/1001/rss.xml'],
  ['NPR', 'https://feeds.npr.org/1004/rss.xml'],
  ['NPR', 'https://feeds.npr.org/1006/rss.xml'],
  ['NPR', 'https://feeds.npr.org/1019/rss.xml'],
  ['France 24', 'https://www.france24.com/en/rss'],
  ['France 24', 'https://www.france24.com/en/asia-pacific/rss'],
  ['France 24', 'https://www.france24.com/en/business-tech/rss'],
  ['France 24', 'https://www.france24.com/en/sport/rss'],
  ['Al Jazeera', 'https://www.aljazeera.com/xml/rss/all.xml'],
  ['El País', 'https://feeds.elpais.com/mrss-s/pages/ep/site/english.elpais.com/portada'],
  ['NBC News', 'https://feeds.nbcnews.com/nbcnews/public/news'],
  ['NBC News', 'https://feeds.nbcnews.com/nbcnews/public/business'],
  ['NBC News', 'https://feeds.nbcnews.com/nbcnews/public/tech'],
  ['CNN', 'https://www.cnn.com/sitemap/news.xml'],
  ['Fox News', 'https://moxie.foxnews.com/google-publisher/latest.xml'],
  ['Fox News', 'https://moxie.foxnews.com/google-publisher/world.xml'],
  ['Fox News', 'https://moxie.foxnews.com/google-publisher/tech.xml'],
  ['Fox News', 'https://moxie.foxnews.com/google-publisher/sports.xml'],

  // --- Discovery-signal feeds from WAF/paywalled authentic sources ---
  ['The Times of India', 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms'],
  ['The Wall Street Journal', 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews'],
  ['The Wall Street Journal', 'https://feeds.content.dowjones.io/public/rss/WSJcomUSBusiness'],
  ['Financial Times', 'https://www.ft.com/rss/home'],
  ['The Economist', 'https://www.economist.com/asia/rss.xml'],
  ['The Economist', 'https://www.economist.com/business/rss.xml'],
  ['Bloomberg', 'https://feeds.bloomberg.com/markets/news.rss'],
  ['Bloomberg', 'https://feeds.bloomberg.com/technology/news.rss'],

  // --- Official primary press releases ---
  ['Reserve Bank of India', 'https://www.rbi.org.in/pressreleases_rss.xml'],
];
export const TRENDS = 'https://trends.google.com/trending/rss?geo=IN';

// Official releases the daily run writes from directly. One official page is enough to publish, so they need no second publisher.
export const NOTICE_FEEDS = [
  ['Press Information Bureau', 'https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3'],
  ['Reserve Bank of India', 'https://www.rbi.org.in/pressreleases_rss.xml'],
];
// A release is taken only if a reader can use it. Ceremonies, auctions and penalties on single firms are left out.
const NOTICE_USEFUL = /\b(exams?|examination|results?|recruitment|admit card|admissions?|apply|applications?|last date|deadline|schemes?|yojana|subsidy|msp|procurement|mandi|prices?|interest rate|new rules?|guidelines?|portal|pensions?|scholarships?|farmers?|kisan|railways?|trains?|upi|atms?|kyc|banknotes?|customers?|income tax|gst|epfo|insurance|weather|holidays?|rajasthan)\b/i;
const NOTICE_SKIP = /\b(auction|money market|operations as on|treasury bills?|government securities|government stock|sovereign gold|repo|reverse repo|weekly statistical|penalty|cancels?|cancellation|directions under section|condoles?|greets?|greetings|tribute|calls on|meets?)\b/i;
export const usefulNotice = (title) => NOTICE_USEFUL.test(title) && !NOTICE_SKIP.test(title);

// Strictly the 24 approved authentic publishers (+ official primary bodies). Sibling domains map to one canonical
// publisher name so two pages from the same media group never count as two independent sources.
export const TRUSTED = Object.fromEntries(`
reuters.com|Reuters, bbc.com|BBC News, bbc.co.uk|BBC News, apnews.com|Associated Press, nytimes.com|The New York Times
wsj.com|The Wall Street Journal, ft.com|Financial Times, economist.com|The Economist, pbs.org|PBS NewsHour, dw.com|Deutsche Welle
csmonitor.com|The Christian Science Monitor, theguardian.com|The Guardian, npr.org|NPR, france24.com|France 24, aljazeera.com|Al Jazeera
elpais.com|El País, nbcnews.com|NBC News, cnn.com|CNN, foxnews.com|Fox News, foxbusiness.com|Fox News, bloomberg.com|Bloomberg
ndtv.com|NDTV, ndtvprofit.com|NDTV, gadgets360.com|NDTV, ptinews.com|Press Trust of India
thehindu.com|The Hindu, thehindubusinessline.com|The Hindu, sportstar.thehindu.com|The Hindu
timesofindia.indiatimes.com|The Times of India, bhaskar.com|Dainik Bhaskar, bhaskarenglish.in|Dainik Bhaskar
pib.gov.in|Press Information Bureau, rbi.org.in|Reserve Bank of India, isro.gov.in|ISRO, bcci.tv|BCCI, icc-cricket.com|ICC, nasa.gov|NASA`.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean).map((x) => x.split('|')));

// Authentic sources whose article pages return 401/403/paywall/SPA-empty HTML on GitHub Actions CI.
// They remain valid discovery signals and trusted references when paired with >=2 CI-readable sources (or 1 official page).
export const CI_BLOCKED = /(^|\.)(reuters\.com|apnews\.com|wsj\.com|ft\.com|economist\.com|bloomberg\.com|ptinews\.com|timesofindia\.indiatimes\.com|bhaskar\.com|bhaskarenglish\.in)$/i;

export const CI_RELIABLE_LIST = 'BBC News, The New York Times, PBS NewsHour, Deutsche Welle, The Christian Science Monitor, The Guardian, NPR, France 24, Al Jazeera, El País, NBC News, CNN, Fox News, NDTV, The Hindu (plus official PIB, RBI, ISRO, NASA)';

// High-reach reader-utility and trending India/global topics for prioritizing discovery clusters.
export const REACH_SIGNALS = /\b(india|indian|rbi|upi|epfo|income tax|gold|silver|sensex|nifty|rupee|crude oil|tariff|railway|vande bharat|metro|imd|weather|monsoon|cold wave|heatwave|cyclone|isro|nasa|gaganyaan|space|ai|artificial intelligence|openai|gemini|chatgpt|apple|iphone|android|google|microsoft|nvidia|whatsapp|smartphone|5g|jio|airtel|bsnl|electric vehicle|ev|tesla|cyber|fraud|scam|cricket|ipl|wpl|t20|odi|test|icc|bcci|chess|badminton|olympics|bollywood|box office|film|ott|farmer|farming|msp|pm-kisan|agriculture|kisan|guinness|record|viral|visa|h-1b|jobs|layoffs|salary|interest rate|inflation|gdp)\b/i;

// The section a page most likely belongs to, read from its address. The writer may correct it.
export const sectionOf = (url) => [['sports', /\/(sports?|cricket|football|ipl|hockey|tennis)[\/-]/], ['entertainment', /\/(entertainment|entertainment_and_arts|movies?|bollywood|music|arts|culture|web-series|ott)[\/-]|entertainment/], ['technology', /\/(tech|technology|science|sci-tech|gadgets|space|ai)[\/-]|gadgets360/], ['viral', /\/(viral|trending|offbeat|its-viral)[\/-]/], ['business', /\/(business|companies|money|economy|finance|markets?|industry|personal-finance|auto|wealth)[\/-]|ndtvprofit|rbi\.org/], ['india', /\/(india|world|asia|asia-pacific)[\/-]/]].find(([, r]) => r.test(url))?.[0] || 'india';

// One page from these is enough, because the office itself is speaking.
export const OFFICIAL = /(^|\.)(gov\.in|nic\.in|rbi\.org\.in|isro\.gov\.in|bcci\.tv|icc-cricket\.com)$/;

// Never written by the desk, whatever a model says. A person can still cover these in the panel.
export const NEVER = new RegExp('\\b(' + [
  'elections?', 'polls?', 'votes?', 'voters?', 'evm', 'sir roll', 'bjp', 'congress', 'aap', 'tmc', 'rss chief', 'rahul gandhi', 'opposition',
  'hindus?', 'muslims?', 'christians?', 'sikhs?', 'temples?', 'mosques?', 'church(es)?', 'communal', 'caste', 'conversion', 'waqf', 'blasphemy', 'goddess', 'puja', 'religious sentiments?', 'unrest', 'protests?', 'protesters?', 'legal notice',
  'murder(s|ed)?', 'kill(s|ed|ing)?', 'dead', 'death', 'dies', 'died', 'suicide', 'rape[ds]?', 'assault(ed)?', 'molest\\w*', 'sexual\\w*', 'abuse[ds]?', 'pocso', 'minor girl', 'minor boy', 'kidnap\\w*', 'stabbed', 'shot dead', 'gang',
  'arrest(s|ed)?', 'accused', 'alleg\\w+', 'fir', 'cbi', 'enforcement directorate', 'bail', 'chargesheet', '(?<!tennis |badminton |basketball |squash |volleyball |centre |center |hard |clay |grass |food )court', 'judge', 'lawsuit', 'defamation', 'scam',
  'crash(es|ed)?', 'accident', 'blast', 'explosion', 'terror\\w*', 'militants?', 'encounter', 'riot\\w*', 'war', 'missiles? strike', 'airstrikes?', 'hostages?', 'pakistan', 'israel', 'gaza', 'ukraine',
  'cancer', 'cure[ds]?', 'vaccines?', 'virus', 'outbreak', 'weight loss', 'pregnan\\w+', 'divorce', 'affair', 'leaked (video|mms)', 'nude', 'horoscope', 'rashifal', 'astrolog\\w+',
  'share price', 'stocks? to buy', 'target price', 'multibagger', 'should you (buy|invest|subscribe)', 'gmp', 'bitcoin', 'crypto\\w*', 'betting', 'lottery', 'satta', 'live updates', 'live score', '(?:in photos|photo gallery|photos:)', 'watch:', 'opinion', 'editorial', 'quiz', 'wordle',
].join('|') + ')\\b', 'i');
