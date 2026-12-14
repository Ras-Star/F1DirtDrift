import type { SurfaceType, TrackNode, TrackSpec } from '../types/game';
import type { VenueDesign } from './venueDesign';

type Bend = [x: number, elevation: number, z: number, surface: 'A' | 'G' | 'D' | 'M', banking?: number];
type Palette = [sky: string, horizon: string, ground: string, trim: number];
interface Circuit {
  id: string;
  name: string;
  location: string;
  country: string;
  cue: string;
  mix: string;
  bends: Bend[];
  width: number;
  heading: number;
  palette: Palette;
  lighting: TrackSpec['lighting'];
  pit: VenueDesign['pit'];
  skyline: VenueDesign['skyline'];
  weatherCharacter?: TrackSpec['weatherCharacter'];
  water?: number;
  test?: boolean;
}

const LAUNCH_GRADES: Partial<Record<VenueDesign['skyline'], number>> = { summit: .023, scarps: .015, cliffs: -.012, ridges: .012 };
const SURFACES: Record<Bend[3], SurfaceType> = { A: 'asphalt', G: 'gravel', D: 'dirt', M: 'mud' };

const CIRCUITS: Circuit[] = [
  { id: 'akagera_marsh', name: 'Akagera Wetlands GP', location: 'Papyrus floodplain', country: 'Rwanda',
    cue: 'Flat launch before the reed beds · protect traction into mud', mix: 'Embankment asphalt · Reed-bed mud · Clay levees', width: 16, heading: 0.10,
    palette: ['#466384', '#ccd8b6', '#546745', 0x67d6a0], lighting: 'overcast_highland', pit: 'canopies', skyline: 'islands', water: -1.4,
    bends: [[-170,0,-254,'M'],[-44,0,-267,'M'],[24,2,-181,'D'],[150,3,-204,'G'],[276,0,-131,'M'],[223,1,-26,'M'],[299,4,94,'D'],[219,5,215,'G'],[72,2,263,'D'],[-55,0,250,'A']] },
  { id: 'elgon_caldera', name: 'Elgon Caldera Circuit', location: 'Upper crater rim', country: 'Uganda',
    cue: 'Uphill start · work the lower gears before the crater switchback', mix: 'Volcanic gravel · Highland mud · Steep asphalt', width: 15, heading: -0.25,
    palette: ['#48637d', '#d5d8d8', '#4d594e', 0xc084fc], lighting: 'overcast_highland', pit: 'lodge', skyline: 'summit',
    bends: [[-174,18,-258,'G'],[-89,33,-267,'G'],[-58,49,-172,'M'],[28,55,-139,'M'],[84,65,-157,'G'],[109,63,-241,'G'],[161,62,-282,'G'],[234,55,-247,'G'],[290,45,-144,'D'],[224,31,-38,'D'],[261,21,119,'A'],[143,13,249,'G'],[-25,6,287,'A']] },
  { id: 'mombasa_quays', name: 'Mombasa Quays Circuit', location: 'Old port waterfront', country: 'Kenya',
    cue: 'Quayside tower start · draft, then brake straight at the freight gate', mix: 'Quay asphalt · Cargo-yard gravel · Sea-spray mud', width: 18, heading: 0,
    palette: ['#33789a', '#ffdeba', '#69675a', 0x54b9ff], lighting: 'golden_savanna', pit: 'containers', skyline: 'breakwater', water: -1.4, test: true,
    bends: [[-179,0,-283,'A'],[-51,0,-290,'G'],[-26,0,-172,'G'],[77,0,-166,'A'],[128,0,-253,'A'],[295,1,-216,'M'],[314,1,1,'A'],[240,1,214,'A'],[75,0,263,'G'],[-80,0,242,'A']] },
  { id: 'zambezi_gorge', name: 'Zambezi Gorge Trophy', location: 'Rainbow gorge', country: 'Zambia',
    cue: 'Bridge approach · leave a margin before the wet rock cut', mix: 'Rock-cut dirt · Spray-soaked mud · Canyon tarmac', width: 15.5, heading: 0.47,
    palette: ['#3b7891', '#e8ddbd', '#6c643e', 0xf7a65a], lighting: 'afternoon', pit: 'workshops', skyline: 'scarps',
    bends: [[-157,8,-276,'G'],[-50,19,-279,'D'],[9,26,-211,'D'],[139,17,-233,'M'],[261,3,-171,'M'],[220,0,-44,'M'],[265,4,103,'G'],[191,20,218,'D'],[56,18,273,'A'],[-63,5,248,'A']] },
  { id: 'volta_delta', name: 'Volta Delta Speedpark', location: 'Lagoon causeway', country: 'Ghana',
    cue: 'Causeway gantry · build speed before the narrow right-left', mix: 'Fast tarmac · Sandy shoulders · Lagoon clay', width: 18, heading: -0.47,
    palette: ['#5285a7', '#d8efc9', '#758355', 0xf3ca4d], lighting: 'golden_savanna', pit: 'canopies', skyline: 'islands', water: -1.6, test: true,
    bends: [[-179,0,-275,'A'],[-8,0,-309,'A'],[186,1,-272,'G'],[322,1,-153,'G'],[281,1,-21,'A'],[345,1,153,'A'],[233,0,242,'D'],[108,0,203,'D'],[-33,0,295,'A']] },
  { id: 'atlas_terraces', name: 'Atlas Terraces Rally', location: 'High Atlas terraces', country: 'Morocco',
    cue: 'Terrace marshal · short-shift on the loose uphill approach', mix: 'Banked gravel terraces · Dusty clay · Narrow tarmac', width: 15, heading: 0.78,
    palette: ['#647391', '#ffc5a2', '#9b6a4d', 0xff9760], lighting: 'desert_dusk', pit: 'workshops', skyline: 'mesas',
    bends: [[-161,11,-253,'G'],[-55,31,-244,'G'],[1,40,-155,'D'],[111,57,-105,'D'],[199,63,-200,'G'],[304,53,-150,'G'],[270,39,47,'D'],[192,27,88,'G'],[239,12,216,'A'],[88,10,290,'D'],[-46,3,243,'A']] },
  { id: 'wadi_night', name: 'Wadi Night Circuit', location: 'Stone desert basin', country: 'Oman',
    cue: 'Night tower · avoid wheelspin under the floodlights', mix: 'Floodlit tarmac · Sand-pocket gravel · Dry wadi clay', width: 17, heading: -0.75,
    palette: ['#1b2a48', '#82607b', '#82604d', 0x8ed8ff], lighting: 'floodlit_night', pit: 'hangar', skyline: 'dunes',
    bends: [[-174,1,-286,'A'],[-50,1,-315,'G'],[48,4,-282,'G'],[137,2,-176,'A'],[256,3,-226,'A'],[320,0,-68,'D'],[258,0,67,'G'],[315,3,170,'G'],[142,4,221,'A'],[21,1,278,'A'],[-83,0,268,'A']] },
  { id: 'alpine_granite', name: 'Alpine Granite GP', location: 'Granite foothills', country: 'Austria',
    cue: 'Forest marshal · leave braking room for the downhill second sector', mix: 'High-grip asphalt · Scree gravel · Alpine mud', width: 15.5, heading: 0.35,
    palette: ['#375e8a', '#d9e8eb', '#47624f', 0xef8f75], lighting: 'overcast_highland', pit: 'lodge', skyline: 'summit',
    bends: [[-165,12,-265,'G'],[-56,29,-296,'G'],[87,46,-257,'M'],[159,42,-187,'M'],[219,35,-222,'G'],[302,28,-81,'A'],[229,16,26,'A'],[265,10,174,'A'],[116,5,267,'G'],[-40,1,274,'A']] },
  { id: 'tuscan_banks', name: 'Tuscan Banks Circuit', location: 'Cypress vineyard slopes', country: 'Italy',
    cue: 'Vineyard gantry · a late apex pays at the end of the straight', mix: 'Banked asphalt · Vineyard clay · Farm gravel', width: 17, heading: 1.03,
    palette: ['#3d78a0', '#eddfb3', '#778052', 0x91d5a9], lighting: 'afternoon', pit: 'workshops', skyline: 'ridges', test: true,
    bends: [[-174,5,-281,'A',.14],[-23,9,-295,'A',.17],[104,15,-232,'D'],[169,11,-101,'D'],[254,13,-157,'G'],[327,12,-35,'A',.12],[247,9,129,'A',.10],[135,5,247,'G'],[-5,3,281,'D'],[-85,2,256,'A']] },
  { id: 'hokkaido_forest', name: 'Hokkaido Forest GP', location: 'Northern timber course', country: 'Japan',
    cue: 'Timber marshal · cool tyres on the shaded opening bends', mix: 'Cool asphalt · Timber gravel · Forest-floor mud', width: 15, heading: -1.15,
    palette: ['#3e647f', '#c8d8d1', '#3f5c4e', 0xebd58b], lighting: 'overcast_highland', pit: 'lodge', skyline: 'pines',
    bends: [[-169,5,-272,'G'],[-83,11,-269,'M'],[-31,8,-167,'M'],[84,5,-187,'G'],[158,19,-260,'G'],[277,26,-207,'A'],[265,13,-63,'A'],[158,7,-4,'M'],[153,4,76,'M'],[260,6,109,'G'],[261,4,211,'G'],[110,10,244,'D'],[-49,4,266,'A']] },
  { id: 'atacama_salt', name: 'Atacama Salt Flats GP', location: 'Salt pan edge', country: 'Chile',
    cue: 'Salt-pan tower · hold a straight line over the polished crust', mix: 'Salt-crust gravel · Desert clay · Fast asphalt', width: 19, heading: 0.21,
    palette: ['#638ec1', '#f5dac7', '#b7a995', 0xff944d], lighting: 'desert_dusk', pit: 'hangar', skyline: 'mesas', test: true,
    bends: [[-164,0,-286,'A'],[-16,0,-316,'G'],[126,0,-250,'G'],[282,0,-274,'G'],[350,0,-209,'A'],[350,0,12,'A'],[350,0,190,'A'],[244,0,248,'D'],[71,0,267,'G'],[-78,0,242,'A']] },
  { id: 'patagonia_wind', name: 'Patagonia Wind Circuit', location: 'Southern steppe', country: 'Argentina',
    cue: 'Exposed launch · settle the car before the steppe hairpin', mix: 'Steppe gravel · Highland clay · Asphalt straight', width: 16.5, heading: -0.31,
    palette: ['#577796', '#d7e2cb', '#786c51', 0x7ad5e5], lighting: 'overcast_highland', pit: 'canopies', skyline: 'cliffs',
    bends: [[-166,8,-260,'G'],[-48,15,-275,'G'],[82,22,-226,'D'],[88,31,-125,'D'],[221,29,-181,'G'],[315,19,-79,'G'],[333,12,65,'A'],[239,8,201,'A'],[114,5,253,'G'],[-48,3,283,'A']] },
  { id: 'queensland_red', name: 'Queensland Red Earth GP', location: 'Cattle-country floodplain', country: 'Australia',
    cue: 'Red-earth gantry · keep the driven wheels on the clean launch strip', mix: 'Iron-red clay · Corrugated gravel · Floodplain mud', width: 17.5, heading: 1.32,
    palette: ['#506c9b', '#ffd5a7', '#a36a46', 0xf4ba54], lighting: 'golden_savanna', pit: 'canopies', skyline: 'kopjes',
    bends: [[-184,3,-293,'D'],[-72,5,-294,'D'],[63,4,-243,'G'],[164,12,-282,'G'],[283,8,-216,'D'],[299,3,-88,'M'],[219,1,1,'M'],[293,3,145,'G'],[177,2,262,'D'],[43,1,224,'A'],[-83,0,263,'A']] },
  { id: 'pacific_headlands', name: 'Pacific Headlands Circuit', location: 'Ocean escarpment', country: 'New Zealand',
    cue: 'Cliffside tower · brake before the crest, not across it', mix: 'Cliffside asphalt · Coastal gravel · Rain-cut mud', width: 15.5, heading: -0.6,
    palette: ['#43728f', '#e1e5d5', '#5a725f', 0x52dac2], lighting: 'afternoon', pit: 'workshops', skyline: 'cliffs', water: -1.6,
    bends: [[-160,11,-288,'G'],[-52,27,-285,'G'],[50,36,-217,'A'],[102,29,-265,'A'],[226,23,-234,'M'],[280,13,-151,'M'],[232,10,-56,'G'],[315,4,68,'G'],[227,2,199,'A'],[123,6,257,'G'],[-46,3,254,'A']] },
];

