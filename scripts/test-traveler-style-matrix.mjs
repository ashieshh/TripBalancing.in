import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
const { itineraryQualityTestHooks: quality } = await import('../server.ts');

const guidance = {
  Couple: 'Keep shared experiences, comfortable pacing and date-friendly dining reservations.',
  Honeymoon: 'Prioritize privacy, romantic atmosphere and a memorable scenic or sunset moment.',
  Family: 'Use family-friendly timing, manageable transfers and flexible meal/rest breaks for mixed ages.',
  Friends: 'Use group-friendly reservations, shared dining and flexible social experiences.',
  Solo: 'Favor easy navigation, a convenient central base and optional social experiences.',
  Business: 'Protect punctual transfers, work-friendly connectivity and buffer time around commitments.',
  'Senior Citizens': 'Use comfortable daytime pacing, shorter walking stretches, seating breaks and convenient transport.',
  Students: 'Prioritize strong value, public transport, free/low-fee sights and available student discounts.',
  'Women-only Trip': 'Favor well-connected areas, reputable stays, dependable transport and a practical evening return plan.',
  'Group Trip': 'Confirm meeting points, group-capacity transport, advance reservations and room allocation.'
};

const travelerTypes = [
  'Couple',
  'Honeymoon',
  'Family',
  'Friends',
  'Solo',
  'Business',
  'Senior Citizens',
  'Students',
  'Women-only Trip',
  'Group Trip'
];

const travelStyles = [
  'Budget',
  'Smart Luxury',
  'Luxury',
  'Adventure',
  'Backpacker',
  'Food Explorer',
  'Wellness & Spa',
  'Culture & History',
  'Beach Escape',
  'Nature & Wildlife',
  'Shopping',
  'Nightlife'
];

// Full Cartesian product: every traveller type is tested with every style.
const cases = travelerTypes.flatMap((travelerType) =>
  travelStyles.map((travelStyle) => [travelerType, travelStyle])
);

function fixture(travelerType, travelStyle) {
  return {
    destination: 'Rome, Lazio, Italy',
    origin: 'Mumbai, Maharashtra, India',
    travelerType,
    travelStyle,
    travelers: travelerType === 'Solo' ? 1 : travelerType === 'Family' ? 4 : travelerType === 'Group Trip' ? 6 : 2,
    placesToVisit: [
      { name: 'Colosseum', description: 'Ancient Roman amphitheatre.', bestTimeToVisit: 'Morning' },
      { name: 'Roman Forum', description: 'Archaeological site in central Rome.', bestTimeToVisit: 'Morning' },
      { name: 'Pantheon', description: 'Historic Roman temple.', bestTimeToVisit: 'Afternoon' },
      { name: 'Villa Borghese Gardens', description: 'Large landscaped public gardens.', bestTimeToVisit: 'Afternoon' }
    ],
    localFood: [
      { name: 'Cacio e Pepe', description: 'A complete savory Roman pasta main course.', type: 'veg', mustTryAt: 'Established Roman restaurant' },
      { name: 'Saltimbocca alla Romana', description: 'A complete savory Roman main course.', type: 'non-veg', mustTryAt: 'Established Roman restaurant' },
      { name: 'Vegetable Roman Gnocchi', description: 'A complete savory regional main course.', type: 'veg', mustTryAt: 'Established Roman restaurant' }
    ],
    nightlife: [{ name: 'Test Venue', description: 'Named venue; verify current programme and entry details.' }],
    travelTips: [],
    days: [{
      dayNumber: 1,
      theme: 'Historic Rome',
      activities: [
        { time: '09:30 AM', title: 'Morning Visit: Colosseum', description: 'Explore the ancient amphitheatre.', location: 'Colosseum', visitDuration: '2 hours' },
        { time: '12:30 PM', title: 'Regional Lunch: Cacio e Pepe', description: 'Complete savory Roman pasta lunch.', location: 'Established Roman restaurant', visitDuration: '1 hour 15 minutes' },
        { time: '03:00 PM', title: 'Afternoon Visit: Pantheon', description: 'Visit the historic temple.', location: 'Pantheon', visitDuration: '1 hour' },
        { time: '07:30 PM', title: 'Regional Dinner: Saltimbocca alla Romana', description: 'Complete savory Roman dinner.', location: 'Established Roman restaurant', visitDuration: '1 hour 15 minutes' }
      ]
    }]
  };
}

const results = [];
for (const [travelerType, travelStyle] of cases) {
  const itinerary = fixture(travelerType, travelStyle);
  const before = quality.validateGeneratedItinerary(itinerary, travelStyle, travelerType);
  assert.ok(Array.isArray(before), `${travelerType} + ${travelStyle}: generation validator must return an error list`);

  quality.applyTravelerTypePersonalization(itinerary, travelerType);
  quality.repairFinalStyleIntegrity(itinerary);
  const finalErrors = quality.validateFinalUserFacingItinerary(itinerary);
  assert.ok(Array.isArray(finalErrors), `${travelerType} + ${travelStyle}: final validator must return an error list`);

  assert.equal(itinerary.travelerType, travelerType, `${travelerType} + ${travelStyle}: traveller selection must survive finalization`);
  assert.equal(itinerary.travelStyle, travelStyle, `${travelerType} + ${travelStyle}: style selection must survive finalization`);
  assert.ok(
    itinerary.travelTips.some((tip) => String(tip).includes(guidance[travelerType])),
    `${travelerType} + ${travelStyle}: traveller-specific guidance must survive finalization`
  );
  assert.ok(Array.isArray(itinerary.days) && itinerary.days.length > 0, `${travelerType} + ${travelStyle}: days must remain present`);
  assert.ok(itinerary.days.every((day) => Array.isArray(day.activities)), `${travelerType} + ${travelStyle}: daily activities must remain structured`);

  results.push({ travelerType, travelStyle, generationWarnings: before.length, finalWarnings: finalErrors.length });
}

assert.equal(cases.length, 120, 'the full traveller/style matrix must contain 120 combinations');
assert.equal(new Set(cases.map(([traveler]) => traveler)).size, 10, 'matrix must cover all 10 traveller types');
assert.equal(new Set(cases.map(([, style]) => style)).size, 12, 'matrix must cover all 12 travel styles');
assert.equal(new Set(cases.map(([traveler, style]) => `${traveler}::${style}`)).size, 120, 'every traveller/style pair must be unique');

console.log(`PASS: ${results.length}/120 traveller-type × travel-style behavioural fixture cases.`);
for (const result of results) {
  console.log(`- ${result.travelerType} + ${result.travelStyle}: selections and personalization preserved; generation warnings=${result.generationWarnings}; final warnings=${result.finalWarnings}`);
}
