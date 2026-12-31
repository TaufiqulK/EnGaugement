export interface Tier { name: string; min: number; meaning: string; color: string; ink: string }

/** 50 is "exactly what an account this size should be doing". */
export const TIERS: Tier[] = [
	{ name: 'Iconic', min: 85, meaning: 'Far better than normal for its size', color: '#2f4a2c', ink: '#ffffff' },
	{ name: 'Thriving', min: 70, meaning: 'Clearly better than normal for its size', color: '#4d6e3d', ink: '#ffffff' },
	{ name: 'Strong', min: 56, meaning: 'A bit better than normal for its size', color: '#96aa78', ink: '#1d160e' },
	{ name: 'Steady', min: 42, meaning: 'About normal for its size', color: '#d6bb7f', ink: '#1d160e' },
	{ name: 'Quiet', min: 25, meaning: 'Below normal for its size', color: '#cb8440', ink: '#1d130a' },
	{ name: 'Flatlining', min: 0, meaning: 'Far below normal for its size', color: '#8c3a20', ink: '#ffffff' }
];
export const tierOf = (score: number): Tier => TIERS.find((t) => Math.round(score) >= t.min) ?? TIERS[TIERS.length - 1];