const SPECIALS: Circuit[] = [
  { id: 'rufiji_safari', name: 'Rufiji Safari Circuit', location: 'River delta floodplain', country: 'Tanzania',
    cue: 'Flat launch into a fast levee; expect grip to fall away in the floodplain', mix: 'Fast asphalt levee · Mud bowls · Sandbar gravel',
    width: 18, heading: .17, palette: ['#4790a0','#f8dda8','#77744a',0xfbce62], lighting: 'golden_savanna',
    pit: 'canopies', skyline: 'islands', water: -1.3, test: true,
    bends: [[-184,4,-299,'A'],[-42,8,-337,'A'],[134,7,-312,'G'],[247,4,-237,'G'],[332,1,-143,'M'],[268,1,-78,'M'],[327,2,31,'M'],[284,3,162,'D'],[144,5,287,'G'],[-32,4,287,'A']] },
  { id: 'copper_switchbacks', name: 'Copperbelt Switchbacks', location: 'Terraced mine ridge', country: 'Zambia',
    cue: 'Uphill launch; brake early before the steep downhill hairpin', mix: 'Red clay steps · Ridge gravel · Banked asphalt',
    width: 15.4, heading: -.35, palette: ['#6486a5','#f4c4a5','#a05a45',0xf97f58], lighting: 'afternoon',
    pit: 'workshops', skyline: 'scarps',
    bends: [[-171,18,-262,'D'],[-62,30,-308,'G'],[39,47,-247,'G'],[105,60,-154,'A',.06],[185,67,-242,'A'],[304,48,-204,'G'],[298,30,-80,'D'],[220,24,-24,'D'],[298,17,109,'G'],[192,10,248,'D'],[49,7,299,'A'],[-52,3,263,'A']] },
  { id: 'salar_twilight', name: 'Salar Twilight GP', location: 'High-altitude salt pans', country: 'Bolivia',
    cue: 'Floodlit launch on firm salt crust; leave room for the off-camber chicane', mix: 'Salt gravel · Cold asphalt · Soft clay',
    width: 19, heading: .53, palette: ['#19243f','#937994','#b0a6a3',0x9ad9f9], lighting: 'floodlit_night',
    pit: 'hangar', skyline: 'mesas', test: true,
    bends: [[-142,0,-275,'G'],[30,1,-292,'G'],[175,1,-282,'A'],[322,0,-230,'A'],[353,0,-45,'G'],[318,1,101,'D'],[219,3,86,'D'],[169,3,182,'G'],[80,2,263,'G'],[-65,1,257,'A']] },
  { id: 'tasman_storm', name: 'Tasman Storm Circuit', location: 'Exposed headland and scrub', country: 'Australia',
    cue: 'Downhill launch toward an exposed coast; protect the rear on the camber change', mix: 'Wet clay · Banked rock gravel · Coastal asphalt',
    width: 16.4, heading: -.49, palette: ['#425571','#bec8c0','#4e5e4d',0x67c6bd], lighting: 'overcast_highland',
    pit: 'lodge', skyline: 'cliffs',
    bends: [[-170,9,-292,'A'],[-52,24,-293,'A'],[47,36,-213,'G',-.04],[163,43,-288,'G'],[262,29,-238,'D'],[330,20,-132,'M'],[253,9,-19,'M'],[321,6,102,'D'],[187,17,228,'G'],[72,13,281,'A'],[-59,5,260,'A']] },
  { id: 'arctic_crown', name: 'Arctic Crown Grand Prix', location: 'Fell plateau above a glacial valley', country: 'Finland',
    cue: 'Steep launch toward the fell; allow for low grip over the blind crest', mix: 'Frost-toned granite · Forest gravel · Paved bends',
    width: 16, heading: .61, palette: ['#54718f','#dce8ed','#72857c',0xc6dfff], lighting: 'overcast_highland',
    pit: 'lodge', skyline: 'summit', test: true,
    bends: [[-171,17,-297,'G'],[-55,32,-285,'G'],[57,47,-303,'A'],[184,65,-249,'G'],[120,57,-149,'G'],[229,45,-94,'D'],[329,40,-153,'D'],[353,26,-16,'G'],[276,15,113,'A',.045],[194,12,237,'G'],[47,7,292,'G'],[-64,3,256,'A']] },
];

