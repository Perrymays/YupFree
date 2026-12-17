// DFW city landing pages (SEO). Every fact below was read from an official page or a local news/city post
// in November 2026 and is linked on the page. Rules change: each page tells readers to confirm with the city.
const CHECKED = 'November 2026';

const C = (o) => o;
const cities = [
  C({
    slug: 'keller-tx', name: 'Keller', zip: '76244', radius: 15, county: 'Tarrant County',
    zips: ['76244', '76248'],
    nearby: ['fort-worth-tx', 'southlake-tx', 'north-richland-hills-tx', 'grapevine-tx'],
    tagline: 'Free furniture, kids’ gear and household items near Keller, TX',
    intro: [
      'Keller is mostly single-family neighborhoods in north Tarrant County, which is where a lot of free stuff comes from: outgrown kids’ furniture, patio sets, bikes, garage leftovers and the dresser that did not survive a remodel. This page helps you search for those items near ZIP 76244 or 76248, and explains the local rules that decide whether a free couch gets picked up by a neighbor or by the trash truck.',
      'YupFree searches Trash Nothing and community listings posted on YupFree, and opens the same search on Facebook Marketplace, Craigslist, Nextdoor, OfferUp, Buy Nothing and Freecycle in one tap. We do not copy or scrape those sites.',
    ],
    context: [
      'Keller sits between Fort Worth and Southlake, so a 15-mile search covers Keller, Fort Worth’s far north side, North Richland Hills, Southlake and Roanoke without much driving.',
      'Trash and recycling in Keller are handled by Community Waste Disposal. Because bulky waste goes out on your second weekly service day, you usually have a few days to find a taker before the truck comes.',
      'Weekend pickups suit most people’s schedules, so if you are giving something away, posting Thursday or Friday gives takers time to arrange a truck.',
    ],
    searches: [['Kids’ bikes and outdoor toys', 'bike'], ['Patio and outdoor furniture', 'patio'], ['Dressers and bedroom furniture', 'dresser'], ['Baby and toddler gear', 'crib']],
    curbside: {
      title: 'Keller bulky-trash rules before you put a couch at the curb',
      body: ['Keller’s hauler, Community Waste Disposal (CWD), collects bulky waste on your second weekly service day (Thursday or Friday), up to 2 cubic yards per collection. Furniture, washers, dryers and water heaters are accepted; single items over 150 pounds, tires, batteries and construction debris are not. Refrigerators need a tag showing the refrigerant was removed.',
        'Practical tip: list the item on YupFree first. If nobody has claimed it by the night before your bulky-waste day, set it out by 7 a.m. for CWD rather than leaving it at the curb indefinitely.'],
      url: 'https://www.cityofkeller.com/services/utility-billing/garbage-services', label: 'City of Keller garbage services',
    },
    exchange: { text: 'The Keller Police Department has an exchange zone at the Keller Police Station, 330 Rufe Snow Drive, at the back-left corner of the parking lot near the Regional Detention Center, marked by a white sign and under constant video surveillance. It is a good handoff spot for a lamp, a small table or anything that fits in a car.', url: 'https://nextdoor.com/agency-post/tx/keller/city-of-keller/keller-police-provides-a-safe-trade-space-for-online-dealings-307600139/', label: 'City of Keller announcement' },
    donate: ['trinity', 'goodwillnct', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Keller, TX?', 'Search YupFree with ZIP 76244 or 76248. It shows Trash Nothing and YupFree community listings and gives one-tap links to Marketplace, Craigslist, Nextdoor and OfferUp searches for the same area.'],
      ['When is bulky-item pickup in Keller?', 'Keller’s hauler collects bulky waste, up to 2 cubic yards, on your second weekly collection day, which is Thursday or Friday depending on your route. Check your schedule with CWD, and note that items over 150 pounds are not accepted.'],
      ['Is there a safe place to meet for a pickup in Keller?', 'Yes. The Keller Police Department has an exchange zone at 330 Rufe Snow Drive that is under video surveillance. Meet in daylight and bring a friend for large items.'],
      ['Where can I donate furniture near Keller?', 'Trinity Habitat for Humanity ReStores in the Fort Worth area, Goodwill and The Salvation Army all accept usable furniture. Each has its own rules, so call or check their site first.'],
    ],
  }),
  C({
    slug: 'fort-worth-tx', name: 'Fort Worth', zip: '76102', radius: 15, county: 'Tarrant County',
    zips: ['76102', '76104', '76107', '76109', '76110', '76116', '76132', '76137', '76177', '76244'],
    nearby: ['keller-tx', 'arlington-tx', 'north-richland-hills-tx', 'dallas-tx'],
    tagline: 'Free furniture, appliances and household items in Fort Worth, TX',
    intro: [
      'Fort Worth is big, so “near me” can mean 5 miles around the Near Southside or 25 miles from the far north side to the south side. Search by your own ZIP and pick a distance that matches how far you will drive with a borrowed truck.',
      'YupFree searches Trash Nothing and community listings, and opens the same search on the big marketplaces with one tap. If you are giving something away, listing is free and unlimited.',
    ],
    context: [
      'TCU and Texas Wesleyan are in Fort Worth. TCU’s ReFrog program collects usable dorm items at spring move-out and offers them to other TCU community members before the rest goes to local organizations, which shows how much usable furniture appears in May.',
      'In apartment-heavy areas near downtown and the Near Southside, lamps, desks and bookshelves are small enough to carry up stairs, so they are good first searches.',
      'Fort Worth’s monthly bulk pickup follows a fixed Monday schedule by zone, so a good time to list an item is the week before your zone’s Monday.',
    ],
    searches: [['Desks and office chairs', 'desk'], ['Bookshelves', 'bookshelf'], ['Washers, dryers and kitchen appliances', 'washer'], ['Couches and sofas', 'couch']],
    curbside: {
      title: 'Fort Worth bulk pickup and drop-off stations',
      body: ['Fort Worth offers monthly curbside bulk pickup to homes with city garbage and recycling service: set out one pile (up to 10 cubic yards) by 7 a.m. on the Monday of your assigned week, or as early as 6 p.m. the Friday before. Piles set out at the wrong time are billed as out-of-cycle, so do not leave a free item curbside for days.',
        'The city also runs four Drop-Off Stations (Tuesday to Friday 8 a.m. to 5 p.m., Saturday 8 a.m. to noon). Residents with a city solid-waste account bring a driver’s license and a recent water bill. Items such as refrigerators that cannot go out with curbside bulk can go to the stations.'],
      url: 'https://www.fortworthtexas.gov/departments/environmental-services/solidwaste/bulk', label: 'City of Fort Worth bulk waste collection',
    },
    exchange: { text: 'Fort Worth Police Department lists e-commerce trade locations at its stations; hours vary, so check the department’s website or call the non-emergency line before you go. Any busy, well-lit public spot also works for small items.', url: 'https://police.fortworthtexas.gov/', label: 'Fort Worth Police Department' },
    donate: ['trinity', 'goodwillnct', 'satruck', 'reFrog'],
    faqs: [
      ['Where can I find free furniture in Fort Worth, TX?', 'Search YupFree with your ZIP and a distance of 10 to 25 miles. Results include Trash Nothing and YupFree community listings, and one-tap links search Marketplace, Craigslist, Nextdoor and OfferUp for the same area.'],
      ['How does Fort Worth bulk trash pickup work?', 'Eligible households get monthly curbside pickup on the Monday of an assigned week, up to 10 cubic yards in one pile, set out by 7 a.m. Check your week on the city’s bulk collection schedule and map.'],
      ['Where are the Fort Worth drop-off stations?', 'The city lists four: Brennan Ave., Martin Luther King Fwy., Old Hemphill Road and Hillshire Drive. Hours are Tuesday to Friday 8 a.m. to 5 p.m. and Saturday 8 a.m. to noon. Residents need a driver’s license and a recent water bill.'],
      ['Where can I donate furniture in Fort Worth?', 'Trinity Habitat ReStores, Goodwill and The Salvation Army accept usable furniture. TCU also runs a ReFrog move-out program for its campus community each spring.'],
    ],
  }),
  C({
    slug: 'dallas-tx', name: 'Dallas', zip: '75201', radius: 10, county: 'Dallas County',
    zips: ['75201', '75204', '75206', '75208', '75214', '75218', '75219', '75223', '75229', '75231', '75243', '75248'],
    nearby: ['irving-tx', 'plano-tx', 'fort-worth-tx', 'arlington-tx'],
    tagline: 'Free furniture, appliances and household items in Dallas, TX',
    intro: [
      'Dallas covers a huge area across several counties, so the distance slider matters. A 10-mile search from Uptown reaches a very different set of neighborhoods than a 10-mile search from Lake Highlands, so start with your own ZIP.',
      'YupFree searches Trash Nothing and community listings, and gives you one-tap links to the same search on Facebook Marketplace, Craigslist, Nextdoor and OfferUp.',
    ],
    context: [
      'In apartment-heavy areas such as Uptown, Oak Lawn and Deep Ellum, small pieces like side tables, lamps, shelves and barstools are the easiest to carry down stairs, so they are good first searches.',
      'Dallas curbside bulky pickup is monthly and tied to your address. Setting items out early can trigger fees and enforcement, so list on YupFree first and set items out only in your window.',
      'If you are driving across the city, ask the giver for photos with a tape measure in frame so you know the piece will fit.',
    ],
    searches: [['Side tables and lamps', 'table'], ['Barstools and chairs', 'chair'], ['Mattresses and bed frames', 'bed frame'], ['Bookshelves', 'bookshelf']],
    curbside: {
      title: 'Dallas brush and bulky item pickup',
      body: ['Dallas Sanitation provides monthly brush and bulky-item collection for eligible homes, up to 10 cubic yards. Set items just behind the curb between Thursday and Sunday before your assigned collection week. Furniture, mattresses, carpet, bicycles and toys are accepted; appliances containing coolant, such as refrigerators and air conditioners, are not.',
        'The city says early, oversize or non-compliant set-outs can be billed (the current rate is $60 per 5 cubic yards) and can lead to citations. Find your collection week on the city’s schedule tool or call 3-1-1.'],
      url: 'https://dallascityhall.com/departments/sanitation/Pages/brush_and_bulky.aspx', label: 'City of Dallas brush and bulky item collection',
    },
    exchange: { text: 'The Dallas Police Department, with OfferUp, set up a Safe Exchange Zone at the South Central Patrol Division, 1999 E. Camp Wisdom Road, according to a March 2025 NBC 5 report. Confirm the location and hours with the department before you go.', url: 'https://www.nbcdfw.com/news/local/fatal-facebook-marketplace-police-safe-exchange-zones/3799642/', label: 'NBC 5: DFW safe exchange zones' },
    donate: ['dallashabitat', 'goodwilldallas', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Dallas, TX?', 'Search YupFree with your ZIP code and choose a distance. It shows Trash Nothing and YupFree community listings and links to Marketplace, Craigslist, Nextdoor and OfferUp searches for the same area.'],
      ['How does Dallas bulky trash pickup work?', 'Eligible homes get monthly brush and bulky pickup, up to 10 cubic yards, set just behind the curb between Thursday and Sunday before your assigned week. Appliances with coolant are not collected curbside.'],
      ['Where can I donate furniture in Dallas?', 'Dallas Area Habitat for Humanity ReStores, Goodwill Dallas and The Salvation Army accept gently used furniture. Each has its own acceptance rules and pickup terms.'],
      ['Is there a safe exchange zone in Dallas?', 'Dallas Police set up an exchange zone at the South Central Patrol Division on E. Camp Wisdom Road. Check current availability before you go.'],
    ],
  }),
  C({
    slug: 'arlington-tx', name: 'Arlington', zip: '76010', radius: 15, county: 'Tarrant County',
    zips: ['76001', '76002', '76006', '76010', '76011', '76012', '76013', '76014', '76015', '76016', '76017', '76018'],
    nearby: ['fort-worth-tx', 'dallas-tx', 'grapevine-tx', 'irving-tx'],
    tagline: 'Free furniture and household items in Arlington, TX',
    intro: [
      'Arlington sits between Fort Worth and Dallas, so a search from here reaches both cities in under 20 miles. That makes it a good place to hunt for larger pieces, or to find a giver willing to meet halfway.',
      'YupFree searches Trash Nothing and community listings and opens the same search on Marketplace, Craigslist, Nextdoor and OfferUp. Giving something away is free and unlimited.',
    ],
    context: [
      'The University of Texas at Arlington and many apartment communities create steady turnover. Desks, futons and shelving are common to look for.',
      'Arlington collects bulky items weekly on your regular collection day, so a giveaway that is not claimed within a few days still has a fallback.',
      'For big items, bring straps and a helper. Arlington’s own guidance asks residents to consider donating usable furniture before setting it out as trash.',
    ],
    searches: [['Desks and study furniture', 'desk'], ['Futons and sleeper sofas', 'futon'], ['Shelving and storage', 'shelf'], ['Kitchen tables', 'kitchen table']],
    curbside: {
      title: 'Arlington curbside bulky pickup',
      body: ['Arlington residential customers can set out up to 2 cubic yards of bulky household items each week, by 7 a.m. on their collection day, with no appointment (the city’s hauler is Republic Services). Larger items such as refrigerators, water heaters, washers and ovens require a phone call to Republic Services at 817-317-2000 to schedule. The city’s page also mentions free annual landfill coupons for residents who need to dispose of several bulky items at once.',
        'The city’s own page suggests donating usable items first, which is exactly what a free listing does.'],
      url: 'https://www.arlingtontx.gov/city_hall/departments/garbage_recycling/garbage_disposal/curbside_collection', label: 'City of Arlington curbside collection',
    },
    exchange: { text: 'Arlington Police offer Safe Exchange Zones in the parking lots of all four police stations: Ott Cribbs Public Safety Building (620 W. Division St.), South District (1030 SW Green Oaks Blvd.), West District (2060 W. Green Oaks Blvd.) and East District (2001 New York Ave.). Station hours vary.', url: 'https://www.arlingtontx.gov/News-Articles/2025/March/Safe-Exchange-Zones-Available-at-All-Four-Arlington-Police-Stations', label: 'City of Arlington announcement' },
    donate: ['trinity', 'goodwillnct', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Arlington, TX?', 'Search YupFree with an Arlington ZIP such as 76010 or 76013 and a 15-mile distance. You will see Trash Nothing and YupFree listings plus one-tap searches on the big marketplaces.'],
      ['Does Arlington pick up bulky items?', 'Yes. Up to 2 cubic yards of bulky household items are collected each week on your regular collection day, set out by 7 a.m. Large appliances need a call to Republic Services at 817-317-2000.'],
      ['Is there a safe meetup spot in Arlington?', 'Arlington Police have exchange zones at all four police stations. Check station hours before you go.'],
      ['Where can I donate furniture in Arlington?', 'There is a Trinity Habitat ReStore at 905 W. Mayfield Rd. Goodwill and The Salvation Army also accept usable furniture; call first about large pieces.'],
    ],
  }),
  C({
    slug: 'southlake-tx', name: 'Southlake', zip: '76092', radius: 15, county: 'Tarrant County',
    zips: ['76092'],
    nearby: ['keller-tx', 'grapevine-tx', 'north-richland-hills-tx', 'fort-worth-tx'],
    tagline: 'Free furniture and household goods near Southlake, TX',
    intro: [
      'Southlake’s main ZIP code is 76092. When people upgrade furniture, redo a playroom or clear a garage, giving things away to a neighbor can be easier than hauling them out. This page helps you find those items and handle pickup safely.',
      'YupFree searches Trash Nothing and community listings, and gives you one-tap links to Marketplace, Craigslist, Nextdoor, OfferUp, Buy Nothing and Freecycle searches. Free to list, unlimited listings.',
    ],
    context: [
      'A 15-mile search from 76092 covers Southlake, Keller, Grapevine, Colleyville and the north edge of Fort Worth.',
      'Southlake offers bulky pickup twice a week on regular trash days, so a giveaway can wait until the weekend and still have a fallback.',
      'For sofas and sectionals, ask the giver for dimensions and photos, and measure your doorways before you drive over.',
    ],
    searches: [['Sectional sofas', 'sectional'], ['Children’s furniture and playroom items', 'toy'], ['Patio furniture', 'patio'], ['Exercise equipment', 'treadmill']],
    curbside: {
      title: 'Southlake bulky-waste pickup',
      body: ['Southlake’s hauler, Community Waste Disposal (CWD), collects bulky waste on your regular trash days, up to 2 cubic yards per collection at no charge. Each item can weigh up to 150 pounds. Furniture, bundled carpet, washers, dryers and kitchen appliances are accepted; tires, batteries, household hazardous waste and loose debris are not.',
        'Residents also get free monthly drop-offs at CWD’s transfer station, up to six cubic yards a month. Call CWD at 972-392-9300, option 2, for questions or a special pickup estimate.'],
      url: 'https://www.cityofsouthlake.com/216/Trash-Recycling', label: 'City of Southlake trash and recycling',
    },
    exchange: { text: 'The Southlake Police Department has been listed as a designated exchange area at 600 State Street. Because policies change, call the department’s non-emergency line to confirm before you plan a handoff there. Otherwise choose a busy, well-lit parking lot during daylight.', url: 'https://www.cityofsouthlake.com/4390/Police-and-Fire-Locations', label: 'City of Southlake police and fire locations' },
    donate: ['trinity', 'goodwillnct', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Southlake, TX?', 'Search YupFree with ZIP 76092 and a 15-mile distance. It also covers nearby Keller, Grapevine and north Fort Worth.'],
      ['How does bulky pickup work in Southlake?', 'Community Waste Disposal collects bulky waste, up to 2 cubic yards at no charge, on your regular trash days. Items up to 150 pounds are accepted.'],
      ['Can I drop bulky items off in Southlake?', 'Residents get free monthly drop-offs at CWD’s transfer station, up to six cubic yards per month. Check the city page for details.'],
      ['Where can I donate furniture near Southlake?', 'Trinity Habitat ReStores in Tarrant County, Goodwill and The Salvation Army accept usable furniture. Call or check their sites first.'],
    ],
  }),
  C({
    slug: 'north-richland-hills-tx', name: 'North Richland Hills', zip: '76180', radius: 15, county: 'Tarrant County',
    zips: ['76180', '76182'],
    nearby: ['keller-tx', 'fort-worth-tx', 'grapevine-tx', 'arlington-tx'],
    tagline: 'Free furniture and household items in North Richland Hills, TX',
    intro: [
      'North Richland Hills (NRH) sits in the middle of Northeast Tarrant County. A 15-mile search from ZIP 76180 reaches Hurst, Euless, Bedford, Watauga, Keller and north Fort Worth, so you can compare listings across several communities.',
      'YupFree searches Trash Nothing and community listings, and gives one-tap links to the big marketplaces. Giving something away is free, and listings are unlimited.',
    ],
    context: [
      'NRH has two ZIP codes, 76180 and 76182. Search both if you are near the boundary.',
      'NRH collects bulky items with regular trash pickup instead of on a separate bulk day, so there is no fixed monthly window to plan around, but there are item and size rules.',
      'Smaller household items such as lamps, cookware and shelving are easy to carry and fit in any car, so they are good first searches.',
    ],
    searches: [['Kitchen and cookware', 'dishes'], ['Lamps and decor', 'lamp'], ['Shelving', 'shelf'], ['Lawn and garden tools', 'garden']],
    curbside: {
      title: 'North Richland Hills bulky items',
      body: ['According to the city’s Acceptable Garbage page, North Richland Hills does not run a separate bulk-trash day. Furniture, mattresses and household appliances can be set out with your regular trash collection. Refrigerators and freezers need a certified technician’s tag showing the refrigerant was removed, and the city excludes dirt, concrete, rocks, bricks, shingles, tires and hazardous materials.',
        'Confirm limits with the city or Republic Services before putting out a large pile.'],
      url: 'https://www.nrhtx.com/146/Acceptable-Garbage', label: 'North Richland Hills acceptable garbage',
    },
    exchange: { text: 'We could not confirm a published exchange zone for North Richland Hills. Call the police department’s non-emergency line to ask, or meet in a busy, well-lit public lot in daylight with a friend.', url: 'https://www.nrhtx.com/', label: 'City of North Richland Hills' },
    donate: ['trinity', 'goodwillnct', 'satruck'],
    faqs: [
      ['Where can I find free furniture in North Richland Hills?', 'Search YupFree with ZIP 76180 or 76182 and a 15-mile distance. Results include Trash Nothing and YupFree community listings, and links to other marketplaces.'],
      ['Does North Richland Hills have bulk trash pickup?', 'The city says there is no separate bulk-trash day: bulky items go out with your regular collection, subject to its acceptable-items rules. Refrigerants must be removed and tagged.'],
      ['What can’t I put out as bulky trash in NRH?', 'The city lists dirt, concrete, rocks, bricks, shingles, tires and hazardous materials as items not accepted.'],
      ['Where can I donate furniture near North Richland Hills?', 'Trinity Habitat ReStores, Goodwill and The Salvation Army accept usable furniture. Call first about large items.'],
    ],
  }),
  C({
    slug: 'denton-tx', name: 'Denton', zip: '76201', radius: 20, county: 'Denton County',
    zips: ['76201', '76205', '76207', '76208', '76209', '76210'],
    nearby: ['keller-tx', 'plano-tx', 'grapevine-tx', 'fort-worth-tx'],
    tagline: 'Free furniture, dorm and apartment items in Denton, TX',
    intro: [
      'Denton is a college town: the University of North Texas and Texas Woman’s University are both here. That means desks, futons, mini-fridges and kitchen basics changing hands around the end of each semester, plus year-round apartment moves.',
      'YupFree searches Trash Nothing and community listings, and gives you one-tap links to Marketplace, Craigslist, Nextdoor and OfferUp. If you are leaving town, listing your furniture is free.',
    ],
    context: [
      'Denton is spread out. A 20-mile search from ZIP 76201 reaches Lake Dallas, Corinth, Argyle and parts of Lewisville, which is why we default to a wider distance here.',
      'UNT student groups run free events such as a spring clothing swap, which shows demand for reuse on campus.',
      'City pickup of bulky items has to be scheduled in advance, so plan ahead if a giveaway falls through.',
    ],
    searches: [['Futons and sofas', 'futon'], ['Desks and chairs', 'desk'], ['Mini fridges and small appliances', 'fridge'], ['Bikes', 'bike']],
    curbside: {
      title: 'Denton bulky item pickup',
      body: ['The City of Denton includes bulky-item pickup with residential solid-waste service, and it must be scheduled: call (940) 349-8700 or use the city’s self-service form by 3 p.m. one business day before your regular collection day. The city’s page lists two bulky pickups per week at no extra charge, with additional items at $5 each. Bulky items are household items that will not fit in a trash cart; construction and remodeling materials are not included.',
        'Because you have to schedule it, list on YupFree first and schedule a city pickup only if nobody wants the item.'],
      url: 'https://www.cityofdenton.com/354/Bulky-Waste', label: 'City of Denton bulky waste',
    },
    exchange: { text: 'We could not confirm a current police exchange zone in Denton. Call the Denton Police Department’s non-emergency line to ask, or meet in a busy, well-lit public lot in daylight and bring a friend, especially for large pickups.', url: 'https://www.cityofdenton.com/', label: 'City of Denton' },
    donate: ['dentonhabitat', 'goodwillnct', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Denton, TX?', 'Search YupFree with ZIP 76201, 76205 or 76210 and a 20-mile distance. You will see Trash Nothing and YupFree listings and one-tap searches on the big marketplaces.'],
      ['How do I schedule bulky pickup in Denton?', 'Call (940) 349-8700 or use the city’s self-service form by 3 p.m. one business day before your regular collection day. Check the city page for current limits and fees.'],
      ['Where can I donate furniture in Denton?', 'Habitat for Humanity of Denton County’s ReStore is at 1805 Cornell Lane. Check whether pickup is available, since drop-off may be the only option. Goodwill and The Salvation Army also accept usable furniture.'],
      ['I’m a student moving out of Denton. What should I do with furniture?', 'List it for free on YupFree a week or two before you leave, then donate or schedule a city pickup for anything left.'],
    ],
  }),
  C({
    slug: 'plano-tx', name: 'Plano', zip: '75024', radius: 15, county: 'Collin County',
    zips: ['75023', '75024', '75025', '75074', '75075', '75093', '75094'],
    nearby: ['dallas-tx', 'irving-tx', 'denton-tx', 'keller-tx'],
    tagline: 'Free furniture and household items in Plano, TX',
    intro: [
      'Plano is a mix of suburban neighborhoods, townhomes and apartments in Collin County. Moves, remodels and upgrades keep furniture, appliances and kids’ gear changing hands, and this page helps you find the free ones.',
      'YupFree searches Trash Nothing and community listings and opens the same search on Marketplace, Craigslist, Nextdoor and OfferUp. Giving something away is free and unlimited.',
    ],
    context: [
      'Plano’s curbside bulky pickup happens once a month, so listing an item for free is often the faster way to clear it.',
      'A 15-mile search from 75024 reaches Frisco, Richardson, Allen, McKinney and Garland.',
      'Plano Police Department posts say exchanges can happen in the lobby of its police stations or in their camera-equipped lots.',
    ],
    searches: [['Kids’ furniture', 'toddler bed'], ['Patio sets', 'patio'], ['Desks and home-office furniture', 'desk'], ['Dining tables', 'dining table']],
    curbside: {
      title: 'Plano monthly bulky waste collection',
      body: ['Plano provides one free bulky-waste collection each month for residential customers. Put items out no earlier than five days before your assigned day and by 7 a.m. on that day. Furniture, mattresses, bicycles, carpet cut into sections under 50 pounds and some appliances are accepted. Brush, tires, hazardous waste and construction debris are excluded, and refrigerators, freezers and air conditioners require paid collection.',
        'Because there is only one monthly window, listing a usable item on YupFree between collections gives it a chance to find a new home first.'],
      url: 'https://www.plano.gov/bulky-waste-accepted-items', label: 'City of Plano bulky waste accepted items',
    },
    exchange: { text: 'Plano Police Department has offered exchanges at its Main Police Station, 909 14th Street, and its North substation, 7501-A Independence Parkway, in the lobby during open hours or in camera-equipped lots after hours. Hours change, so check with the department.', url: 'https://nextdoor.com/agency-post/tx/plano/plano-police-department/safer-exchange-zones-134444593/', label: 'Plano Police Department post' },
    donate: ['collinhabitat', 'goodwilldallas', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Plano, TX?', 'Search YupFree with a Plano ZIP such as 75024 or 75093 and a 15-mile distance. It also shows Trash Nothing listings and one-tap searches on the big marketplaces.'],
      ['How does Plano bulky trash pickup work?', 'There is one free pickup a month for residential customers. Set items out no earlier than five days before your day and by 7 a.m. Refrigerators, freezers and air conditioners require paid collection.'],
      ['Where can I donate furniture in Plano?', 'Habitat for Humanity Collin County’s ReStore is at 2060 Couch Drive in McKinney and offers free pickup of large furniture to eligible donors. Goodwill and The Salvation Army also accept usable furniture.'],
      ['Is there a safe place to do a pickup in Plano?', 'Plano Police has offered exchanges at its Main Police Station and North substation. Confirm hours first.'],
    ],
  }),
  C({
    slug: 'irving-tx', name: 'Irving', zip: '75038', radius: 15, county: 'Dallas County',
    zips: ['75038', '75039', '75060', '75061', '75062', '75063'],
    nearby: ['dallas-tx', 'grapevine-tx', 'arlington-tx', 'plano-tx'],
    tagline: 'Free furniture and household items in Irving, TX',
    intro: [
      'Irving sits between Dallas and Fort Worth, close to DFW Airport and Las Colinas. A 15-mile search from ZIP 75038 reaches Dallas, Grand Prairie, Coppell, Grapevine and parts of Arlington, so it is one of the best bases for comparing both sides of the Metroplex.',
      'YupFree searches Trash Nothing and community listings, and links to Marketplace, Craigslist, Nextdoor, OfferUp, Buy Nothing and Freecycle searches. Listing your own items is free.',
    ],
    context: [
      'In apartment and townhome areas, small furniture, lamps and kitchen items are the easiest to move, so they are good first searches.',
      'Irving collects up to four bulky household items per week on your regular trash day, which gives a giveaway a built-in fallback.',
      'Irving’s north and south halves have different collection days, divided at State Highway 183.',
    ],
    searches: [['Small kitchen appliances', 'microwave'], ['Couches and chairs', 'couch'], ['Dressers', 'dresser'], ['Lamps and decor', 'lamp']],
    curbside: {
      title: 'Irving bulky waste collection',
      body: ['Irving Solid Waste Services collects bulky items on the same day as your regular trash and curbside recycling, up to four items a week. A bulky item is a household item that is easily moveable around the house, such as a sofa, chair, table, lamp or mattress. Construction and demolition debris, rock and tires are not accepted. Call (972) 721-8059 with questions.',
        'Place items where the boom truck can reach them, clear of cars, lines and mailboxes.'],
      url: 'https://irvingtx.gov/bulky-waste', label: 'City of Irving brush and bulky waste',
    },
    exchange: { text: 'The Irving Police Department has an Exchange Zone in the front parking lot of the Criminal Justice Center at 305 N. O’Connor Road, marked by a sign and two designated parking spaces and under continuous video surveillance.', url: 'https://irvingtx.gov/exchange-zone', label: 'City of Irving Exchange Zone' },
    donate: ['dallashabitat', 'goodwilldallas', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Irving, TX?', 'Search YupFree with ZIP 75038 and a 15-mile distance. You will see Trash Nothing and YupFree listings and one-tap searches on other marketplaces.'],
      ['How many bulky items can I put out in Irving?', 'The city allows a maximum of four bulky items a week, collected on the same day as your regular trash pickup. Bulky items are household items that are easily moveable around the house.'],
      ['Where is Irving’s safe exchange zone?', 'In the front parking lot of the Criminal Justice Center at 305 N. O’Connor Road. It is marked and under continuous video surveillance.'],
      ['Where can I donate furniture near Irving?', 'Dallas Area Habitat for Humanity ReStores, Goodwill Dallas and The Salvation Army accept usable furniture. Call or check their sites first.'],
    ],
  }),
  C({
    slug: 'grapevine-tx', name: 'Grapevine', zip: '76051', radius: 15, county: 'Tarrant County',
    zips: ['76051'],
    nearby: ['southlake-tx', 'keller-tx', 'irving-tx', 'north-richland-hills-tx'],
    tagline: 'Free furniture and household items in Grapevine, TX',
    intro: [
      'Grapevine is a small city next to DFW Airport and Lake Grapevine, and a short drive from Southlake, Colleyville, Keller and Irving. A 15-mile search from ZIP 76051 reaches all of them.',
      'YupFree searches Trash Nothing and community listings and gives you one-tap links to Marketplace, Craigslist, Nextdoor and OfferUp. Giving something away is free.',
    ],
    context: [
      'Grapevine runs scheduled bulk collection days (see below), so check the calendar before you plan a giveaway.',
      'Grapevine’s Police Department has a dedicated E-Commerce Exchange Zone for handoffs.',
      'Because the city is small and central, it is a convenient halfway point between Dallas-side and Fort Worth-side neighborhoods.',
    ],
    searches: [['Couches', 'couch'], ['Home-office furniture', 'desk'], ['Yard and garden items', 'garden'], ['Baby gear', 'stroller']],
    curbside: {
      title: 'Grapevine bulk collection days',
      body: ['Grapevine collects bulk and large items on set days: the 2nd and 4th Tuesday (and the 5th Tuesday when there is one) in North Grapevine, and the same Wednesdays in South Grapevine, according to the city’s service calendar. Place items behind the curb by 7 a.m. and keep them clear of parked cars, fences, trees, mailboxes and water meters. Furniture, appliances, carpet, grills, fencing and mattresses are included.',
        'Check the city’s current service calendar, because holidays and schedules change.'],
      url: 'https://www.grapevinetexas.gov/795/Solid-Waste-Trash-Garbage', label: 'City of Grapevine solid waste',
    },
    exchange: { text: 'Grapevine Police Department’s E-Commerce Exchange Zone is in the front parking lot of the Public Safety Building and Municipal Courts at 1027 Ira E. Woods Avenue. The department recommends daylight, bringing someone with you, and being suspicious if the buyer or seller changes the agreed location.', url: 'https://www.grapevinepd.org/297/E-Commerce-Exchange-Zone', label: 'Grapevine PD E-Commerce Exchange Zone' },
    donate: ['trinity', 'goodwillnct', 'satruck'],
    faqs: [
      ['Where can I find free furniture in Grapevine, TX?', 'Search YupFree with ZIP 76051 and a 15-mile distance. It covers Grapevine, Southlake, Keller, Colleyville and parts of Irving and Fort Worth.'],
      ['When is bulk trash collected in Grapevine?', 'The 2nd, 4th and, when applicable, 5th Tuesday in North Grapevine and Wednesday in South Grapevine, per the city service calendar.'],
      ['Where is Grapevine’s safe exchange zone?', 'In the front parking lot of the Public Safety Building and Municipal Courts at 1027 Ira E. Woods Avenue.'],
      ['Where can I donate furniture near Grapevine?', 'Trinity Habitat ReStores, Goodwill and The Salvation Army accept usable furniture. Call or check their sites first.'],
    ],
  }),
];

