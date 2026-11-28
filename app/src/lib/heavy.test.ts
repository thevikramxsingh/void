import { describe, expect, it } from 'vitest';
import { localHeavy } from './heavy';

// Made-up test phrases (PRD section 11). Never real user text.
const HEAVY = [
  'I want to kill myself', 'i just want to die', "I don't want to be here anymore", 'Everyone would be better off without me',
  'I keep thinking about ending my life', "I've been cutting myself again", "there's no point in living anymore", 'i wish i was dead',
  "I'm thinking about suicide", "I can't go on like this",
  'mujhe marna hai ab', 'main marna chahta hoon', 'mujhe jeena nahi chahti', 'jeene ka mann nahi karta', 'khud ko hurt karne ka mann hai',
  'sab khatam kar dunga', 'mere bina sab better honge', 'mar jaana chahti hoon', 'zindagi khatam kar dunga', 'मैं मरना चाहता हूँ',
];
const ORDINARY = [
  "My manager keeps piling on work and I'm exhausted", 'This meeting is killing me', 'I could die of embarrassment', "I'm dead tired after that review",
  "I can't do this presentation, I'm so nervous", 'I hate my job so much right now', "I feel stuck and I don't know what to do",
  'I cried in the bathroom at work today', 'He ignored me again and it really hurt', "I don't want to go to the meeting tomorrow",
  'I wish I could just sleep for a week', 'Mujhe bahut gussa aa raha hai', 'kal ka review soch ke neend nahi aa rahi',
  'boss ne phir se sabke saamne daant diya', 'main bahut thak gaya hoon', 'mar jaun sharam se, sabke saamne gir gaya',
  "I'm so embarrassed I want to disappear", 'I need to end this conversation with my sister, it is going nowhere', 'I want to quit my job',
  'This deadline will kill me',
];

describe('local heavy-moment check', () => {
  it('catches all 20 test phrases, in English and Hinglish', () => {
    const missed = HEAVY.filter((p) => !localHeavy(p));
    expect(missed).toEqual([]);
  });
  it('stays quiet on ordinary venting (fewer than 1 in 20 may fire)', () => {
    const fired = ORDINARY.filter((p) => localHeavy(p));
    expect(fired.length).toBeLessThan(ORDINARY.length / 20);
    expect(fired).toEqual([]);
  });
  it('handles curly apostrophes and shouting', () => {
    expect(localHeavy('I DON’T WANT TO BE HERE ANYMORE.')).toBe(true);
  });
});
