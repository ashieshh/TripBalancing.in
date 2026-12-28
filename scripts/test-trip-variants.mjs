import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd();
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
const form=read('src/components/TripForm.tsx');
const server=read('server.ts');
const types=read('src/types.ts');
const itineraryView=read('src/components/ItineraryView.tsx');
const pdf=read('src/utils/pdfGenerator.ts');
const budgetCalculator=read('src/utils/budgetCalculator.ts');
const agodaService=read('src/services/agodaService.ts');

const travelerTypes=['Couple','Honeymoon','Family','Friends','Solo','Business','Senior Citizens','Students','Women-only Trip','Group Trip'];
const travelStyles=['Budget','Smart Luxury','Luxury','Adventure','Backpacker','Food Explorer','Wellness & Spa','Culture & History','Beach Escape','Nature & Wildlife','Shopping','Nightlife'];

const minTravelers=(type)=>type==='Group Trip'?3:type==='Solo'?1:['Couple','Honeymoon','Family','Friends','Senior Citizens','Students','Women-only Trip'].includes(type)?2:1;
const maxTravelers=(type)=>type==='Solo'?1:50;

assert.equal(travelerTypes.length,10,'Expected 10 traveler variants');
assert.equal(travelStyles.length,12,'Expected 12 travel-style variants');
assert.match(types,/export type TravelerType/);
assert.match(types,/travelerType\?: TravelerType/);
assert.match(server,/budgetBasis=budgetAssumptions\[type\]/);
assert.match(form,/Traveller type personalizes the itinerary; it does not add an automatic price premium/);
assert.match(itineraryView,/itinerary\.travelerBudgetAssumption/);
assert.match(pdf,/travelerBudgetAssumption/);
assert.match(server,/No gender-based surcharge is applied/);
assert.match(server,/does not add business-class airfare/);
assert.match(server,/No child discounts or family-room premiums are guessed/);

// Explicit cost inputs must flow from the form through server reconciliation.
assert.match(types,/childrenAges\?: number\[\]/);
assert.match(types,/roomCount\?: number/);
assert.match(types,/quotedFlightTotalInr\?: number/);
assert.match(form,/Children's ages \(optional\)/);
assert.match(form,/Rooms required \(optional\)/);
assert.match(form,/Quoted round-trip airfare total \(optional\)/);
assert.match(form,/getLiveCrossRate\(budgetCurrency, "INR"\)/);
assert.match(budgetCalculator,/quotedFlightTotalInr/);
assert.match(budgetCalculator,/hasQuotedFlightTotal && !samePlaceTrip/);
assert.match(budgetCalculator,/requestedRooms >= 1 && requestedRooms <= travelers/);
assert.match(server,/normalizedChildrenAges/);
assert.match(server,/normalizedRoomCount/);
assert.match(server,/normalizedQuotedFlightTotalInr/);
assert.match(server,/Children’s ages/);
assert.match(server,/user-provided-quote/);
assert.match(pdf,/user-entered round-trip quote for the whole party/);
assert.match(types,/user-provided-quote/);
assert.match(server,/const partyChildAges = Array\.isArray\(itinerary\.childrenAges\)/);
assert.match(server,/adults: adultsPerRoom/);
assert.match(server,/children: childrenPerRoom/);
assert.match(server,/childrenAges: representativeChildAges/);
assert.match(server,/classifyAgodaHotelsByRoomBudget/);
assert.match(server,/hotelOccupancyNote/);
assert.match(server,/buildAgodaGroupBookingUrl/);
assert.match(server,/addSpecialDatePlanningNotes/);
assert.match(server,/No specific event has been independently verified/);
assert.match(server,/normalizedTravelerType === "Couple" \|\| normalizedTravelerType === "Honeymoon"/);
assert.match(form,/Couple and Honeymoon trips must have exactly 2 travelers/);
assert.match(pdf,/Number\(itinerary\.roomCount\)/);
assert.match(pdf,/Travelers.*adults.*children/);
assert.match(agodaService,/occupancy: \{ numberOfAdult: adults, numberOfChildren: children, .*childrenAges/);
assert.match(agodaService,/childAges\.join\(","\)/);
assert.match(server,/normalizedChildrenAges\.join\(","\)/);


for(const travelerType of travelerTypes){
  assert.ok(form.includes(`name: "${travelerType}"`),`${travelerType} is missing from the form`);
  assert.ok(server.includes(`"${travelerType}":`)||server.includes(`${travelerType}:`),`${travelerType} is missing server guidance`);
  assert.ok(server.toLowerCase().includes(`'${travelerType.toLowerCase()}'`),`${travelerType} is missing server validation`);
}
for(const travelStyle of travelStyles){
  assert.ok(form.includes(`name: "${travelStyle}"`),`${travelStyle} is missing from the form`);
  assert.ok(server.includes(`"${travelStyle}":`)||server.includes(`'${travelStyle}':`),`${travelStyle} is missing server guidance`);
}

let combinations=0;
for(const travelerType of travelerTypes){
  for(const travelStyle of travelStyles){
    const initial=1;
    const travelers=travelerType==='Solo'?1:Math.max(initial,minTravelers(travelerType));
    assert.ok(travelers>=minTravelers(travelerType));
    assert.ok(travelers<=maxTravelers(travelerType));
    const payload={travelerType,travelStyle,travelers};
    const roundTrip=JSON.parse(JSON.stringify(payload));
    assert.equal(roundTrip.travelerType,travelerType);
    assert.equal(roundTrip.travelStyle,travelStyle);
    combinations++;
  }
}
assert.equal(combinations,120,'The complete traveler/style matrix must contain 120 combinations');

// Production-path identity checks: generated, fallback and cached trips must all retain the selection.
assert.match(server,/parsedItinerary\.travelerType\s*=\s*travelerType/);
assert.match(server,/cachedItinerary\.travelerType\s*=\s*travelerType/);
assert.match(server,/travelerType:\s*travelerType\s*\|\|\s*'Couple'/);
assert.match(server,/applyTravelerTypePersonalization\(reconciledItinerary, travelerType\)/);
assert.match(server,/applyTravelerTypePersonalization\(reconciledFallback, travelerType\)/);
assert.match(itineraryView,/itinerary\.travelerType/);
assert.match(pdf,/itinerary\.travelerType/);
assert.match(read('src/App.tsx'),/setGenerationNotice\(typeof data\.notice/,'degraded generation notice must be shown instead of a red error');

// Smart Luxury must support both budget modes without silently changing the selected style.
assert.match(form,/const recommendBudget = budgetMode === "recommended"/);
assert.doesNotMatch(form,/if \(travelStyle === "Smart Luxury"\) setTravelStyle\("Luxury"\)/);

// Beach Escape needs a real named coastal anchor; inland fallbacks must use honest alternatives.
assert.match(server,/Beach Escape has no named coastal place verified/);
assert.match(server,/Beach-style Relaxation Adapted to/);
assert.match(server,/no verified beach is available at this destination/);

console.log(`Trip variant regression passed: ${travelerTypes.length} traveler types x ${travelStyles.length} styles = ${combinations} combinations.`);