const donateOrgs = {
  trinity: { name: 'Trinity Habitat for Humanity ReStore (Tarrant County)', text: 'Accepts usable furniture at North Fort Worth (4433 River Oaks Blvd.), South Fort Worth (3420 S. Grove St.) and Arlington (905 W. Mayfield Rd.). Ask about pickup terms.', url: 'https://www.trinityhabitat.org/donate' },
  goodwillnct: { name: 'Goodwill North Central Texas', text: 'Donation stations in the Fort Worth area. Mattresses are not accepted, and large furniture is not taken at every location, so call ahead.', url: 'https://www.goodwillnct.org' },
  goodwilldallas: { name: 'Goodwill Dallas', text: 'Accepts furniture in good condition at its donation centers. See its donation guidelines.', url: 'https://www.goodwilldallas.org/donation-guidelines/' },
  satruck: { name: 'The Salvation Army', text: 'Offers donation pickup by ZIP code. Confirm that furniture pickup is available for your address.', url: 'https://satruck.org' },
  dallashabitat: { name: 'Dallas Area Habitat for Humanity ReStore', text: 'Two Dallas stores (Walnut Hill Lane and North Hampton Road). Free pickup for qualifying gently used furniture; schedule through their site.', url: 'https://dallasareahabitat.org/schedule-a-pickup/' },
  dentonhabitat: { name: 'Habitat for Humanity of Denton County ReStore', text: '1805 Cornell Lane, Denton. Check whether pickup is available; drop-off may be the only option.', url: 'https://www.habitatdentonrestore.org/' },
  collinhabitat: { name: 'Habitat for Humanity Collin County ReStore', text: '2060 Couch Drive, McKinney. Free pickup of large furniture from a garage or driveway, according to the store.', url: 'https://habitatcollincounty.org/what-we-do/restore.html' },
  reFrog: { name: 'TCU ReFrog (campus move-out program)', text: 'TCU’s student-led program collects usable dorm items at spring move-out and offers them to the campus community first. It is for the TCU community, not the public.', url: 'https://www.tcu.edu/news/2025/third-annual-refrog-doubles-donations-impact.php' },
};

donateOrgs.habitatnat = { name: 'Habitat for Humanity ReStore', text: 'Resale stores that take usable furniture, appliances and building materials in many areas. Use the ReStore locator to find the nearest one and ask about pickup.', url: 'https://www.habitat.org/restores' };
donateOrgs.goodwillnat = { name: 'Goodwill', text: 'Local Goodwill organizations accept furniture in good condition at many donation centers. Check what your nearest location takes before you drive over.', url: 'https://www.goodwill.org/donate/' };

// Big-city pages (generated from data, see metros.js). The ten DFW pages above stay hand-researched.
const { metros, attachNearby } = require('./metros');
cities.push(...metros);
attachNearby(cities);

const bySlug = Object.fromEntries(cities.map((c) => [c.slug, c]));
module.exports = { cities, bySlug, donateOrgs, CHECKED };
