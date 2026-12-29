import type { PartDamage, RacerRaceState, TyreCompound } from '../types/game';

export const setPrice = 65;
export const repairRates = {frontWing: 60, suspension: 120, steering: 95};
export type Part = keyof typeof repairRates;
export const parts = Object.keys(repairRates) as Part[];
export const labels = {frontWing:'Front wing', suspension:'Suspension', steering:'Steering'};
export function quote(part: Part, damage: number) {
  return Math.ceil(Math.max(0, damage) * repairRates[part]);
}
export interface TyreSet {compound?: TyreCompound; wear: number}
export interface WeekendStock {
  sets: TyreSet[];
  selected: number;
  damage: PartDamage;
}
export interface ServiceLedger extends WeekendStock {
  budget: number;
  bill: number;
}
export function allocation(laps: number): WeekendStock {
  return {sets:Array.from({length: laps >= 30 ? 6 : laps >= 12 ? 5 : 4},()=>({wear:0})),
    selected:0,damage:{frontWing:0,suspension:0,steering:0}};
}
export function beginStint(stock: WeekendStock, budget: number, driver: RacerRaceState): ServiceLedger {
  const sets = stock.sets.map(set=>({...set}));
  const selected = stock.selected;
  const set = sets[selected];
  set.compound ??= driver.compound;
  driver.compound = set.compound;
  driver.tyreWear = set.wear;
  driver.partDamage = {...stock.damage};
  return {sets,selected,budget,bill:0,damage:{...stock.damage}};
}
export function captureStock(ledger: ServiceLedger, driver: RacerRaceState) {
  ledger.sets[ledger.selected] = {compound:driver.compound,wear:driver.tyreWear};
  ledger.damage = {...driver.partDamage};
  return ledger;
}
export function serviceCar(ledger: ServiceLedger, driver: RacerRaceState) {
  captureStock(ledger,driver);
  const compound = driver.pitServiceCompound ?? driver.compound;
  const candidates = ledger.sets.map((set,index)=>({...set,index}))
    .filter(set=>set.index!==ledger.selected && (!set.compound || set.compound===compound))
    .sort((a,b)=>a.wear-b.wear);
  let next: number | undefined = candidates[0]?.index;
  if (next === undefined || ledger.sets[next].wear > .65) {
    if (ledger.budget-ledger.bill >= setPrice) {
      ledger.bill += setPrice;
      next = ledger.sets.push({wear:0,compound})-1;
    } else if (next === undefined) {
      next = ledger.sets.reduce((best,set,i)=>set.wear<ledger.sets[best].wear?i:best,ledger.selected);
    }
  }
  ledger.selected = next;
  const fitted = ledger.sets[next];
  fitted.compound ??= compound;
  driver.compound = fitted.compound;
  driver.tyreWear = fitted.wear;
  const cost = quote('frontWing',driver.partDamage.frontWing);
  if (driver.pitServiceWing && ledger.bill + cost <= ledger.budget) {
    ledger.bill += cost;
    driver.partDamage.frontWing = 0;
  }
  captureStock(ledger,driver);
}
