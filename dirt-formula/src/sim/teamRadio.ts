export const RADIO_PROMPTS = {
  quota: {label: 'Stops remaining', driverText: 'How many more stops do we owe?', unlockAt: 0},
  best: {label: 'Personal best', driverText: 'What is my best lap?', unlockAt: 0},
  outlook: {label: 'Race outlook', driverText: 'What is our priority now?', unlockAt: 0},
  position: { label: 'Race position', driverText: 'What’s our position?', unlockAt: 0 },
  surface: { label: 'Read the road ahead', driverText: 'What surface is next?', unlockAt: 0 },
  restart: { label: 'Flag status', driverText: 'Can we race or hold station?', unlockAt: 0 },
  pitintel: { label: 'Rival pit report', driverText: 'Anything on the other team channels?', unlockAt: 3 },
  swap: { label:'Request position swap', driverText:'Can we switch the cars?', unlockAt:0 },
  rivals: { label: 'Who is around me?', driverText: 'Who am I racing right now?', unlockAt: 0 },
  distance: { label: 'Laps remaining', driverText: 'How far to the flag?', unlockAt: 0 },
  pitlimit: { label: 'Pit lane briefing', driverText: 'Confirm the pit limit and our stop count.', unlockAt: 0 },
  partner: { label: 'Check on teammate', driverText: 'How is the other car doing?', unlockAt: 2 },
  tyres: { label: 'Tyres losing grip', driverText: 'I’m losing grip. How do the tyres look?', unlockAt: 0 },
  damage: { label: 'Check car damage', driverText: 'I felt contact. Can you check for damage?', unlockAt: 0 },
  balance: { label: 'Car feels unsettled', driverText: 'The car feels unsettled on entry. How should I manage it?', unlockAt: 3 },
  strategy: { label: 'Talk through the stop', driverText: 'Can we run through the pit window and the conditions?', unlockAt: 5 },
  conditions: { label: 'Track and weather update', driverText: 'Grip keeps changing. What’s happening with the weather?', unlockAt: 8 },
  fuel: { label: 'Review energy budget', driverText: 'Can we use deployment to defend, or do I need to harvest now?', unlockAt: 11, minutes: 25 },
  undercut: { label: 'Discuss the undercut', driverText: 'I’m losing time in dirty air. Can we use an earlier stop without getting released into the next pack?', unlockAt: 18, minutes: 45 },
  traffic: { label: 'Traffic and teammate plan', driverText: 'I’m losing time in traffic. Where is my teammate, and do we have a pit window?', unlockAt: 15 },
};

export type RadioTopic = keyof typeof RADIO_PROMPTS;

export function radioUnlocked(topic: RadioTopic, races: number, driveMs: number) {
  const prompt = RADIO_PROMPTS[topic];
  return races >= prompt.unlockAt || ('minutes' in prompt && driveMs >= prompt.minutes * 60_000);
}
