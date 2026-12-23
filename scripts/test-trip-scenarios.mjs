import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findKnownAttractionClosureConflicts } from '../src/utils/attractionCalendar.ts';
import { classifyMealRole } from '../src/utils/mealClassification.ts';

process.env.NODE_ENV = 'test';
const [{ itineraryQualityTestHooks: quality }, { reconcileItineraryBudget }] = await Promise.all([
  import('../server.ts'),
  import('../src/utils/budgetCalculator.ts'),
]);

const destinations = [
  ['Goa, India', 'Mumbai, India', ['Calangute Beach', 'Fort Aguada', 'Mapusa Market']],
  ['Varanasi, India', 'Mumbai, India', ['Assi Ghat', 'Sarnath', 'Ramnagar Fort']],
  ['Mumbai, India', 'Delhi, India', ['Gateway of India', 'Marine Drive', 'Elephanta Caves']],
  ['Manali, India', 'Mumbai, India', ['Solang Valley', 'Old Manali', 'Hidimba Temple']],
  ['Paris, France', 'Mumbai, India', ['Eiffel Tower', 'Louvre Museum', 'Montmartre']],
  ['Baku, Azerbaijan', 'Mumbai, India', ['Icherisheher', 'Baku Boulevard', 'Gobustan']],
  ['Bali, Indonesia', 'Mumbai, India', ['Ubud Palace', 'Sanur Beach', 'Tanah Lot']],
  ['Dubai, United Arab Emirates', 'Mumbai, India', ['Burj Khalifa', 'Dubai Creek', 'Al Fahidi']],
  ['Nepal', 'Mumbai, India', ['Shivapuri Nagarjun National Park', 'Trisuli River Gorge', 'Boudhanath Stupa']],
];
const travelers = ['Couple', 'Family', 'Solo', 'Senior Citizens', 'Students', 'Group Trip'];
const styles = ['Beach Escape', 'Culture & History', 'Budget', 'Nature & Wildlife', 'Smart Luxury', 'Adventure'];
const money = value => Number(String(value ?? '').replace(/,/g, '').match(/[0-9]+(?:\.[0-9]+)?/)?.[0] || 0);
const minutes = value => { const m=String(value||'').toUpperCase().match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/); if(!m)return 0; let h=Number(m[1])%12;if(m[3]==='PM')h+=12;return h*60+Number(m[2]||0); };
const normalize = value => String(value||'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();

// Provider quota must never turn every unfamiliar destination into a 503. The
// production endpoint first uses current named map records and retains an honest,
// confirmation-based final fallback without charging the customer's allowance.
const serverSource=fs.readFileSync(new URL('../server.ts',import.meta.url),'utf8');
assert.match(serverSource,/DESTINATION_OPEN_DATA_SUCCESS/,'unfamiliar destinations need a provider-independent named-place recovery path');
assert.match(serverSource,/DESTINATION_SAFE_FALLBACK/,'valid destinations need an availability-guaranteeing final fallback');
assert.doesNotMatch(serverSource,/GLOBAL_FALLBACK_REJECTED|DESTINATION_CONTENT_UNAVAILABLE/,'an unfamiliar valid destination must not be rejected only because Gemini is unavailable');
assert.match(serverSource,/const fallbackConsumed = await consumeTripEntitlement\(authUser\.id, authUser\.email\)/,'degraded generation must consume the customer trip allowance');
assert.match(serverSource,/recoverDestinationSpecificDetails/,'failed full itineraries must attempt a compact destination-specific recovery before rejection');
assert.match(serverSource,/DESTINATION_RECOVERY_SUCCESS/,'validated destination recovery must be observable in production logs');
assert.match(serverSource,/generateItineraryWithModelFallback\(ai,\s*\{/,'the main itinerary request must use the bounded primary-and-fallback model strategy');
assert.match(serverSource,/GEMINI_ITINERARY_FALLBACK_MODEL/,'the itinerary fallback model must remain configurable');
assert.match(serverSource,/GEMINI_RECOVERY_MODEL\|\|'gemini-3\.5-flash-lite'/,'recovery must default to the independent lower-latency model');
assert.match(serverSource,/GEMINI_RECOVERY_FALLBACK_MODEL\|\|'gemini-3\.6-flash'/,'recovery must have a second supported model when its primary model is unavailable');
assert.match(serverSource,/for\(const model of models\)/,'destination recovery must attempt its bounded model chain globally');
assert.match(serverSource,/GEMINI_ITINERARY_MODEL[\s\S]{0,120}gemini-3\.6-flash/,'the main itinerary path must default to the currently supported model');
assert.doesNotMatch(serverSource,/GEMINI_(?:RECOVERY|ITINERARY)_MODEL[^\n]*gemini-2\.5-flash/,'customer itinerary paths must not default to the retired Gemini 2.5 Flash model');
assert.match(serverSource,/controller\.abort\(\)/,'timed-out Gemini requests must be aborted rather than left running beside recovery');
assert.match(serverSource,/dubai:\s*\{[\s\S]*Burj Khalifa and Downtown Dubai[\s\S]*Dubai Creek and Gold Souk/,'Dubai must have a provider-independent verified destination profile');
const curatedFallbackStart=serverSource.indexOf('const curatedFallbackDetails');
const curatedRomeStart=serverSource.indexOf('rome: {',curatedFallbackStart);
const curatedRomeEnd=serverSource.indexOf('dubai: {',curatedRomeStart);
const curatedRomeProfile=serverSource.slice(curatedRomeStart,curatedRomeEnd);
assert.ok(curatedFallbackStart>=0&&curatedRomeStart>curatedFallbackStart&&curatedRomeEnd>curatedRomeStart,'Rome must have a provider-independent fallback profile');
for(const landmark of ['Colosseum, Roman Forum and Palatine Hill','Vatican Museums and Sistine Chapel','Galleria Borghese','Castel Sant\'Angelo'])assert.match(curatedRomeProfile,new RegExp(landmark.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'Rome fallback must retain verified named landmarks');
for(const venue of ["Gregory's Jazz Club",'Alcazar Live','Freni e Frizioni','Drink Kong'])assert.match(curatedRomeProfile,new RegExp(venue.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'Rome Nightlife fallback must contain real named evening venues');
for(const meal of ['Spaghetti alla Carbonara','Tonnarelli Cacio e Pepe',"Bucatini all'Amatriciana",'Saltimbocca alla Romana','Coda alla Vaccinara','Abbacchio Scottadito','Trippa alla Romana','Pizza Romana with Savory Toppings'])assert.match(curatedRomeProfile,new RegExp(meal.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'Rome fallback must contain enough complete savory meals');
assert.match(serverSource,/const meal1 = mealAt\(dayIdx \* 2\)[\s\S]{0,100}const meal2 = mealAt\(dayIdx \* 2 \+ 1\)/,'multi-day fallback meals must not overlap adjacent days');
assert.match(serverSource,/completeMeals\.length<7/,'recovery profiles must contain enough complete meals for multi-day trips');
assert.doesNotMatch(serverSource,/DESTINATION_NIGHTLIFE_UNAVAILABLE/,'provider failure must not reject an unfamiliar Nightlife trip');

// A late-afternoon landmark must stay in its recommended window when the
// completeness pass adds a morning anchor to sparse days.
{
  const trip = {
    destination: "Bali, Indonesia",
    placesToVisit: [{ name: "Tanah Lot Temple", bestTimeToVisit: "Late afternoon / sunset", description: "Sea temple." }],
    localFood: [],
    days: [{
      dayNumber: 1,
      theme: "Tanah Lot Temple",
      activities: [
        { time: "09:30 AM", title: "Tanah Lot Temple", description: "Visit the sea temple.", location: "Tanah Lot Temple", visitDuration: "1h 30m" },
        { time: "12:30 PM", title: "Regional Lunch: Nasi Campur", description: "Lunch.", location: "Local warung", visitDuration: "1h 15m" },
        { time: "07:30 PM", title: "Regional Dinner: Sate Lilit", description: "Dinner.", location: "Local warung", visitDuration: "1h 15m" }
      ]
    }]
  };
  quality.repairResidualUserFacingQuality(trip);
  quality.repairFinalScheduleCompleteness(trip);
  const visit = trip.days[0].activities.find((activity) => /tanah lot temple/i.test(`${activity.title} ${activity.location}`));
  assert.ok(visit, "the named landmark must remain scheduled");
  assert.ok(minutes(visit.time) >= 14 * 60 && minutes(visit.time) <= 19 * 60, "late-afternoon recommendation must not be reset to a morning time");
}

// Current named map records must produce a complete profile without Gemini.
{
  const elements=[
    {tags:{name:'Central History Museum',tourism:'museum',wikidata:'Q1',fee:'yes'}},
    {tags:{name:'Riverside Heritage Fort',historic:'castle',wikidata:'Q2'}},
    {tags:{name:'City Art Gallery',tourism:'gallery'}},
    {tags:{name:'Sunset Public Garden',leisure:'garden',fee:'no'}},
    {tags:{name:'Old Market Square',place:'square'}},
    {tags:{name:'River Viewpoint',tourism:'viewpoint'}},
    ...Array.from({length:8},(_,index)=>({tags:{name:`Mapped Restaurant ${index+1}`,amenity:'restaurant'}})),
    {tags:{name:'Mapped Bakery',shop:'bakery'}},
    {tags:{name:'Blue Note Hall',amenity:'music_venue'}},
    {tags:{name:'City Arts Theatre',amenity:'theatre'}},
    {tags:{name:'Lantern Pub',amenity:'pub'}},
    {tags:{name:'Night Owl Club',amenity:'nightclub'}},
  ];
  const profile=quality.buildOpenDataDestinationDetails('Testopolis, Test State, Testland',elements,'Nightlife');
  assert.ok(profile,'mapped unfamiliar destination should produce a profile');
  assert.equal(profile.source,'openstreetmap');
  assert.equal(profile.places.length,6);
  assert.equal(profile.food.length,8);
  assert.equal(profile.nightlife.length,4);
  assert.match(profile.places[0].description,/mapped in or near Testopolis/i);
  assert.ok(profile.food.slice(0,7).every(item=>/complete savory regional main course/i.test(item.description)));
  assert.deepEqual(profile.nightlife.map(item=>item.name),['Blue Note Hall','City Arts Theatre','Lantern Pub','Night Owl Club']);

  const originalFetch=globalThis.fetch;
  let requestedEndpoint='';
  let requestedBody='';
  try{
    globalThis.fetch=async (url,options={})=>{
      requestedEndpoint=String(url);
      requestedBody=String(options.body||'');
      return new Response(JSON.stringify({elements}),{status:200,headers:{'content-type':'application/json'}});
    };
    const recovered=await quality.recoverDestinationDetailsFromOpenData('Network Testopolis, Testland',12.34,56.78,'Nightlife');
    assert.ok(recovered,'open-data network recovery should accept a valid provider response');
    assert.match(requestedEndpoint,/overpass-api\.de\/api\/interpreter/);
    assert.match(decodeURIComponent(requestedBody),/around:22000,12\.34000,56\.78000/);
  }finally{
    globalThis.fetch=originalFetch;
  }
}

// Even when both AI and map providers are unavailable, a valid location still
// receives an honest, visibly-confirmable non-billable plan profile.
{
  const profile=quality.buildResilientDestinationDetails('Smallville, Testland');
  assert.equal(profile.source,'safe-planning');
  assert.equal(profile.places.length,6);
  assert.equal(profile.food.length,8);
  assert.equal(profile.nightlife.length,4);
  assert.ok(profile.places.every(item=>/Smallville/i.test(item.name)));
  assert.ok(profile.tips.some(item=>/must be confirmed/i.test(item)));
}

// Regression for the Sep 9 Rome guide: paid PDFs must not retain generic
// orientation/nightlife placeholders, imply an unverified hotel restaurant,
// omit honeymoon personalization, or show N/A route distance beside transit.
{
  const rome={
    destination:'Rome, Lazio, Italy',travelStyle:'Nightlife',travelerType:'Honeymoon',travelers:2,budgetAmount:'USD 3900',budgetHotelName:"Giglio Dell'opera Hotel",
    placesToVisit:[
      {name:'Colosseum',description:'Ancient Roman amphitheatre.',entryFee:'Official ticket - verify current price'},
      {name:'Vatican Museums',description:'Major Vatican museum collections.',entryFee:'Official ticket - verify current price'}
    ],
    localFood:[
      {name:'Cacio e Pepe',description:'A complete Roman pasta dish.',mustTryAt:'Roscioli'},
      {name:'Saltimbocca alla Romana',description:'A complete Roman veal main course.',mustTryAt:'Armando al Pantheon'}
    ],
    days:[{dayNumber:1,theme:'Arrival & Nightlife',activities:[
      {time:'11:00 AM',title:'Arrival Transfer & Hotel Check-in',description:'Arrive and check in.',location:"Giglio Dell'opera Hotel",cost:'$12'},
      {time:'12:30 PM',title:'Lunch & Live Entertainment',description:'Choose an energetic venue.',location:'Rome established entertainment district',cost:'$79'},
      {time:'03:30 PM',title:'Nightlife Venue & Safe Return',description:'Use a reputable club, lounge or casino.',location:'Rome nightlife district',cost:'$5'},
      {time:'07:30 PM',title:'Regional Dinner: Cacio e Pepe',description:'A complete Roman pasta dish.',location:'Roscioli',cost:'$78'}
    ]}]
  };
  quality.finalizeCustomerSpecificity(rome);
  const copy=JSON.stringify(rome);
  assert.doesNotMatch(copy,/Morning Destination Orientation|Nightlife Venue|entertainment district|nightlife district|Lunch & Live Entertainment/i,'generic Rome placeholders must be removed');
  assert.doesNotMatch(copy,/Chef's Rome Seasonal Menu.*Giglio Dell'opera Hotel/i,'fallback dining must not invent a hotel restaurant');
  assert.doesNotMatch(copy,/"cost":"\$5"/i,'a converted paid attraction must not retain the generic nightlife placeholder price');
  assert.match(copy,/Romantic/i,'honeymoon itinerary needs a visible romantic experience');
  assert.match(copy,/Romantic [^\"]*Dinner/i,'romantic meal wording must retain an explicit dinner role');
  const routed=quality.applySmartRouteAndTransport(rome);
  assert.ok(routed.days[0].activities.slice(1).every(a=>Number(a.distanceFromPreviousKm)>0),'missing coordinates need labeled estimated route distances');
  assert.ok(routed.days[0].activities.some(a=>a.distanceFromPreviousEstimated===true),'derived route distances must be marked estimated');
}

{
  const temporal={destination:'Rome, Lazio, Italy',days:[{theme:'Romantic Evening & Sunset / Pre-evening Visit: Pantheon',activities:[
    {time:'09:30 AM',title:'Sunset / Pre-evening Visit: Vatican Museums',description:'Museum visit.',location:'Vatican Museums'},
    {time:'12:30 PM',title:'Romantic Evening: Pantheon',description:'Shared visit.',location:'Pantheon'}
  ]}]};
  quality.repairBlockingFinalQuality(temporal);
  const temporalCopy=JSON.stringify(temporal);
  assert.doesNotMatch(temporalCopy,/Sunset \/ Pre-evening Visit|Romantic Evening/i,'final titles and themes must agree with their clock time');
  assert.match(temporalCopy,/Morning Visit: Vatican Museums/i,'09:30 attraction must receive a morning label');
  assert.match(temporalCopy,/Romantic Experience: Pantheon/i,'daytime honeymoon activity must not be called an evening');
}

// Exact regression for the second Sep 9 Rome PDF: do not infer a hotel spa,
// count brunch as lunch, keep real late-night venues, feed a 4 PM departure day,
// and never assign a distance to an unresolved FCO/CIA choice.
{
  const rome={
    destination:'Rome, Lazio, Italy',origin:'Mumbai, Maharashtra, India',startDate:'2026-09-30',endDate:'2026-10-03',travelStyle:'Nightlife',travelerType:'Honeymoon',travelers:2,budgetAmount:'$4,100',budgetHotelName:'Domus Livia Luxury Suite',selectedHotelName:'Domus Livia Luxury Suite',
    hotelRecommendations:{budget:[],midRange:[{name:'Domus Livia Luxury Suite',description:'Central rooms with Wi-Fi.',source:'agoda',dailyRate:253,rateCurrency:'USD'}],luxury:[]},
    placesToVisit:[
      {name:'Colosseum, Roman Forum and Palatine Hill',description:'Ancient archaeological area.',bestTimeToVisit:'Reserved morning slot',entryFee:'€24 per adult planning estimate'},
      {name:'Galleria Borghese',description:'Reservation-only art museum.',bestTimeToVisit:'Reserved daytime slot',entryFee:'Paid timed ticket - verify current official price'},
      {name:'Vatican Museums and Sistine Chapel',description:'Major papal collections.',bestTimeToVisit:'Reserved morning slot',entryFee:'€25 per adult planning estimate'},
      {name:'Pantheon',description:'Ancient monument.',bestTimeToVisit:'Late afternoon',entryFee:'Paid entry - verify current official price'}
    ],
    localFood:[
      {name:'Tonnarelli Cacio e Pepe',description:'A complete Roman pasta dish.',type:'veg',mustTryAt:'An established Roman trattoria'},
      {name:"Bucatini all'Amatriciana",description:'A substantial Lazio pasta dish.',type:'non-veg',mustTryAt:'A traditional Roman trattoria'},
      {name:'Saltimbocca alla Romana',description:'A complete Roman veal main course.',type:'non-veg',mustTryAt:'An established Roman osteria'},
      {name:'Coda alla Vaccinara',description:'A complete Roman oxtail main course.',type:'non-veg',mustTryAt:'A Testaccio restaurant'},
      {name:'Abbacchio Scottadito',description:'A complete Roman lamb main course.',type:'non-veg',mustTryAt:'A Roman restaurant'},
      {name:'Pizza Romana',description:'A complete savory Roman pizza meal.',type:'both',mustTryAt:'An established Roman pizzeria'},
      {name:'Spaghetti alla Carbonara',description:'A complete Roman pasta dish.',type:'non-veg',mustTryAt:'A Roman trattoria'}
    ],
    nightlife:[
      {name:"Gregory's Jazz Club",description:'Established jazz club with scheduled live sets.',bestTimeToVisit:'Late evening',entryFee:'Ticket or minimum spend may apply'},
      {name:'Alcazar Live',description:'Trastevere performance venue with scheduled events.',bestTimeToVisit:'Late evening',entryFee:'Event-dependent ticket'},
      {name:'Freni e Frizioni',description:'Long-running Trastevere cocktail bar.',bestTimeToVisit:'Late evening',entryFee:'Drinks extra'},
      {name:'Drink Kong',description:'Established Monti cocktail bar.',bestTimeToVisit:'Late evening',entryFee:'Drinks extra'}
    ],
    days:[
      {dayNumber:1,theme:'Arrival',activities:[
        {time:'11:00 AM',title:'Arrival Transfer & Hotel Check-in',description:'Arrive and check in.',location:'Domus Livia Luxury Suite',visitDuration:'1h'},
        {time:'02:15 PM',title:'Afternoon Visit: Colosseum, Roman Forum and Palatine Hill',description:'Ancient archaeological area.',location:'Colosseum, Roman Forum and Palatine Hill',visitDuration:'1h 30m'},
        {time:'07:30 PM',title:'Romantic Evening: Spa & Wellness Session at Domus Livia Luxury Suite',description:'Reserve a hotel wellness treatment.',location:'Domus Livia Luxury Suite',visitDuration:'1h 30m'},
        {time:'10:30 PM',title:'Spa & Wellness Session at Domus Livia Luxury Suite',description:'Reserve a hotel wellness treatment.',location:'Domus Livia Luxury Suite',visitDuration:'1h'}
      ]},
      {dayNumber:2,theme:'Morning Destination Orientation - Day 2 & Late Brunch',activities:[
        {time:'09:30 AM',title:'Guided Visit: Galleria Borghese',description:'Reservation-only art museum.',location:'Galleria Borghese',visitDuration:'1h 30m'},
        {time:'11:45 AM',title:"Late Brunch: Bucatini all'Amatriciana",description:'A substantial Lazio pasta dish.',location:'A traditional Roman trattoria',visitDuration:'1h 15m'},
        {time:'02:15 PM',title:'Regional Lunch: Saltimbocca alla Romana',description:'A complete Roman veal main course.',location:'An established Roman osteria',visitDuration:'1h 15m'},
        {time:'04:00 PM',title:'Romantic Evening: Pantheon',description:'Ancient monument.',location:'Pantheon',visitDuration:'1h'},
        {time:'07:30 PM',title:'Regional Dinner: Coda alla Vaccinara',description:'A complete Roman oxtail main course.',location:'A Testaccio restaurant',visitDuration:'1h 15m'},
        {time:'10:30 PM',title:'Romantic Evening: Evening at Alcazar Live',description:'Trastevere performance venue.',location:'Alcazar Live',visitDuration:'1h 30m'}
      ]},
      {dayNumber:3,theme:'An excessively long theme that previously crossed the right page edge',activities:[
        {time:'09:30 AM',title:'Morning Visit: Vatican Museums and Sistine Chapel',description:'Major papal collections.',location:'Vatican Museums and Sistine Chapel',visitDuration:'1h 30m'},
        {time:'11:45 AM',title:'Late Brunch: Abbacchio Scottadito',description:'A complete Roman lamb main course.',location:'A Roman restaurant',visitDuration:'1h 15m'},
        {time:'02:15 PM',title:'Regional Lunch: Pizza Romana',description:'A complete savory Roman pizza meal.',location:'An established Roman pizzeria',visitDuration:'1h 15m'},
        {time:'04:45 PM',title:'Romantic Evening: Evening at Freni e Frizioni',description:'Long-running Trastevere cocktail bar.',location:'Freni e Frizioni',visitDuration:'1h'},
        {time:'07:30 PM',title:'Regional Dinner: Tonnarelli Cacio e Pepe',description:'A complete Roman pasta dish.',location:'An established Roman trattoria',visitDuration:'1h 15m'}
      ]},
      {dayNumber:4,theme:'Departure',activities:[
        {time:'11:30 AM',title:'Spa & Wellness Session at Domus Livia Luxury Suite',description:'Reserve a hotel wellness treatment.',location:'Domus Livia Luxury Suite',visitDuration:'1h 30m'},
        {time:'01:30 PM',title:'Spa & Wellness Session at Domus Livia Luxury Suite',description:'Reserve a hotel wellness treatment.',location:'Domus Livia Luxury Suite',visitDuration:'1h 15m'},
        {time:'04:00 PM',title:'Departure Transfer to Airport / Station',description:'Leave for the booked airport.',location:'Confirm Fiumicino (FCO) or Ciampino (CIA) from your booking',latitude:41.9,longitude:12.5,visitDuration:'45m'}
      ]}
    ]
  };
  quality.finalizeCustomerSpecificity(rome);
  quality.repairFinalScheduleCompleteness(rome);
  quality.finalizeCustomerSpecificity(rome);
  quality.repairFinalItineraryDiversity(rome);
  Object.assign(rome,quality.enforceFinalMealDensityAndVariety(rome));
  quality.repairFinalStyleIntegrity(rome);
  quality.repairBlockingFinalQuality(rome);
  quality.repairFinalStyleIntegrity(rome);
  const routed=quality.applySmartRouteAndTransport(rome);
  Object.assign(rome,routed);
  reconcileItineraryBudget(rome);

  const all=rome.days.flatMap(day=>day.activities);
  assert.ok(!all.some(a=>/spa|wellness treatment/i.test(`${a.title} ${a.description}`)&&/Domus Livia Luxury Suite/i.test(`${a.title} ${a.location}`)),'a hotel spa must not be inferred from an Agoda property name');
  for(const index of [1,2])assert.equal(rome.days[index].activities.filter(a=>/\bbrunch\b|\blunch\b/i.test(a.title)).length,1,`Nightlife day ${index+1} must not contain both brunch and lunch`);
  assert.ok(rome.days[0].activities.some(a=>/\bdinner\b/i.test(a.title)),'arrival day before 5 PM needs dinner');
  assert.ok(rome.days[3].activities.some(a=>/\bbrunch\b|\blunch\b/i.test(a.title)),'4 PM departure day needs lunch');
  for(const index of [1,2])assert.ok(rome.days[index].activities.some(a=>minutes(a.time)>=20*60&&/Alcazar Live|Freni e Frizioni/i.test(`${a.title} ${a.location}`)),`full Nightlife day ${index+1} needs a named late-evening venue`);
  assert.doesNotMatch(rome.days[1].theme,/Morning Destination Orientation/i,'generic orientation must not survive in the final day theme');
  assert.ok(!all.some(a=>minutes(a.time)<18*60&&/Romantic Evening|Romantic Night Out/i.test(a.title)),'daytime activities must not be called Romantic Evening');
  const departure=rome.days[3].activities.find(a=>/departure/i.test(a.title));
  assert.equal(departure?.distanceFromPreviousKm,undefined,'an unresolved FCO/CIA choice must not receive a numeric route distance');
  assert.equal(departure?.routeStatus,'Confirm booked airport','unresolved airport routes need an explicit confirmation status');
  assert.deepEqual(quality.blockingFinalQualityErrors(quality.validateFinalUserFacingItinerary(rome)),[],'Rome Nightlife regression must pass the final quality gate');
assert.deepEqual(quality.blockingFinalQualityErrors(['day 2 schedules Tanah Lot Temple outside its recommended late-afternoon window']),[],'recommended visit-time preferences are advisory and must not reject an otherwise usable itinerary');
assert.deepEqual(quality.blockingFinalQualityErrors(['day 2 schedules a venue outside the stated visit window']),['day 2 schedules a venue outside the stated visit window'],'an explicit stated visit window remains a blocking constraint');

  const colosseum=rome.placesToVisit.find(p=>/Colosseum/i.test(p.name));
  const colosseumActivity=all.find(a=>/Colosseum/i.test(`${a.title} ${a.location}`));
  const galleria=rome.placesToVisit.find(p=>/Galleria Borghese/i.test(p.name));
  const galleriaActivity=all.find(a=>/Galleria Borghese/i.test(`${a.title} ${a.location}`));
  if(colosseumActivity)assert.equal(colosseumActivity.cost,colosseum.entryFee.replace(' group estimate',' group planning estimate; verify official ticket'),'a named attraction day card must use the same source-based estimate as its attraction card');
  assert.match(galleria.entryFee,/Price to confirm/i,'unknown official admission must not receive a fabricated equal-share amount');
  assert.match(String(galleriaActivity?.cost),/Price to confirm/i,'unknown admission must remain consistent in the day card');
}

{
  const rome={destination:'Rome, Lazio, Italy',travelStyle:'Budget',budgetHotelName:'Ibis Roma Fiera',localFood:[
    {name:'Suppli',description:'Fried rice balls with mozzarella.',type:'street food',mustTryAt:'Suppli shop'},
    {name:'Cacio e Pepe',description:'A complete savory Roman pasta.',type:'pasta dish',mustTryAt:'Roman trattoria'}
  ],days:[{theme:'Arrival',activities:[
    {time:'11:00 AM',title:'Arrival Transfer & Hotel Check-in',description:'Arrive and check in.',location:'Ibis Roma Fiera',cost:'$12'},
    {time:'12:30 PM',title:'Spa & Wellness Session at Ibis Roma Fiera',description:'Reserve a wellness treatment.',location:'Ibis Roma Fiera',cost:'Food allocation'},
    {time:'02:30 PM',title:'Spa & Wellness Session at Ibis Roma Fiera',description:'Reserve a wellness treatment.',location:'Ibis Roma Fiera',cost:'$45'},
    {time:'09:00 PM',title:'Regional Dinner: Suppli',description:'Fried rice balls with mozzarella.',location:'Suppli shop',cost:'$20'}
  ]}]};
  quality.repairFinalItineraryDiversity(rome);
  quality.repairBlockingFinalQuality(rome);
  assert.equal(rome.days[0].activities.filter(a=>/spa & wellness session/i.test(a.title)).length,1,'late customer copy must not leave duplicate spa services');
  assert.ok(rome.days[0].activities.some(a=>/\blunch\b/i.test(a.title)),'arrival day must restore a missing lunch after late activity transformation');
  assert.ok(!rome.days[0].activities.some(a=>!/\blunch\b|\bdinner\b/i.test(a.title)&&/food allocation/i.test(String(a.cost))),'non-meal activities must not retain a food allocation label');
  assert.ok(!rome.days[0].activities.some(a=>/\bdinner\b/i.test(a.title)&&/suppl[iì]|rice ball/i.test(`${a.title} ${a.description}`)),'snacks such as suppli must not survive as dinner');
}

{
  const rome={destination:'Rome, Lazio, Italy',localFood:[
    {name:'Carciofi alla Giudia',description:'Deep-fried artichoke appetizer.',type:'appetizer',mustTryAt:'Jewish Ghetto restaurant'},
    {name:'Saltimbocca alla Romana',description:'A complete Roman veal main course.',type:'main course',mustTryAt:'Roman trattoria'}
  ],days:[{theme:'Rome dining',activities:[{time:'07:30 PM',title:'Regional Dinner: Carciofi alla Giudia',description:'Deep-fried artichoke appetizer.',location:'Jewish Ghetto restaurant',cost:'$20'}]}]};
  quality.repairFinalItineraryDiversity(rome);
  assert.ok(!rome.days[0].activities.some(a=>/\bdinner\b/i.test(a.title)&&/carciofi|artichoke/i.test(`${a.title} ${a.description}`)),'an appetizer such as Carciofi alla Giudia must not be the complete dinner');
}

{
  const museum={name:'Museum of the Future',description:'A real museum.',bestTimeToVisit:'Daytime',entryFee:'Paid'};
  const duplicateMuseumTrip={destination:'Dubai, UAE',placesToVisit:[museum],days:[
    {theme:'Museum day',activities:[{time:'10:00 AM',title:'Museum of the Future',description:'Visit the museum.',location:'Museum of the Future'}]},
    {theme:'Second museum day',activities:[{time:'04:00 PM',title:'Guided Visit: Museum of the Future',description:'Visit it again.',location:'Museum of the Future'}]}
  ]};
  quality.repairResidualUserFacingQuality(duplicateMuseumTrip);
  const museumVisits=duplicateMuseumTrip.days.flatMap(day=>day.activities).filter(a=>/museum of the future/i.test(`${a.title} ${a.location}`));
  assert.equal(museumVisits.length,1,'museums and other named attractions must not be exempt from the global no-repeat rule');
}

function fixture(destination, origin, placeNames, dayCount, source, budgetMode, scenarioIndex) {
  const places=placeNames.map((name,index)=>({name,description:`Verified visitor context for ${name}.`,bestTimeToVisit:index===0?'Morning':'Daytime',entryFee:index===1?'$12':'Free'}));
  const foods=Array.from({length:8},(_,index)=>({name:`${destination.split(',')[0]} Savory Dish ${index+1}`,description:'A complete savory regional meal with local accompaniments.',type:'veg',mustTryAt:`${destination.split(',')[0]} established restaurant ${index+1}`}));
  const days=Array.from({length:dayCount},(_,index)=>{
    const primary=places[index%places.length];
    const activities=[];
    if(index===0)activities.push({time:'11:00 AM',title:'Arrival Transfer & Hotel Check-in',description:'Arrive and check in.',location:'Old Placeholder Hotel',cost:'Included',visitDuration:'1h'});
    activities.push({time:index===1?'06:15 PM':'09:30 AM',title:index===1?`Unhurried Beach Morning at ${primary.name}`:primary.name,description:primary.description,location:primary.name,cost:primary.entryFee,visitDuration:'1h 30m'});
    if(index===dayCount-1)activities.push({time:'01:15 PM',title:`Guided Visit: ${primary.name}`,description:primary.description,location:primary.name,cost:'Free',visitDuration:'1h'});
    if(index===1)activities.push({time:'04:00 PM',title:`Regional Dinner: ${foods[index].name}`,description:foods[index].description,location:foods[index].mustTryAt,cost:'Free',visitDuration:'1h 15m'});
    if(index===dayCount-1)activities.push({time:'04:00 PM',title:'Departure Transfer to Airport / Station',description:'Leave for the airport.',location:destination,cost:'Included',visitDuration:'45m'});
    return {dayNumber:index+1,theme:`${primary.name} & ${primary.name}`,activities};
  });
  return {destination,origin,travelers:scenarioIndex%4+1,travelerType:travelers[scenarioIndex%travelers.length],travelStyle:styles[scenarioIndex%styles.length],startDate:'2026-10-01',endDate:`2026-10-${String(dayCount).padStart(2,'0')}`,budgetAmount:budgetMode==='recommended'?'USD AI Recommended':'USD 2500',isAiBudgetPlanner:budgetMode==='recommended',generationSource:source,budgetHotelName:`Verified ${destination.split(',')[0]} Hotel`,placesToVisit:places,localFood:foods,days};
}

let scenarios=0;
for(const [destination,origin,placeNames] of destinations){
  for(const dayCount of [3,7])for(const source of ['gemini','curated-fallback'])for(const budgetMode of ['fixed','recommended']){
    const trip=fixture(destination,origin,placeNames,dayCount,source,budgetMode,scenarios);
    const selectedHotel=trip.budgetHotelName;
    quality.alignLodgingLogisticsToBudgetHotel(trip);
    assert.equal(trip.days[0].activities.find(a=>/arrival/i.test(a.title))?.location,selectedHotel,`${destination}: arrival hotel mismatch`);
    quality.repairFinalScheduleCompleteness(trip);
    quality.repairFinalItineraryDiversity(trip);
    quality.finalizeCustomerSpecificity(trip);
    quality.repairBlockingFinalQuality(trip);
    reconcileItineraryBudget(trip);

    assert.equal(trip.days.length,dayCount,`${destination}: duration changed`);
    trip.days.forEach((day,index)=>{
      const departure=day.activities.find(a=>/departure/i.test(a.title));
      const arrival=day.activities.find(a=>/arrival/i.test(a.title));
      const lunch=day.activities.some(a=>/\blunch\b/i.test(a.title));
      const dinner=day.activities.some(a=>/\bdinner\b/i.test(a.title));
      if(!arrival||minutes(arrival.time)<=13*60)assert.ok(lunch,`${destination} day ${index+1}: lunch missing`);
      if((!departure||minutes(departure.time)>=20*60)&&(!arrival||minutes(arrival.time)<=17*60))assert.ok(dinner,`${destination} day ${index+1}: dinner missing`);
      assert.ok(!day.activities.some(a=>/\bmorning\b/i.test(a.title)&&minutes(a.time)>=12*60),`${destination} day ${index+1}: time-of-day label mismatch`);
      const matched=day.activities.map(a=>placeNames.find(name=>normalize(`${a.title} ${a.location}`).includes(normalize(name)))).filter(Boolean);
      assert.equal(new Set(matched).size,matched.length,`${destination} day ${index+1}: duplicate landmark`);
      for(const meal of day.activities.filter(a=>/\blunch\b|\bdinner\b/i.test(a.title)))assert.ok(money(meal.cost)>0,`${destination} day ${index+1}: paid meal shown as free`);
      for(const paid of day.activities.filter(a=>/rafting|kayak|diving|climbing|bike|rental|scenic flight|helicopter|safari|guided tour/i.test(`${a.title} ${a.description}`)))assert.ok(money(paid.cost)>0,`${destination} day ${index+1}: paid experience shown as free`);
      const breakdown=day.dailyCostBreakdown;
      const parts=['accommodation','food','localTransport','activities','miscellaneous'].reduce((sum,key)=>sum+money(breakdown[key]),0);
      assert.equal(parts,money(day.dailyBudget),`${destination} day ${index+1}: daily cost does not reconcile`);
      const pricedActivitySpend=day.activities.filter(activity=>{
        const label=`${activity.title||''} ${activity.description||''}`;
        return !/breakfast|brunch|lunch|dinner|dining|regional meal|restaurant|cafe tasting|transfer|chauffeur|drive|travel to|pickup|drop[- ]?off/i.test(label);
      }).reduce((sum,activity)=>sum+money(activity.cost),0);
      assert.ok(pricedActivitySpend<=money(breakdown.activities),`${destination} day ${index+1}: visible paid activity prices must not exceed the Activities category`);
    });
    const destinationSpend=trip.days.reduce((sum,day)=>sum+money(day.dailyBudget),0);
    const expectedDestination=money(trip.realisticEstimatedCost)-money(trip.estimatedBudgetBreakdown.originToDestinationTravel)-money(trip.estimatedBudgetBreakdown.visaAndInsurance);
    assert.equal(destinationSpend,expectedDestination,`${destination}: daily totals do not equal destination spend`);
    const blocking=quality.blockingFinalQualityErrors(quality.validateFinalUserFacingItinerary(trip));
    assert.deepEqual(blocking,[],`${destination}: blocking final-quality error remains`);
    scenarios++;
  }
}

{
  const trip=fixture('Nepal','Mumbai, India',['Shivapuri Nagarjun National Park','Trisuli River Gorge','Boudhanath Stupa'],4,'gemini','recommended',0);
  trip.days[0].activities[0].description='Land at Tribhuvan International Airport (KTM), then transfer to the selected hotel.';
  quality.alignLodgingLogisticsToBudgetHotel(trip);
  assert.equal(trip.days.at(-1).activities.find(a=>/departure/i.test(a.title))?.location,'Tribhuvan International Airport (KTM)','country-level departure must use the verified arrival gateway');
}

const pdf=fs.readFileSync(new URL('../src/utils/pdfGenerator.ts',import.meta.url),'utf8');
assert.match(pdf,/weatherWithinLiveHorizon/,'PDF must distinguish live-range weather from long-range guidance');
assert.match(pdf,/italy\|rome\|milan\|venice/,'PDF must include verified Italy emergency-number mapping');
assert.match(pdf,/allHotelTiers[\s\S]{0,500}\.filter\(\(tier\)/,'empty accommodation tiers must not be advertised');

for(const destination of ['Reykjavik, Iceland','Cusco, Peru','Madagascar']){
  const details=quality.buildResilientDestinationDetails(destination);
  assert.equal(details.places.length,6,`${destination}: global fallback needs six planning anchors`);
  assert.equal(details.food.length,8,`${destination}: global fallback needs enough meal variety`);
  assert.equal(details.nightlife.length,4,`${destination}: global fallback needs safe evening alternatives`);
  assert.equal(new Set(details.food.map(item=>normalize(item.name))).size,details.food.length,`${destination}: global fallback foods must be distinct`);
  assert.ok(details.places.every(place=>place.name.startsWith(destination)),`${destination}: fallback anchors must preserve the selected destination`);
  assert.ok(details.places.every(place=>/confirm|choose|select|current|mapped/i.test(place.description)),`${destination}: fallback must label confirmation instead of fabricating facts`);
}

// Regression for the Bali/Nepal PDFs: boundary anchors must survive, arrival-day
// lunch must stay in a lunch window, sparse full days must be filled honestly,
// meal roles must not duplicate, and active paid services must not display Free.
{
  const trip=fixture('Bali, Indonesia','Mumbai, India',['Tanah Lot Temple','Uluwatu Temple','Tegallalang Rice Terraces'],6,'gemini','recommended',0);
  const arrival=trip.days[0].activities.find(a=>/arrival/i.test(a.title));
  arrival.time='11:00 AM';
  trip.days[0].activities.push({time:'12:15 PM',title:'Early Nature / Wildlife Excursion',description:'Guided rafting and bicycle rental experience.',location:trip.budgetHotelName,cost:'Free / verify',visitDuration:'2–4 hours'});
  trip.days[0].activities.push({time:'04:45 PM',title:'Local Lunch: Bali Savory Dish 1',description:'A complete savory regional meal.',location:'Local restaurant',cost:'$10',visitDuration:'1h 15m'});
  trip.days[3].activities=[];
  trip.days[4].activities=[];
  trip.days.at(-1).theme='Arrival & Settling In';
  quality.repairFinalScheduleCompleteness(trip);
  quality.finalizeCustomerSpecificity(trip);
  quality.repairFinalItineraryDiversity(trip);
  quality.repairBlockingFinalQuality(trip);
  reconcileItineraryBudget(trip);
  assert.ok(trip.days[0].activities.some(a=>/arrival/i.test(a.title)),'arrival anchor must survive final transfer de-duplication');
  assert.ok(minutes(trip.days[0].activities.find(a=>/\blunch\b/i.test(a.title))?.time)<=15*60,'arrival-day lunch must remain in a realistic lunch window');
  const retainedRafting=trip.days[0].activities.find(a=>/rafting/i.test(`${a.title} ${a.description}`));
  if(retainedRafting)assert.ok(money(retainedRafting.cost)>0,'a retained paid active service must not remain Free');
  for(const index of [3,4]){
    const day=trip.days[index];
    const meaningful=day.activities.filter(a=>!/lunch|dinner/i.test(a.title));
    assert.ok(meaningful.every(a=>! /Central Neighborhood Discovery|Public Market, Park or Cultural District|Mapped Nature Area Walk|Scenic Landscape & Wildlife Observation/.test(a.title)),'sparse-day repair must not insert generic destination placeholders');
    if(meaningful.length<2)assert.ok((trip.qualityWarnings||[]).some(w=>w.includes(`Day ${index+1} needs a named, verified attraction`)),'a sparse day without unused verified attractions must be flagged rather than fabricated');
  }
  for(const day of trip.days){
    assert.ok(day.activities.filter(a=>/\blunch\b/i.test(a.title)).length<=1,'day must not contain two lunches');
    assert.ok(day.activities.filter(a=>/\bdinner\b/i.test(a.title)).length<=1,'day must not contain two dinners');
  }
  assert.equal(trip.days.at(-1).theme,'Departure Day','final-day theme must match its departure anchor');
  const breakfastAsLunch={name:'Regional Breakfast Selection',description:'Choose a savory breakfast.',type:'both',mustTryAt:'Breakfast venue'};
  trip.localFood.unshift(breakfastAsLunch);
  trip.days[1].activities[0]={time:'12:30 PM',title:'Regional Lunch: Regional Breakfast Selection',description:breakfastAsLunch.description,location:breakfastAsLunch.mustTryAt,cost:'$10'};
  quality.repairFinalItineraryDiversity(trip);
  assert.ok(!/breakfast/i.test(`${trip.days[1].activities[0].title} ${trip.days[1].activities[0].description}`),'breakfast-labelled food must not survive in a lunch slot');

  const crossedMeals={
    destination:'Dubai Emirate, United Arab Emirates',
    localFood:[
      {name:'Regional Lunch Selection',description:'A complete regional lunch.',mustTryAt:'Lunch venue'},
      {name:'Seasonal Local Lunch Menu',description:'A different complete seasonal lunch.',mustTryAt:'Lunch venue two'},
      {name:'Regional Dinner Selection',description:'A complete regional dinner.',mustTryAt:'Dinner venue'},
      {name:'Seasonal Local Dinner Menu',description:'A distinct evening dinner.',mustTryAt:'Dinner venue two'}
    ],
    placesToVisit:[],
    days:[{activities:[
      {time:'12:30 PM',title:'Lunch: Regional Lunch Selection',description:'A complete regional lunch.',location:'Lunch venue'},
      {time:'07:30 PM',title:'Regional Dinner: Seasonal Local Lunch Menu',description:'A different complete seasonal lunch.',location:'Lunch venue two'}
    ]},{activities:[
      {time:'12:30 PM',title:'Upscale Regional Lunch: Regional Dinner Selection',description:'A complete regional dinner.',location:'Dinner venue'},
      {time:'07:30 PM',title:'Regional Dinner: Seasonal Local Dinner Menu',description:'A distinct evening dinner.',location:'Dinner venue two'}
    ]}]
  };
  quality.repairFinalItineraryDiversity(crossedMeals);
  for(const day of crossedMeals.days){
    const lunch=day.activities.find(a=>/\blunch\b/i.test(a.title));
    const dinner=day.activities.find(a=>/\bdinner\b/i.test(a.title));
    assert.doesNotMatch(`${lunch.title} ${lunch.description}`,/\bdinner\b/i,'a lunch replacement must never reuse dinner-labelled food');
    assert.doesNotMatch(`${dinner.title} ${dinner.description}`,/\blunch\b/i,'a dinner replacement must never reuse lunch-labelled food');
  }

  crossedMeals.travelStyle='Shopping';
  crossedMeals.days[0].activities.unshift({time:'11:00 AM',title:'Arrival Transfer & Hotel Check-in',description:'Arrive and check in.',location:'Hotel'});
  crossedMeals.days[0].activities.splice(3,0,
    {time:'04:45 PM',title:'Local Market / Artisan District',description:'Browse local products.',location:'Market'},
    {time:'07:00 PM',title:'Public Scenic Viewpoint',description:'Visit a public viewpoint.',location:'Viewpoint'}
  );
  quality.repairBlockingFinalQuality(crossedMeals);
  assert.ok(crossedMeals.days[0].activities.length<=4,'a post-10 AM arrival day must fit arrival, lunch, one experience and dinner');
  assert.ok(crossedMeals.days[0].activities.some(a=>/market|shopping|artisan/i.test(`${a.title} ${a.description}`)),'Shopping arrival day should retain the most style-relevant experience');
}

{
  const trip=fixture('Dubai Emirate, United Arab Emirates','Mumbai, India',['Central Orientation District','Heritage or Museum Visit','Established Public Market'],4,'curated-fallback','recommended',0);
  trip.localFood=[
    {name:'Regional Lunch Selection',description:'Complete regional lunch.',type:'both',mustTryAt:'Local restaurant'},
    {name:'Regional Dinner Selection',description:'Complete regional dinner.',type:'both',mustTryAt:'Dinner venue'},
    {name:'Seasonal Local Dinner Menu',description:'Savory evening meal.',type:'both',mustTryAt:'Central restaurant'}
  ];
  trip.days[1].activities=[{time:'12:30 PM',title:'Regional Lunch: Regional Dinner Selection',description:'Complete regional dinner.',location:'Dinner venue',cost:'$10'}];
  trip.days[2].activities=[{time:'04:30 PM',title:'Guided Visit: Heritage or Museum Visit',description:'Confirm official access.',location:'Heritage or Museum Visit',cost:'$10'}];
  quality.repairFinalItineraryDiversity(trip);
  quality.repairFinalScheduleCompleteness(trip);
  quality.alignLodgingLogisticsToBudgetHotel(trip);
  const lunch=trip.days[1].activities.find(a=>/\blunch\b/i.test(a.title));
  assert.ok(!/dinner/i.test(`${lunch?.title} ${lunch?.description}`),'dinner-labelled food must not survive in a lunch slot');
  assert.ok(trip.days[1].activities.some(a=>/^.*\bdinner\b/i.test(a.title)&&!/\blunch\b/i.test(a.title)),'embedded dinner word in lunch must not suppress the real dinner slot');
  assert.ok(trip.days[2].activities.some(a=>minutes(a.time)<=11*60),'full non-boundary day must begin with a morning activity');
  assert.match(trip.days.at(-1).activities.find(a=>/departure/i.test(a.title))?.location||'',/confirmed departure airport \/ station/i,'unnamed departure gateway must not point back to the hotel');
}

assert.doesNotMatch(pdf,/const simulatedRating\s*=/,'PDF must not fabricate food ratings');
assert.doesNotMatch(pdf,/const rating\s*=\s*4\.5/,'PDF must not fabricate attraction ratings');
assert.match(pdf,/finalBlockReserve/,'PDF must keep the last activity with its route/summary panels');
assert.ok(pdf.includes("const overviewStops=")&&pdf.includes("daysData.forEach((day, idx) =>"),"master schedule must include activity previews for every itinerary day");
assert.ok(!pdf.includes("daysData.slice(0, 5)"),"master schedule must not silently omit trips longer than five days");
assert.match(pdf,/dailyCostBreakdown/,'PDF must render reconciled daily cost components');
assert.match(pdf,/fitSingleLineText/,'PDF must hard-limit single-line headings and badges to their cards');
assert.match(pdf,/checkPageEnd\(138\)/,'PDF must reserve the complete seven-card financial dashboard');
assert.match(pdf,/Confirm airport/,'PDF must label unresolved airport routes instead of printing a fake distance');
assert.match(pdf,/Est\. entry:/,'PDF must label attraction amounts as estimates');
assert.doesNotMatch(pdf,/Five-star premium|Ultra Luxury/,'PDF must not claim an unverified hotel star class');
assert.ok(pdf.indexOf("GUEST SCORE")>=0&&pdf.indexOf("PROPERTY CLASS")>pdf.indexOf("GUEST SCORE")&&pdf.indexOf("RATING: CHECK LIVE")>pdf.indexOf("PROPERTY CLASS"),"PDF must distinguish live guest scores, property class and unverified ratings");
assert.ok(pdf.includes("companionUrl"),"PDF export must accept the active trip companion URL");
assert.ok(pdf.includes("QRCode.toDataURL(safeCompanionUrl"),"companion QR must be generated locally and independently from daily routes");
assert.ok(!pdf.includes("qrCodes[1]"),"companion QR must never reuse Day 1 navigation");
assert.ok(!pdf.includes("drawFallbackQRCode(doc"),"PDF must never render a decorative QR substitute");
assert.ok(pdf.includes("doc.link(qrx, qry, qrSize, qrSize"),"companion QR must have a clickable URL");
const itineraryView=fs.readFileSync(new URL("../src/components/ItineraryView.tsx",import.meta.url),"utf8");
assert.ok(itineraryView.includes("getShareLink()"),"PDF export must pass the active itinerary URL");
assert.ok(pdf.includes("SHARED ITINERARY & NAVIGATION")&&pdf.includes("AVAILABLE IN SHARED VIEW"),"PDF companion page must describe the actual shared-view experience");
assert.doesNotMatch(pdf,/OFFLINE ACCESS|SPLIT EXPENSES|WEATHER FORECAST/,"read-only companion page must not promise unsupported live features");
assert.ok(itineraryView.includes("read-only shared itinerary"),"in-app QR copy must accurately describe read-only shared access");
assert.ok(itineraryView.includes("createOrGetPublicShareLink"),"saved trips must request server-issued public share tokens");
assert.ok(itineraryView.includes("?share=${encodeURIComponent(result.token)}"),"public share URLs must contain only the server-issued token");
assert.doesNotMatch(itineraryView,/shareData=|btoa\(unescape/,"public share URLs must never embed itinerary JSON");
assert.ok(pdf.includes("Save trip and create a secure share link"),"PDF companion QR must not expose an unsaved itinerary payload");


 // Rome New Year closure repair moves Vatican/Pantheon visits to the nearest
 // available day and leaves no known closure conflict in the final schedule.
 {
   const romeClosureTrip = {
     destination: 'Rome, Lazio, Italy', startDate: '2027-01-01',
     days: [
       { dayNumber: 1, activities: [
         { time: '10:00 AM', title: 'Vatican Museums and Sistine Chapel', description: 'Museum visit.' },
         { time: '02:00 PM', title: 'Pantheon', description: 'Historic monument visit.' }
       ] },
       { dayNumber: 2, activities: [{ time: '10:00 AM', title: 'Colosseum', description: 'Archaeological visit.' }] },
       { dayNumber: 3, activities: [{ time: '10:00 AM', title: 'Trastevere', description: 'Neighborhood walk.' }] }
     ]
   };
   quality.repairKnownAttractionClosureConflicts(romeClosureTrip);
   const moved = romeClosureTrip.days.flatMap(day => day.activities);
   assert.ok(moved.some(activity => /Vatican Museums/i.test(activity.title) && /Rescheduled from 2027-01-01/.test(activity.description)), 'Vatican visit should move off New Year’s Day');
   assert.ok(moved.some(activity => /Pantheon/i.test(activity.title) && /Rescheduled from 2027-01-01/.test(activity.description)), 'Pantheon visit should move off New Year’s Day');
   assert.equal(findKnownAttractionClosureConflicts(romeClosureTrip).length, 0, 'repaired Rome itinerary must have no known closure conflicts');
 }
 // A substantial main course counts as dinner even when its title does not say
 // dinner, preventing the 6 PM Abbacchio + 7:45 PM Trippa collision.
 {
   const romeMeals = {
     destination: 'Rome, Lazio, Italy', travelStyle: 'Luxury', localFood: [], placesToVisit: [],
     days: [{ theme: 'Roman Dining', activities: [
       { time: '06:00 PM', title: 'Signature Culinary Experience: Abbacchio Scottadito', description: 'A complete Roman lamb main course.', location: 'Roman restaurant', visitDuration: '1h 15m' },
       { time: '07:45 PM', title: 'Regional Dinner: Trippa alla Romana', description: 'A complete Roman tripe main course.', location: 'Traditional Roman trattoria', visitDuration: '1h 15m' }
     ] }]
   };
   quality.repairFinalStyleIntegrity(romeMeals);
   const mealActivities = romeMeals.days[0].activities.filter(activity => /abbacchio|trippa/i.test(String(activity.title) + ' ' + String(activity.description)));
   assert.equal(mealActivities.length, 1, 'two closely spaced substantial dinner experiences must not both remain');
   assert.match(mealActivities[0].title, /Abbacchio Scottadito/i, 'retain the first scheduled substantial dinner');
 }


 // Worldwide venue-closure metadata is destination-neutral and only acts on
 // explicit supplied data; unknown hours are never guessed to be closed.
 for (const destination of ['Paris, France', 'Tokyo, Japan', 'New York, USA']) {
   const trip = {
     destination, startDate: '2027-03-01',
     days: [
       { dayNumber: 1, activities: [{ time: '10:00 AM', title: 'City History Museum', venueAvailability: { closedDates: ['2027-03-01'] } }] },
       { dayNumber: 2, activities: [] },
       { dayNumber: 3, activities: [] }
     ]
   };
   assert.equal(findKnownAttractionClosureConflicts(trip).length, 1, destination + ' explicit closure metadata should be detected');
   quality.repairKnownAttractionClosureConflicts(trip);
   const scheduled = trip.days.flatMap(day => day.activities);
   assert.equal(scheduled.length, 1, destination + ' closure repair should preserve the visit');
   assert.match(scheduled[0].description, /Rescheduled from 2027-03-01/, destination + ' closure repair should explain the move');
   assert.equal(findKnownAttractionClosureConflicts(trip).length, 0, destination + ' repaired schedule should no longer conflict');
 }
 const unknownHoursTrip = { destination: 'Kyoto, Japan', startDate: '2027-03-01', days: [
   { dayNumber: 1, activities: [{ title: 'Unverified Temple', time: '10:00 AM' }] }
 ] };
 assert.equal(findKnownAttractionClosureConflicts(unknownHoursTrip).length, 0, 'missing global opening-hours data must remain unknown, not falsely closed');

 // One cuisine-neutral classifier is shared by all itinerary repair paths.
 const globalMealCases = [
   ['Paris, France', { time: '06:00 PM', title: 'Chef seasonal tasting menu', description: 'A complete multi-course meal.' }, 'dinner'],
   ['Tokyo, Japan', { time: '07:00 PM', title: 'Traditional supper', description: 'A substantial regional main course.' }, 'dinner'],
   ['New York, USA', { time: '12:30 PM', title: 'Vegetarian set menu', description: 'A complete lunch meal.' }, 'lunch'],
   ['Bangkok, Thailand', { time: '05:30 PM', title: 'Street-food tasting walk', description: 'Several small samples across market stalls.', duration: '75 min' }, ''],
   ['Mumbai, India', { time: '07:00 PM', title: 'Dessert tasting flight', description: 'Small sweets and tea samples.' }, '']
 ];
 for (const [destination, activity, expected] of globalMealCases) {
   assert.equal(classifyMealRole(activity), expected, destination + ' meal classification should be cuisine-neutral');
 }

console.log(`Destination scenario regression passed: ${scenarios} behavioral scenarios across ${destinations.length} representative destinations.`);

{
  const bali = {
    destination: 'Bali, Indonesia',
    origin: 'Mumbai, India',
    travelers: 10,
    travelStyle: 'Budget',
    budgetAmount: '₹ INR',
    startDate: '2026-12-01',
    endDate: '2026-12-06',
    days: Array.from({ length: 5 }, (_, i) => ({ dayNumber: i + 1, activities: [] })),
    hotelRecommendations: {
      budget: [
        { name: 'Luxury Villa Far Above Allowance', source: 'agoda', dailyRate: 70609, rateCurrency: 'INR', reviewScore: 9.8 },
        { name: 'Value Stay Within Allowance', source: 'agoda', dailyRate: 3500, rateCurrency: 'INR', reviewScore: 8.5 }
      ],
      midRange: [],
      luxury: []
    }
  };
  reconcileItineraryBudget(bali);
  assert.equal(bali.budgetHotelName, 'Value Stay Within Allowance', 'budget hotel selection must prefer the highest-rated property within the per-room nightly allowance, not an unaffordable luxury property');
  assert.equal(bali.hotelBudgetSource, 'agoda', 'an affordable selected Agoda hotel may replace the baseline accommodation estimate');

  const noAffordableStay = {
    ...bali,
    hotelRecommendations: {
      budget: [{ name: 'Unaffordable Villa', source: 'agoda', dailyRate: 70609, rateCurrency: 'INR', reviewScore: 9.9 }],
      midRange: [],
      luxury: []
    }
  };
  reconcileItineraryBudget(noAffordableStay);
  assert.equal(noAffordableStay.hotelBudgetSource, 'estimate', 'no unaffordable Agoda result may overwrite the calculated accommodation allowance');
  assert.equal(noAffordableStay.budgetHotelName, undefined, 'an unaffordable property must not be labeled as the budgeted stay');
}
