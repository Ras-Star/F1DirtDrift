export const RADIO_PROMPTS = {
  position: { label: 'Race position', driverText: 'What’s our position?', unlockAt: 0 },
  tyres: { label: 'Tyres losing grip', driverText: 'I’m losing grip. How do the tyres look?', unlockAt: 0 },
  damage: { label: 'Check car damage', driverText: 'I felt contact. Can you check for damage?', unlockAt: 0 },
  balance: { label: 'Car feels unsettled', driverText: 'The car feels unsettled on entry. How should I manage it?', unlockAt: 3 },
  strategy: { label: 'Talk through the stop', driverText: 'Can we run through the pit window and the conditions?', unlockAt: 5 },
  conditions: { label: 'Track and weather update', driverText: 'Grip keeps changing. What’s happening with the weather?', unlockAt: 8 },
  traffic: { label: 'Traffic and teammate plan', driverText: 'I’m losing time in traffic. Where is my teammate, and do we have a pit window?', unlockAt: 15 },
};

export type RadioTopic = keyof typeof RADIO_PROMPTS;