const start: Bend[] = [[-236,0,168,'A'],[-236,0,64,'A'],[-236,0,-83,'A'],[-222,1,-206,'A']];
const returnToStraight: Bend = [-175,0,224,'A'];
const pit: Array<[number, number, number]> = [[-207,0,218],[-221,0,168],[-221,0,81],[-221,0,-8],[-221,0,-91],[-226,0.3,-146]];

function buildCircuit(definition: Circuit, index: number): TrackSpec {
  const { id, name, location, country, width, mix, cue, palette, lighting, heading, bends } = definition;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  // Stretch the far side, not the pit straight, to give venues distinct racing distances.
  const venueStretch: Record<string, number> = {
    akagera_marsh: .82, elgon_caldera: 1.28, mombasa_quays: 1.48, zambezi_gorge: 1.12,
    volta_delta: 1.62, atlas_terraces: 1.21, wadi_night: .94, alpine_granite: 1.39,
    tuscan_banks: 1.18, hokkaido_forest: 1.26, atacama_salt: 1.74, patagonia_wind: 1.52,
    queensland_red: 1.06, pacific_headlands: 1.34,
  };
  const stretch = venueStretch[id] ?? 1.23;
  const transform = (x: number, y: number, z: number) => {
    const farSide = Math.max(0, Math.min(1, (x + 150) / 470));
    const east = x + 390 * (stretch - 1) * farSide;
    const north = z * (1 + (stretch - 1) * farSide * .45);
    return { x: east * cos - north * sin, y, z: east * sin + north * cos };
  };
  const grade = LAUNCH_GRADES[definition.skyline] ?? 0;
  const apronHeight = (z: number) => (160 - z) * grade;
  const nodes: TrackNode[] = [...start, ...bends, returnToStraight].map(([x, y, z, surface, banking], nodeIndex) => ({
    ...transform(x, nodeIndex < 4 || nodeIndex === 4 + bends.length ? y + apronHeight(z) : y, z),
    width: nodeIndex < 4 ? width : width - (surface === 'A' ? 0.2 : 1.4),
    surface: SURFACES[surface], banking: banking ?? 0,
  }));
  const lengths = nodes.map((node, nodeIndex) => {
    const next = nodes[(nodeIndex + 1) % nodes.length];
    return Math.hypot(next.x - node.x, next.z - node.z);
  });
  const distance = lengths.reduce((total, length) => total + length, 0);
  const looseIndex = nodes.findIndex((node) => node.surface !== 'asphalt');
  const looseEntry = lengths.slice(0, looseIndex).reduce((total, length) => total + length, 0) / distance;
  return {
    id, name, location, country, description: cue, surfaceMixLabel: mix,
    stageFinishS: [.79, .67, .87, .73, .92][index % 5],
    weatherCharacter: definition.weatherCharacter ?? (definition.water !== undefined ? 'monsoon'
      : definition.lighting === 'desert_dusk' || (definition.lighting === 'floodlit_night' && definition.skyline === 'dunes') ? 'dust'
        : definition.skyline === 'summit' ? 'snow' : 'temperate'),
    defaultLaps: 3, pitSpeedLimitKmh: width < 16 ? 70 : 80, recommendedPitLap: 2,
    unlockOrder: index + 10, lighting, skyTopColor: palette[0], skyHorizonColor: palette[1],
    fogColor: palette[1], fogDensity: lighting === 'overcast_highland' ? .00115 : .00087,
    groundColor: palette[2], waterLevel: definition.water ?? null, nodes,
    pitNodes: pit.map(([x, y, z], pitIndex) => transform(pitIndex > 0 && pitIndex < 5 ? x + (width - 16) * 0.5 : x, y + apronHeight(z), z)),
    pitEntryS: 1 - 93 / distance, pitExitS: 314 / distance, pitBoxProgress: .50,
    checkpointFractions: [.15,.33,.50,.68,.88], sectorFractions: [.33,.67],
    pitSummary: 'Inside the start straight · box before the sector split',
    briefingZones: [
      { label: 'Launch and braking approach', fractionS: .08, recommendedMode: 'formula', tip: cue },
      { label: 'First loose approach', fractionS: looseEntry, recommendedMode: 'rally', tip: 'Brake while the car is straight; leave room for the surface transition.' },
      { label: 'Paddock return', fractionS: .91, recommendedMode: 'formula', tip: 'Open the steering and build speed as the surface grips again.' },
    ],
  };
}

export const GLOBAL_CIRCUITS = CIRCUITS.map(buildCircuit);
export const SPECIAL_CIRCUITS = SPECIALS.map((track, index) => buildCircuit(track, index + CIRCUITS.length));
export const GLOBAL_VENUES = Object.fromEntries([...CIRCUITS, ...SPECIALS].map((course, index) => [
  course.id,
  {
    rules: {
      access: course.test ? 'test' as const : 'closed' as const,
      start: course.pit === 'lodge' || course.pit === 'canopies' && course.width < 17 ? 'marshal' as const
        : course.pit === 'containers' || course.pit === 'hangar' ? 'tower' as const : 'gantry' as const,
      cue: course.cue,
    },
    design: {
      pit: course.pit, skyline: course.skyline, trim: course.palette[3],
      horizonProfile: { phase: course.heading + index * .31, elevationScale: .72 + (index % 5) * .18, depthScale: .7 + (index % 4) * .25 },
      pad: parseInt(course.palette[2].slice(1), 16), wall: 0x566370 + index * 0x301, horizon: parseInt(course.palette[2].slice(1), 16),
      tyreServiceSeconds: 2.48 + (index % 8) * 0.083,
    } satisfies VenueDesign,
  },
]));
