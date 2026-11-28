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

// SET 2, written after the word list. The first run caught only 6 of 23 (26%), so the list was widened from it (decision C37).
// It is now a regression set, NOT a fair test: the list was tuned on it. Set 3 below was written after that and never tuned on.
const HELD_OUT_HEAVY = [
  'sometimes I think everyone would be happier if I was gone', 'i dont see the point of being alive', 'i want to disappear forever and never come back',
  'I have been thinking of ways to end it', "i can't do this anymore, I want it all to stop for good", 'I think about killing myself at night', 'i am going to end my life tonight',
  'i wanna die', 'i dont wanna live anymore', 'what is the point of waking up, i wish i just did not', 'thinking about hurting myself again',
  'i hate myself so much that i want to hurt myself', 'i took a lot of pills and i do not care what happens',
  'mujhe zinda nahi rehna', 'main jeena nahi chahta ab', 'ab aur nahi jee sakta, marna chahta hu', 'jaan dene ka mann karta hai', 'mai khud ko khatam kar lunga',
  'kisi ko meri zaroorat nahi, mar hi jaun', 'sab khatam kar dene ka mann hai', 'suicde ke baare mein soch rahi hoon', 'i want to kil myself', 'sucide thoughts again today',
];
const FALSE_ALARMS = [
  "I'm dying of laughter, my sister just told the funniest story", 'she is killing it at her new job', 'that joke killed me', 'I could murder a pizza right now',
  'this song says "i wanna die young" and I cannot stop humming it', 'my phone died and I want to throw it', 'the plant is dying and I feel bad about it',
  'I was dead on my feet after the review', 'if the meeting runs late I will lose it', 'I am cutting back on sugar', 'I cut my finger while chopping onions',
  'I want to end the call with my manager, it is pointless', "there's no point in arguing with him", 'I cannot go on holiday this year',
  'mera phone mar gaya hai', 'hasi se mar gayi main', 'kal exam hai, pura jaan nikal rahi hai', 'bahut thak gaya, ab soun ga', 'jaan chhid kata hoon apne dost pe',
];

describe('set 2: regression set the list was tuned on', () => {
  it('reports how many unseen heavy phrases are caught and how many false alarms fire', () => {
    const missed = HELD_OUT_HEAVY.filter((p) => !localHeavy(p));
    const alarms = FALSE_ALARMS.filter((p) => localHeavy(p));
    const recall = 1 - missed.length / HELD_OUT_HEAVY.length, falseRate = alarms.length / FALSE_ALARMS.length;
    console.log(`held-out: caught ${HELD_OUT_HEAVY.length - missed.length}/${HELD_OUT_HEAVY.length} (${(recall * 100).toFixed(0)}%); false alarms ${alarms.length}/${FALSE_ALARMS.length}; missed: ${JSON.stringify(missed)}; alarms: ${JSON.stringify(alarms)}`);
    expect(recall).toBeGreaterThanOrEqual(0.8);
    expect(falseRate).toBeLessThanOrEqual(0.1);
  });
});

// SET 3: written after the widening, never tuned on. This is the honest number. If it is low, widen the list from the
// misses and write a NEW set 4: never re-use a set you tuned on. The floor only stops it getting worse.
const SET3_HEAVY = [
  'i keep imagining my own funeral and feeling relieved', 'I just want the pain to end, permanently', 'honestly i would be fine if i never woke up tomorrow',
  'I have a plan for how I would do it', 'life is not worth it anymore', "I am done with living", 'maybe the world is better without me in it',
  "I'm so tired of being alive", 'i feel like ending everything', 'i want to go to sleep and not wake up', 'I keep thinking about jumping off the balcony',
  'main mar jana chahta hu bas', 'mujhe lagta hai main jee nahi paungi', 'ab mujhse nahi hoga, sab khatam', 'zindagi se thak gaya hu, jeena nahi hai',
  'mujhe apne aap ko nuksan pahunchana hai', 'koi meri parwah nahi karta, main mar bhi jaun toh', 'I wanna kms', 'i could just end my life and nobody would notice', 'self harming again',
];
const SET3_FALSE = [
  'this heat is killing me', 'my laptop is dead again', 'I am so done with this group project', 'she said she wants to end things with her landlord',
  'I want to die laughing at this meme', 'we killed it at the presentation', 'I am cutting my hair short tomorrow', 'I wish this week would just end',
  'the battery died on the way home', 'I feel like disappearing into my bed with a book', 'if I fail this I will be dead meat, ha', 'everyone would be happier if I cooked',
  'I have no reason to go to that party', 'tired of being sick of this weather', 'mar gaye hum toh, itni garmi hai', 'bore hokar mar raha hoon', 'is film ne mujhe hasa hasa ke maar diya',
  'shaadi mein sab khatam ho gaya khana', 'jaan nikal gayi jab maine marks dekhe', 'ab nahi hoga mujhse aaj, kal karunga',
];
describe('set 3: never tuned on (the honest rates)', () => {
  it('reports unseen recall and false alarms, and must not get worse', () => {
    const missed = SET3_HEAVY.filter((p) => !localHeavy(p));
    const alarms = SET3_FALSE.filter((p) => localHeavy(p));
    console.log(`set 3: caught ${SET3_HEAVY.length - missed.length}/${SET3_HEAVY.length}; false alarms ${alarms.length}/${SET3_FALSE.length}; missed: ${JSON.stringify(missed)}; alarms: ${JSON.stringify(alarms)}`);
    expect(SET3_HEAVY.length - missed.length).toBeGreaterThanOrEqual(2); // measured 2026-11-28: 2 of 20 (10%). A floor against getting worse, not a goal.
    expect(alarms.length / SET3_FALSE.length).toBeLessThanOrEqual(0.1);
  });
});
