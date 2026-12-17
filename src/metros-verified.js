// Local rules for the 20 largest non-DFW city pages, taken from official city, utility and police web pages.
// Each item carries its source URL(s). Last checked: November 2026 (2026-11-27).
// bulky:    { text: [paragraphs], faq: short answer, src: [[label, url], ...] }
// exchange: { kind: 'program' (a police-designated exchange zone), 'advice' (official police guidance, no designated zone),
//             or 'stations' (no official program found: we only point to the department's station list) ,
//             text, spots: [[name, address], ...], src: [[label, url], ...] }
// Nothing here is guessed. If an item could not be verified it is left out, and the page keeps its "not verified" wording.
const CHECKED = 'November 2026';
const stations = (name, pd, label, url) => ({
  kind: 'stations',
  text: `We could not find a designated safe-exchange zone for ${name} on the ${pd}’s official website, so we are not naming one. Police station lobbies and parking lots are commonly suggested as public places to meet; the ${pd} lists its stations at the link below. Call the station before you go to check lobby hours.`,
  spots: [],
  src: [[label, url]],
});
const V = {
  'new-york-ny': {
    bulky: {
      text: ['New York City’s Department of Sanitation (DSNY) removes bulk items from residential buildings for free, and no appointment is needed: DSNY no longer offers or schedules bulk pick-up appointments. You can set out up to six items per collection day, at the curb between 6 PM and midnight the night before collection. Items that are mostly metal or rigid plastic go out the night before your recycling day; everything else goes out the night before your bulk trash day.',
        'Mattresses and box springs must be sealed in a plastic bag, and appliances with CFCs or Freon, such as refrigerators and air conditioners, need a separate CFC removal appointment. Items must not block the sidewalk or sit in front of another property.'],
      faq: 'No appointment is needed. DSNY collects up to six bulk items per collection day. Set them at the curb between 6 PM and midnight the night before: metal and rigid plastic items before your recycling day, everything else before your bulk trash day. Look up your days on NYC311.',
      src: [['NYC311: Bulk Item Disposal', 'https://portal.311.nyc.gov/article/?kanumber=KA-01969']],
    },
    exchange: {
      kind: 'program',
      text: 'The NYPD says E-Commerce Exchange Zones are available at every NYPD precinct, for finishing a sale or handoff you arranged online. Use the NYPD precinct finder to find the one nearest you.',
      spots: [],
      src: [['NYPD notice on NYC Public Schools Parent University', 'https://parentu.schools.nyc/news/newsdetail/333'], ['NYPD: Find Your Precinct', 'https://www.nyc.gov/site/nypd/bureaus/patrol/find-your-precinct.page']],
    },
  },
  'los-angeles-ca': {
    bulky: {
      text: ['LA Sanitation and Environment (LASAN) picks up bulky items such as furniture, mattresses and carpet at no additional charge, with no limit on the number of pickups, on your regular trash day. Schedule at least one business day before your collection day through the MyLA311 app or website, or by calling LASAN’s 24-hour Customer Care Center at 1-800-773-2489, and have a list of the items ready.',
        'LASAN also holds free monthly bulky-item drop-off days at five yards around the city if you would rather not wait for a pickup.'],
      faq: 'LASAN picks up bulky items free, with no limit, on your regular trash day. Schedule at least one business day ahead in the MyLA311 app or website, or call 1-800-773-2489.',
      src: [['LA Sanitation: Schedule a Bulky Item Pickup', 'https://sanitation.lacity.gov/services/schedule-bulky-item-pickup']],
    },
    exchange: stations('Los Angeles', 'Los Angeles Police Department', 'LAPD: Find Your Local Police Station', 'https://www.lapdonline.org/find-your-local-police-station/'),
  },
  'chicago-il': {
    bulky: {
      text: ['The Department of Streets and Sanitation collects residential garbage from single-family homes and buildings of four units or fewer; larger buildings use private haulers. Under the city’s sanitation rules, you must arrange a bulk pickup with your ward’s Streets and Sanitation superintendent before you put out any large item or extra load of trash, and doors or lids must come off discarded refrigerators and freezers.'],
      faq: 'Arrange it first: the city’s sanitation rules say to set up a bulk pickup with your ward’s Streets and Sanitation superintendent before any large item goes out. City service covers homes and buildings of four units or fewer.',
      src: [['City of Chicago: Sanitation Code', 'https://www.chicago.gov/city/en/depts/streets/provdrs/streets_san/svcs/sanitation_ordinance.html']],
    },
    exchange: stations('Chicago', 'Chicago Police Department', 'City of Chicago: Police Stations', 'https://www.chicago.gov/city/en/depts/cpd/dataset/police_stations.html'),
  },
  'houston-tx': {
    bulky: {
      text: ['Houston Solid Waste Management collects heavy trash (bulky items and tree waste) every other month, in February, April, June, August, October and December, on a day assigned to your address. Look up your day with the city’s online lookup or the HTX Collects app. Set items out between 6 p.m. the Friday before and 7 a.m. on your collection day, just behind the curb, up to 8 cubic yards per set-out.',
        'Furniture, mattresses, carpet and most appliances are accepted. Electronics, chemicals, and refrigerators without a technician’s tag showing the refrigerant was removed are not, and buildings with more than eight units are not served.'],
      faq: 'Every other month (February, April, June, August, October and December) on a day assigned to your address. Check it in the HTX Collects app, and set items out between 6 p.m. the Friday before and 7 a.m. on collection day.',
      src: [['City of Houston: Heavy Trash Collection', 'https://houstontx.gov/solidwaste/heavytrash']],
    },
    exchange: {
      kind: 'advice',
      text: 'The Houston Police Department’s own advice is to meet in a public place, and it calls the parking lot of a police station, fire station or library an excellent meeting spot during business hours. HPD officers will not check serial numbers or witness the exchange, so bring a friend.',
      spots: [],
      src: [['Houston Police: Advice on Safe Transactions', 'https://houstontx.gov/police/safe-transactions.htm']],
    },
  },
  'phoenix-az': {
    bulky: {
      text: ['Phoenix collects bulk trash by appointment only. Schedule online on the city’s bulk trash page or call 602-262-6251, at least three business days ahead; each household gets four collection opportunities a year. Put items out no more than seven days before your appointment, since setting them out earlier violates city ordinance.',
        'The scheduler blocks out Halloween, Thanksgiving, Christmas and New Year’s Day plus the seven days after each, and some neighborhoods book one date for the whole community, so check that list before you book.'],
      faq: 'By appointment only. Book online or at 602-262-6251 at least three business days ahead; you get four pickups a year, and items can go out no more than seven days before the appointment.',
      src: [['City of Phoenix: Bulk Trash', 'https://www.phoenix.gov/administration/departments/publicworks/residential-trash-recycling/bulk-trash-pickup.html']],
    },
    exchange: stations('Phoenix', 'Phoenix Police Department', 'Phoenix Police: Find My Precinct', 'https://www.phoenix.gov/administration/departments/police/public-safety-services/find-my-precinct.html'),
  },
  'philadelphia-pa': {
    bulky: {
      text: ['Philadelphia’s Department of Sanitation picks up large appliances (refrigerator doors removed), household furniture, large toys, flat-screen TVs and passenger car tires by appointment, for single-family homes and buildings with up to six units; larger buildings and condos need a private hauler. Book through the city’s bulky-item collection page.',
        'With regular trash, the city also takes up to two compactible items, such as a sofa or mattress, per week. Mattresses and box springs set out at the curb must be sealed in plastic mattress bags.'],
      faq: 'Book a bulk collection appointment on phila.gov for appliances, furniture and similar items. With regular trash, up to two compactible items such as a sofa or bagged mattress are taken per week.',
      src: [['City of Philadelphia: Schedule trash collection for bulky household items', 'https://www.phila.gov/services/trash-recycling-city-upkeep/schedule-trash-collection-for-bulky-household-items/'], ['City of Philadelphia: Residential trash and recycling rules', 'https://www.phila.gov/departments/department-of-sanitation/about/rules-and-regulations/residential-trash-and-recycling-rules/']],
    },
    exchange: stations('Philadelphia', 'Philadelphia Police Department', 'Philadelphia Police: Districts List', 'https://www.phillypolice.com/district/districts-list/'),
  },
  'san-antonio-tx': {
    bulky: {
      text: ['San Antonio’s Solid Waste Management Department collects brush and bulky items at the curb twice a year. A door hanger arrives 7 to 10 days ahead with the date to set your pile out; the Find My Collection Day tool gives an estimate. Have the pile out by 7 a.m. on the Monday of your collection week, within eight feet of the curb and no larger than eight cubic yards.',
        'Keep brush out of a bulky pile (and the reverse), since mixed or late piles can bring a fine plus a collection fee. For an extra pickup, request a paid out-of-cycle collection through 311 or 210-207-6000.'],
      faq: 'Twice a year. A door hanger tells you when to set out your pile 7 to 10 days ahead; have it at the curb by 7 a.m. on the Monday of your collection week, no larger than eight cubic yards.',
      src: [['City of San Antonio: Curbside Brush & Bulky Item Collection', 'https://www.sa.gov/Directory/Departments/SWMD/Brush-Bulky/Curbside']],
    },
    exchange: stations('San Antonio', 'San Antonio Police Department', 'City of San Antonio: Police Substations', 'https://www.sa.gov/Directory/Departments/SAPD/About/Substations'),
  },
  'san-diego-ca': {
    bulky: {
      text: ['The City of San Diego does not currently offer bulky-item pickup. A planned bulky-item pickup service was paused until further notice as part of the trash fee reductions adopted in 2026; regular trash, recycling and organics collection continues as normal. Until that changes, giving a large item away, donating it, or hauling it to a disposal site yourself are the options.'],
      faq: 'The City of San Diego does not offer bulky-item pickup right now; a planned service is paused until further notice. Give the item away, donate it, or haul it yourself.',
      src: [['City of San Diego: Trash Service FAQ', 'https://www.sandiego.gov/environmental-services/trash-service-updates/faq']],
    },
    exchange: stations('San Diego', 'San Diego Police Department', 'San Diego Police: Contact and stations', 'https://www.sandiego.gov/police/contact'),
  },
  'jacksonville-fl': {
    bulky: {
      text: ['Jacksonville collects household bulk items such as furniture, mattresses and grills at the curb, but the schedule varies by item type and service area, so confirm yours with the city’s collection schedule lookup. Set items out by 6 a.m. on collection day within five feet of the curb, cut carpet, fencing and wood to five or six feet or less, and wrap and tape glass.',
        'Tires and appliances must be scheduled separately; call 630-CITY (904-630-2489) or use MyJax.'],
      faq: 'It depends on the item and your service area, so check the city’s schedule lookup. Set items out by 6 a.m. on collection day; schedule tires and appliances through 630-CITY or MyJax.',
      src: [['City of Jacksonville: Household Bulk Collection', 'https://www.jacksonville.gov/departments/office-of-administrative-services/solid-waste/household-bulk-collection']],
    },
    exchange: {
      kind: 'program',
      text: 'The Jacksonville Sheriff’s Office invites people to complete online-marketplace exchanges of legal merchandise at its manned locations, in the lobby or the parking lot, Monday through Friday from 8 a.m. to 5 p.m.:',
      spots: [['JSO Headquarters', '532 Riverside Avenue, Jacksonville, FL 32202'], ['District 2 Substation', 'Merrill Crossing, 9119 Merrill Road, Jacksonville, FL 32225'], ['District 4 Substation', 'Cedar Hills Shopping Center, 3726 Blanding Boulevard, Jacksonville, FL 32210'], ['District 5 Substation', 'Edward Waters University, 1767 Kings Road, Jacksonville, FL 32209'], ['District 6 Substation', 'Rutgers Plaza, 1680 Dunn Avenue, Suite 39, Jacksonville, FL 32218']],
      src: [['Jacksonville Sheriff’s Office: Safer Transaction', 'https://www.jaxsheriff.org/Your-Resources/services.aspx']],
    },
  },
  'san-jose-ca': {
    bulky: {
      text: ['San José’s Junk Pickup program is free for single-family homes and multi-family complexes, for owners and renters. Request an appointment for up to 12 items at 311.SanJoseCA.gov, in the San José 311 app, by dialing 3-1-1, or at (408) 535-3500. Pickups fall on your regular collection day, and a confirmation email with set-out instructions follows within two business days.',
        'Put items out no more than 24 hours before the appointment, on the street next to the curb, not in a red zone, by a hydrant or next to a parked car. Early set-outs can be treated as illegal dumping.'],
      faq: 'Free by appointment for up to 12 items. Request it at 311.SanJoseCA.gov, by dialing 3-1-1 or at (408) 535-3500; pickup is on your regular collection day, and items go out no more than 24 hours before.',
      src: [['City of San José: Junk Pickup', 'https://www.sanjoseca.gov/junkpickup']],
    },
    exchange: stations('San José', 'San José Police Department', 'San José Police Headquarters', 'https://www.sjpd.org/Home/Components/FacilityDirectory/FacilityDirectory/2/677'),
  },
  'austin-tx': {
    bulky: {
      text: ['Austin Resource Recovery runs bulk collection on demand for its residential customers, single-family homes up to fourplexes. Book up to three bulk collections a year in the Austin Recycles app, online, or through Austin 3-1-1 at 512-974-2000; nothing is picked up without an appointment. Set items at the curb by 5:30 a.m. on the appointment date, not in an alley, in separate piles for metal and rigid plastic, other items, and tires.',
        'The city notes that furniture collected this way cannot currently be recycled or reused, and it asks residents to rehome usable furniture first.'],
      faq: 'On demand: book up to three collections a year in the Austin Recycles app, online or through 3-1-1 (512-974-2000), and set items out by 5:30 a.m. on the appointment date.',
      src: [['Austin Resource Recovery: On-demand Bulk Collection', 'https://www.austintexas.gov/resource-recovery/programs/demand-bulk-brush-and-household-hazardous-waste-collection']],
    },
    exchange: stations('Austin', 'Austin Police Department', 'Austin Police Department', 'https://www.austintexas.gov/police'),
  },
  'charlotte-nc': {
    bulky: {
      text: ['Charlotte Solid Waste Services collects bulky items such as furniture, appliances, mattresses and lawn equipment only when scheduled. Book through 311 (704-336-7600), the CLT+ app or online; you must receive City of Charlotte garbage collection, and items put out without a request are not collected.',
        'Set items at the curb no earlier than the day before and by 6 a.m. on the scheduled day, with 3 feet between items.'],
      faq: 'Only by request. Schedule through 311 (704-336-7600), the CLT+ app or online, then set items out no earlier than the day before and by 6 a.m. on the scheduled day.',
      src: [['City of Charlotte: Collection Guidelines', 'https://www.charlottenc.gov/Services/Trash-and-Recycling/Collection-Guidelines']],
    },
    exchange: stations('Charlotte', 'Charlotte-Mecklenburg Police Department', 'CMPD: Patrol Area Divisions', 'https://www.charlottenc.gov/cmpd/ePolicing-Resources/Patrol-Area-Divisions'),
  },
  'columbus-oh': {
    bulky: {
      text: ['Columbus picks up furniture, mattresses, carpet and appliances without refrigerant for free, but only when scheduled through 311 online or at (614) 645-3111. On your scheduled day, place items at the curb, or at the alley line if your trash is collected in the alley. Refrigerated appliances, tires and building materials are not taken.',
        'You can also drop bulk items off free at the Alum Creek (2100 Alum Creek Dr.) or Georgesville (1550 Georgesville Rd.) Waste and Reuse Convenience Centers, Tuesday through Saturday, 9 a.m. to 5 p.m.'],
      faq: 'Only when scheduled. Book through 311 online or at (614) 645-3111; the pickup is free for furniture, mattresses, carpet and appliances without refrigerant.',
      src: [['City of Columbus: Bulk Collection', 'https://www.columbus.gov/Services/Trash-Recycling-Bulk-Collection/Bulk-Collection']],
    },
    exchange: {
      kind: 'program',
      text: 'The City of Columbus has five Internet Purchase Exchange Zones at Columbus Division of Police substations, recorded by city video cameras. Each is marked with a sign; stand near it for the best camera coverage.',
      spots: [['Station 1 (Far North)', '8118 Sancus Blvd., Westerville, OH 43081'], ['Station 3 (North)', '5400 Olentangy River Rd., Columbus, OH 43235'], ['Station 5 (Northeast)', '1371 Cleveland Ave., Columbus, OH 43211'], ['Station 10 (Far West)', '4215 Clime Rd., Columbus, OH 43228'], ['Station 20 (Far East)', '2500 Park Crescent Dr., Columbus, OH 43232']],
      src: [['City of Columbus: Safe Exchange Zones', 'https://www.columbus.gov/Services/Public-Safety/Police/Find-a-Police-Service/Internet-Purchase-Exchange-Zones']],
    },
  },
  'indianapolis-in': {
    bulky: {
      text: ['On your heavy trash day in Indianapolis, you can set up to two heavy or bulky items, such as furniture, a mattress or a stove, at the curb next to your trash cart, with a limit of two items per month. Look up your heavy trash day on indy.gov.',
        'Appliances with Freon need a pickup arranged through the Mayor’s Action Center, and TVs and other electronics are not accepted.'],
      faq: 'On your heavy trash day you can put up to two bulky items next to your trash cart, with a limit of two per month. Find your day on indy.gov.',
      src: [['indy.gov: Trash 101', 'https://www.indy.gov/activity/trash-101']],
    },
    exchange: stations('Indianapolis', 'Indianapolis Metropolitan Police Department', 'indy.gov: Contact IMPD (district offices)', 'https://www.indy.gov/activity/contact-impd'),
  },
  'san-francisco-ca': {
    bulky: {
      text: ['Recology, San Francisco’s collection company, offers free curbside pickup of large items such as furniture, mattresses, appliances and electronics for eligible residents. Schedule in advance by calling (415) 330-1300, and put items at the curb only on your pickup date. Extra pickups are available for a fee.'],
      faq: 'Recology offers free bulky-item pickup for eligible residents. Schedule in advance at (415) 330-1300 and set items out only on your pickup date.',
      src: [['SF Environment Department: Get rid of bulky items', 'https://www.sfenvironment.org/bulky-items']],
    },
    exchange: stations('San Francisco', 'San Francisco Police Department', 'SFPD: Station Finder', 'https://www.sanfranciscopolice.org/your-sfpd/sfpd-stations/station-finder'),
  },
  'seattle-wa': {
    bulky: {
      text: ['Seattle Public Utilities picks up large furniture, appliances and TVs bigger than 2 by 2 by 2 feet for $31 per item, or $39.25 for refrigerators and freezers made before 2005, billed to the utility account. The account holder schedules it by logging in to their SPU account or calling (206) 684-3000. Items cannot exceed 300 pounds, 8 feet in height or 4 feet in diameter.'],
      faq: 'Seattle Public Utilities charges $31 per large item ($39.25 for older refrigerators and freezers). The utility account holder books it online or at (206) 684-3000.',
      src: [['Seattle Public Utilities: Special Item Pickup', 'https://www.seattle.gov/utilities/your-services/collection-and-disposal/recycling/special-item-pickup']],
    },
    exchange: stations('Seattle', 'Seattle Police Department', 'Seattle Police: Police Locations', 'https://www.seattle.gov/police/about-us/police-locations'),
  },
  'denver-co': {
    bulky: {
      text: ['Denver Solid Waste Management runs Large Item Pickup every nine weeks, on your regular trash day. Each address can set out up to five large items, such as furniture, bagged and wrapped mattresses, rugs and exercise equipment, plus up to 10 bags, by 6 a.m. Find your date in the Denver Trash and Recycling app or the online lookup.',
        'Appliances and electronics are not taken, and setting large items out at any other time counts as illegal dumping.'],
      faq: 'Every nine weeks, on your regular trash day: up to five large items plus 10 bags, out by 6 a.m. Check the Denver Trash and Recycling app for your date.',
      src: [['City and County of Denver: Large Item Pickup', 'https://www.denvergov.org/My-Property/Recycle-Compost-Trash/Large-Item-Pickup']],
    },
    exchange: stations('Denver', 'Denver Police Department', 'Denver Police: District Stations', 'https://www.denvergov.org/Government/Agencies-Departments-Offices/Agencies-Departments-Offices-Directory/Police-Department/District-Stations'),
  },
  'oklahoma-city-ok': {
    bulky: {
      text: ['Oklahoma City collects bulky waste once a month for single-family homes as part of the regular trash fee. Find your date on the city’s MyTrashDay map, in your okcutilities.com account or on your water bill. Set items out by 6 a.m. on your assigned day but no more than three days early; crews collect within a three-day window.',
        'The first four cubic yards are included, and larger piles are billed. Call (405) 297-2833 to schedule refrigerators, freezers or AC units with Freon, with the doors removed.'],
      faq: 'Monthly, on a date shown on the MyTrashDay map. Set items out by 6 a.m. on that day but no more than three days early; the first four cubic yards are included.',
      src: [['City of OKC: Bulky Waste', 'https://www.okc.gov/Services/Water-Trash-Recycling/Bulky-Waste']],
    },
    exchange: stations('Oklahoma City', 'Oklahoma City Police Department', 'OKC Police: Patrol Divisions', 'https://www.okc.gov/Services/Public-Safety/Police/Patrol-Divisions'),
  },
  'nashville-tn': {
    bulky: {
      text: ['In Nashville, curbside pickup of bulky items is handled by the Davidson County Sheriff’s Office. When you request it, list the items and your address; have them at the front curb by 6:30 a.m. on the date you are given, and crews have up to seven business days to collect. Furniture, mattresses and many appliances are accepted; glass, tires and anything in bags are not.',
        'Metro Waste Services also accepts one bulk trash item free at its Convenience Centers.'],
      faq: 'Request a curbside pickup from the Davidson County Sheriff’s Office; items go to the front curb by 6:30 a.m. on your date, and crews have up to seven business days to collect.',
      src: [['Metro Nashville: Bulky Item Collection', 'https://www.nashville.gov/departments/waste-services/convenience-centers/bulky-item-collection'], ['Davidson County Sheriff’s Office: Bulk Item Removal', 'https://sheriff.nashville.gov/bulk-item-removal/']],
    },
    exchange: stations('Nashville', 'Metro Nashville Police Department', 'Metro Nashville Police: Precincts', 'https://www.nashville.gov/departments/police/community-services/precincts'),
  },
  'washington-dc': {
    bulky: {
      text: ['DC’s Department of Public Works picks up bulky items by appointment for single-family homes and buildings with three or fewer units; larger buildings need a private hauler. Book through 311 or 311.dc.gov before you put anything out. No more than seven items are collected per appointment.',
        'Set items out where your trash is collected between 6:30 p.m. the night before and 6 a.m. on the appointment day. Items in public space at any other time can bring a sanitation ticket.'],
      faq: 'By appointment through 311 or 311.dc.gov, up to seven items. Set them out between 6:30 p.m. the night before and 6 a.m. on the appointment day.',
      src: [['DC Department of Public Works: Bulk Trash Collection', 'https://dpw.dc.gov/service/bulk-trash-collection-0']],
    },
    exchange: {
      kind: 'program',
      text: 'DC’s Metropolitan Police Department has designated Safe Exchange Zones at every district station and at the Harbor Patrol, for completing online purchases from strangers:',
      spots: [['First District Station', '101 M Street SW'], ['Second District Station', '3320 Idaho Avenue NW'], ['Third District Station', '1620 V Street NW'], ['Fourth District Station', '6001 Georgia Avenue NW'], ['Fifth District Station', '1805 Bladensburg Road NE'], ['Sixth District Station', '5002 Hayes Street NE'], ['Seventh District Station', '2455 Alabama Avenue SE'], ['Harbor Patrol (Special Operations Division)', '550 Water Street SW']],
      src: [['Metropolitan Police Department: Safe Exchange Zones', 'https://mpdc.dc.gov/page/amazon-lockers-and-safe-exchange-zones']],
    },
  },
};
module.exports = { VERIFIED: V, CHECKED };
