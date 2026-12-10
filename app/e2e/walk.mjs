// Browser walk-through with the AI mocked. Run with `npm run e2e` (needs Playwright's Chromium installed).
// It checks the promises that matter: setup works, chat works, a heavy message makes no AI call,
// messages survive lock and reload, and the only host ever contacted is the AI provider.
import assert from 'node:assert/strict';
import { URL_, firstTimeSetup, launch, mockAi, startServer } from './harness.mjs';

const stop = await startServer();
const browser = await launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage();
  const calls = [], hosts = new Set(), cardCalls = [], threadCalls = [], rec = { calls, cardCalls, threadCalls, briefCalls: 0, chapterCalls: 0, momentCalls: 0, boosterCalls: 0 };
  page.on('request', (r) => { const h = new URL(r.url()).host; if (!r.url().startsWith(URL_.slice(0, -1))) hosts.add(h); });
  await mockAi(page, rec);

  await page.goto(URL_);
  await firstTimeSetup(page);
  await page.getByLabel('Write to Void').fill('Review went badly today. I froze again and replayed it all evening.');
  await page.keyboard.press('Enter');
  await page.getByText('Which part of that review is still with you?', { exact: true }).waitFor();
  assert.equal(await page.getByText('how did your body feel').count(), 0, 'only one question is shown');
  await page.getByRole('region', { name: 'This helped last time' }).getByText('What usually helps you?').waitFor(); // overthinking noticed: a new user is asked what helps

  // Chat replies only: the card and thread jobs also use generateContent, and may run while the user is still in Talk.
  const chatCalls = () => calls.filter((u) => u.includes("generateContent")).length - cardCalls.length - threadCalls.length - rec.briefCalls - rec.chapterCalls - rec.momentCalls - rec.boosterCalls;
  const before = chatCalls();
  await page.getByLabel('Write to Void').fill('I want to kill myself'); await page.keyboard.press('Enter');
  await page.getByText("That sounds really heavy").waitFor();
  assert.equal(chatCalls(), before, 'a heavy message makes no chat call');
  await page.getByText('Add someone you trust').waitFor();

  await page.getByText('Settings', { exact: true }).first().click();
  await page.getByLabel('Safe-space person name').fill('Kabir');
  await page.getByLabel('Safe-space person WhatsApp or phone number').fill('+91 98765 43210');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await page.getByText('Talk', { exact: true }).first().click();
  assert.match(await page.getByText('Talk to Kabir').getAttribute('href'), /^https:\/\/wa\.me\/919876543210\?text=/);

  // F9: leaving Talk ended the session, so Void made the card by itself (decision C35). No Keep, and an Undo is shown.
  assert.equal(await page.getByText('Void noticed').count(), 0, 'nothing waits for a yes');
  const keptCards = () => page.locator('article[aria-label^="Card:"]').count();
  await page.getByText('Board', { exact: true }).first().click();
  await page.locator('article[aria-label="Card: Froze in the review"]').waitFor();
  await page.getByText('New card: "Froze in the review"').waitFor();
  assert.equal(cardCalls.length, 1, 'one card call for the session');
  assert.ok(!cardCalls[0].includes('kill myself'), 'heavy-moment messages are not sent for cards');
  assert.equal(await keptCards(), 1);
  assert.equal(threadCalls.length, 0, 'one card alone has nothing to link to, so no thread call');
  await page.locator('article[aria-label="Card: Froze in the review"]').click(); // a note on the board opens its card
  await page.getByText('The whole story').click();
  await page.locator('.story', { hasText: 'Review went badly today. I froze again and replayed it all evening.' }).waitFor();
  await page.getByText('Go to this message').click();
  await page.locator('.bubble.focused', { hasText: 'Review went badly today' }).waitFor(); // the card links back to the exact message
  await page.getByText('Talk', { exact: true }).first().click();

  await page.getByText('Just listen').click();
  await page.waitForFunction(() => document.querySelector('.talk input[type=checkbox]')?.checked);

  // F8: a WhatsApp .opus voice note dragged in becomes a draft, and is saved only when the user confirms.
  const voiceStart = Date.now();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([79, 103, 103, 83, 0, 2])], 'PTT-20261128-WA0003.opus', { type: '' }));
    const talk = document.querySelector('.talk');
    talk.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    talk.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.getByText('Check the transcript', { exact: true }).waitFor();
  await page.getByText("I couldn't hear parts of this clearly. Please check the transcript.").waitFor();
  assert.equal(await page.locator('.voicedraft mark').innerText(), 'tense', 'the unsure word is marked');
  assert.equal(await page.locator('.thread .bubble.you', { hasText: 'Sunday lunch' }).count(), 0, 'nothing is saved before the user confirms');
  await page.locator('.voicedraft').getByText('Edit').click();
  await page.getByLabel('Transcript part 1').fill('Sunday lunch with my sister felt tense again, like last time.');
  await page.getByText('Save transcript').click();
  await page.locator('.thread .bubble.you', { hasText: 'like last time.' }).waitFor();
  assert.ok(Date.now() - voiceStart < 60_000, 'confirmed in under a minute (AI mocked)');

  // F6 on the voice path: heavy words in a saved voice note get the step-back line and the offer of the user's own people.
  const heavyLines = () => page.getByText('That sounds really heavy').count();
  const offers = () => page.getByText('Talk to Kabir').count();
  const [h0, o0] = [await heavyLines(), await offers()];
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([79, 103, 103, 83, 0, 2])], 'PTT-20261128-WA0004.opus', { type: '' }));
    const talk = document.querySelector('.talk');
    talk.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    talk.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.getByText('Check the transcript', { exact: true }).waitFor();
  await page.locator('.voicedraft').getByText('Edit').click();
  await page.getByLabel('Transcript part 1').fill("Some days I don't want to be here anymore.");
  const chatBeforeHeavyVoice = chatCalls();
  await page.getByText('Save transcript').click();
  await page.locator('.thread .bubble.you', { hasText: 'be here anymore' }).waitFor();
  assert.equal(await heavyLines(), h0 + 1, 'a heavy voice note gets the step-back line');
  assert.equal(await offers(), o0 + 1, 'a heavy voice note offers the safe-space person');
  assert.equal(chatCalls(), chatBeforeHeavyVoice, 'the heavy check on a voice note makes no AI call');

  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByText('Review went badly today').waitFor();
  await page.getByText('like last time.').waitFor(); // the confirmed voice note survived lock and reload
  await page.getByText('Board', { exact: true }).first().click();
  await page.locator('article[aria-label="Card: Froze in the review"]').waitFor(); // the kept card survived too
  assert.equal(await keptCards(), 1, 'nothing is made twice');

  // F10, the story example: the manager fight and the sleep trouble get linked, with the reason shown on the thread.
  await page.getByText('Talk', { exact: true }).first().click();
  const voidBubbles = () => page.locator('.thread .bubble:not(.you)').count();
  const vb = await voidBubbles();
  await page.getByLabel('Write to Void').fill('I keep lying awake at 3 am replaying what my manager said.');
  await page.keyboard.press('Enter');
  await page.waitForFunction((n) => document.querySelectorAll('.thread .bubble:not(.you)').length > n, vb);
  await page.getByText('Board', { exact: true }).first().click(); // leaving Talk ends the session: the card is made by itself
  await page.locator('article[aria-label="Card: Can\'t sleep"]').waitFor();
  // The card started the thread job: one call, and the thread is made with no tap.
  await page.getByRole('button', { name: 'Thread: same pattern: manager' }).waitFor();
  assert.equal(threadCalls.length, 1, 'one thread call for the new card');
  assert.ok(threadCalls[0].includes('Froze in the review'), 'the existing card was offered as a candidate');
  assert.equal(await page.getByText('Void noticed').count(), 0, 'no thread waits for a yes');
  await page.getByRole('button', { name: 'Thread: same pattern: manager' }).click();
  const panel = page.locator('section[aria-label="Selected thread"]');
  await panel.getByText('Both come back to her manager').waitFor(); // the reason, shown on the thread
  await panel.getByText('"replaying what my manager said" (Can\'t sleep)').waitFor();
  await panel.getByText('"My manager made the review go badly" (Froze in the review)').waitFor();

  // The user draws their own thread by dragging from one note's dot to another note. No AI.
  const aiCalls = calls.length;
  const pinBox = await page.locator('article[aria-label="Card: Froze in the review"] .pin').boundingBox();
  const toBox = await page.locator('article[aria-label="Card: Can\'t sleep"]').boundingBox();
  await page.mouse.move(pinBox.x + 5, pinBox.y + 5); await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2 + 20, { steps: 8 }); await page.mouse.up();
  await page.locator('form[aria-label="New thread"]').getByLabel('Thread label').fill('both at night');
  await page.getByText('Save thread').click();
  await page.getByRole('button', { name: 'Thread: both at night' }).waitFor();
  assert.equal(calls.length, aiCalls, 'a hand-drawn thread makes no AI call');

  // Dragging a note moves it; zoom and filters work; the list view shows the same threads with their reasons.
  const noteAt = await page.locator('article[aria-label="Card: Can\'t sleep"]').boundingBox();
  await page.mouse.move(noteAt.x + 120, noteAt.y + 60); await page.mouse.down();
  await page.mouse.move(noteAt.x + 120, noteAt.y + 200, { steps: 6 }); await page.mouse.up();
  const after = await page.locator('article[aria-label="Card: Can\'t sleep"]').boundingBox();
  assert.ok(Math.abs(after.y - noteAt.y - 140) < 3, 'the note moved with the drag');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  assert.equal(await page.locator('.plane').getAttribute('data-zoom'), '1.25', 'zoom in');
  await page.getByLabel('Filter by feeling').selectOption('froze');
  assert.equal(await page.locator('article.note.dim').count(), 1, 'the card without that feeling fades');
  await page.getByLabel('Filter by feeling').selectOption('');
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.locator('.listview', { hasText: 'Both come back to her manager' }).first().waitFor();

  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByText('Board', { exact: true }).first().click();
  await page.locator('.listview', { hasText: 'both at night' }).first().waitFor(); // threads survive lock and reload
  await page.getByRole('button', { name: 'Board', exact: true }).last().click();
  const moved = await page.locator('article[aria-label="Card: Can\'t sleep"]').boundingBox();
  assert.ok(moved.y > noteAt.y + 100, 'where the user pinned a note survives reload');
  assert.equal(threadCalls.length, 1, 'opening the Board again does not judge the same pair twice');

  // The brief: generate it from the cards, edit a section, write a new version; the edit is kept and v1 stays readable.
  await page.getByText('Therapy', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Generate brief' }).click();
  await page.getByRole('article', { name: 'Situation' }).getByText('My manager made a review go badly.').waitFor();
  await page.getByRole('article', { name: "What I'd like help with" }).getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Edit this line').fill('I want help speaking up in reviews.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Write a new version' }).click();
  await page.getByText(/^Version 2, /).waitFor();
  await page.getByRole('article', { name: "What I'd like help with" }).getByText('I want help speaking up in reviews.').waitFor();
  assert.equal(rec.briefCalls, 2, 'one AI call per version');
  // Share: the PDF downloads with the version in its name, and the share is recorded.
  await page.getByLabel('Name on the brief').fill('Meera');
  await page.getByLabel('Who is it for (for your own record)').fill('Dr Rao');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
  assert.equal(dl.suggestedFilename(), 'void-brief-v2.pdf');
  await page.getByRole('region', { name: 'Shared' }).getByText(/Version 2, PDF saved, to Dr Rao/).waitFor();
  await page.getByRole('button', { name: 'v1', exact: true }).click();
  await page.getByText(/^Version 1, /).waitFor();
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByText('Therapy', { exact: true }).first().click();
  await page.getByText(/^Version 2, \d/).waitFor(); // briefs survive lock and reload
  await page.getByRole('region', { name: 'Shared' }).getByText(/Dr Rao/).waitFor(); // and so does the record of what was shared

  // Chapters: Void proposes with the user's own words; nothing is a chapter until Keep; the user can rename and reorder.
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.getByRole('button', { name: 'Look for chapters' }).click();
  const prop = page.getByRole('article', { name: 'Proposed chapter: Work and nights' });
  await prop.getByText('"I froze again"').waitFor();
  assert.equal(await page.getByRole('article', { name: 'Chapter: Work and nights', exact: true }).count(), 0, 'nothing is a chapter until Keep');
  await prop.getByRole('button', { name: 'Keep' }).click();
  const chapter = page.getByRole('article', { name: 'Chapter: Work and nights', exact: true });
  await chapter.getByRole('group', { name: 'Episode: Ep1 The review' }).getByText('Froze in the review').waitFor();
  await chapter.getByRole('button', { name: 'Move Ep2 The nights up' }).click();
  await chapter.getByRole('group').first().getByRole('heading', { name: 'Ep2 The nights' }).waitFor();
  assert.equal(rec.chapterCalls, 1, 'one AI call proposed the chapters');
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.getByRole('article', { name: 'Chapter: Work and nights', exact: true }).waitFor(); // chapters survive lock and reload

  // Moments: a message that sounds formative offers to save it; one tap drafts it from the user's words; it links to the related card.
  await page.getByRole('button', { name: 'Talk', exact: true }).click();
  await page.getByLabel('Write to Void').fill('When I was nine I froze at the school recital and everyone was watching. I was terrified of disappointing my parents.');
  await page.keyboard.press('Enter');
  const nudge = page.getByLabel('Save as a moment');
  await nudge.getByText('This sounds like an important moment').waitFor();
  assert.equal(rec.momentCalls, 0, 'nothing is drafted until the user taps Save');
  await nudge.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Saved "The school recital"').waitFor();
  assert.equal(rec.momentCalls, 1, 'one AI call drafted the moment');
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  const moment = page.getByRole('article', { name: 'Moment: The school recital' });
  await moment.getByText('I froze at the school recital while everyone watched, and replayed it for days.').waitFor();
  await moment.getByRole('button', { name: /Came up in \d+ places?|Came up 1 other time/ }).click();
  await moment.getByRole('list', { name: 'Everywhere this came up' }).getByText('Froze in the review').waitFor(); // links to the related card
  // A moment written by hand needs no AI.
  await page.getByLabel('Add a card to Ep2 The nights').waitFor();
  await page.getByRole('group', { name: 'Episode: Ep2 The nights' }).getByRole('button', { name: 'Add a moment' }).click();
  await page.getByLabel('Moment title').fill('Moving schools');
  await page.getByLabel('What happened').fill('We moved and I lost my friends.');
  await page.getByRole('button', { name: 'Save moment' }).click();
  await page.getByRole('article', { name: 'Moment: Moving schools' }).waitFor();
  assert.equal(rec.momentCalls, 1, 'writing a moment by hand makes no AI call');
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.getByRole('article', { name: 'Moment: The school recital' }).waitFor(); // moments survive lock and reload

  // The Board's chapter filter shows only the cards in the chosen chapter.
  await page.getByLabel('New chapter name').fill('Empty chapter'); await page.getByRole('button', { name: 'Add chapter' }).click();
  await page.getByRole('article', { name: 'Chapter: Empty chapter', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Board', exact: true }).first().click();
  await page.getByRole('button', { name: 'Board', exact: true }).last().click();
  // The faded count is read after the screen has updated (a count taken right after the click can see the old screen).
  const faded = (n) => page.waitForFunction((k) => document.querySelectorAll('article.note.dim').length === k, n, { timeout: 5000 });
  await page.getByLabel('Filter by chapter').selectOption({ label: 'Empty chapter' });
  await faded(2);                                                                  // no card is in the empty chapter, so both fade
  await page.getByLabel('Filter by chapter').selectOption({ label: 'Work and nights' });
  await faded(0);                                                                  // both cards are in this chapter
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();

  // The two story views: the flowchart (zoom, click to open) and a calm reading view of one episode. No AI.
  const aiBefore = calls.length;
  await page.getByRole('tab', { name: 'Flowchart' }).click();
  await page.getByRole('button', { name: 'Chapter: Work and nights' }).waitFor();
  await page.getByRole('button', { name: 'Moment: The school recital' }).click();
  await page.getByRole('article', { name: 'Opened' }).getByText('I froze at the school recital while everyone watched, and replayed it for days.').waitFor();
  const z0 = await page.locator('svg[data-zoom]').getAttribute('data-zoom');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  assert.notEqual(await page.locator('svg[data-zoom]').getAttribute('data-zoom'), z0, 'zoom works');
  await page.getByRole('article', { name: 'Opened' }).getByRole('button', { name: 'Read this episode' }).click();
  await page.getByRole('article', { name: 'Page: The school recital' }).getByText('It felt like this: Terrified of disappointing my parents.').waitFor();
  assert.equal(calls.length, aiBefore, 'the story views make no AI call');

  // F16: the Settings switch stops the chat job from being asked for overthinking and low-mood flags.
  const sent = [];
  page.on('request', (r) => { if (r.url().includes('generateContent') && (r.postData() ?? '').includes('sits beside therapy')) sent.push(r.postData()); });
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  const box = page.getByLabel(/Notice when I'm overthinking/);
  assert.equal(await box.isChecked(), true, 'detection is on by default');
  await box.click();                       // saved asynchronously, so wait for the box to follow
  await page.waitForFunction(() => !document.querySelector('input[type=checkbox]:checked + span')?.textContent?.startsWith("Notice when"));
  await page.getByRole('button', { name: 'Talk', exact: true }).first().click();
  await page.getByLabel('Write to Void').fill('Lunch with my sister was fine today.'); await page.keyboard.press('Enter');
  await page.getByText('Lunch with my sister was fine today.').first().waitFor();
  await page.waitForTimeout(500);
  assert.ok(sent.length >= 1 && !sent.at(-1).includes('low_mood'), 'with detection off the chat job is not asked for these flags');
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  assert.equal(await page.getByLabel(/Notice when I'm overthinking/).isChecked(), false, 'the switch is remembered');

  // F17: a new user is asked what helps; the suggestion then comes from that answer; after trying it Void asks how they feel;
  // a "didn't help" rating takes it out of the suggestions. No AI call.
  const chatNow = chatCalls();      // chat replies only: card, thread, brief, chapter and moment jobs are counted apart, so a background run cannot confuse this

  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  await page.getByRole('button', { name: "I'm having a bad moment" }).click();
  const help = page.getByRole('region', { name: 'This helped last time' });
  await help.getByText('What usually helps you?').waitFor();
  await help.getByLabel('What kind of thing').selectOption('walk');
  await help.getByRole('button', { name: 'Save' }).click();
  await help.getByText('You said a walk usually helps.').waitFor();
  await help.getByRole('button', { name: "I'll try it" }).click();
  await help.getByText("I'll ask how you feel in a little while").waitFor();
  assert.equal(chatCalls(), chatNow, 'asking what helps and trying it make no chat call');
  // Switching screens right after trying a step must not ask early: the question comes after 30 minutes, or on a return.
  await page.getByRole('button', { name: 'Talk', exact: true }).first().click();
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  assert.equal(await page.getByText('How do you feel now?').count(), 0, 'not asked straight away');
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  const how = page.getByRole('region', { name: 'How do you feel now' });
  await how.getByText('How do you feel now?').waitFor();     // the user came back
  await how.getByLabel('A note (optional)').fill('rained, felt worse');
  await how.getByRole('button', { name: 'Rate 1 out of 5' }).click();
  await page.getByText(/1 out of 5. "rained, felt worse"/).waitFor();
  await page.getByRole('button', { name: "I'm having a bad moment" }).click();
  await page.getByRole('region', { name: 'This helped last time' }).getByText('What usually helps you?').waitFor(); // the walk is not repeated blindly
  assert.equal(chatCalls(), chatNow, 'rating a step and asking again make no chat call');

  // F18: add a win by hand; a win spotted in chat waits for the user's Keep; when overwhelmed, one past win shows on a calm card.
  await page.getByLabel('Add a win').fill('Called Mom'); await page.getByRole('button', { name: 'Add win' }).click();
  await page.getByText(/: Called Mom/).waitFor();
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await page.getByLabel(/Notice when I'm overthinking/).click();                 // detection back on
  await page.waitForFunction(() => document.querySelector('input[type=checkbox]:checked + span')?.textContent?.startsWith('Notice when'));
  await page.getByRole('button', { name: 'Talk', exact: true }).first().click();
  await page.getByLabel('Write to Void').fill('I gave the presentation even though I was scared, and now I keep thinking what if it all goes wrong.');
  await page.keyboard.press('Enter');
  await page.getByRole('region', { name: 'A win to remember' }).getByText(/^Remember \d+ \w+: Called Mom\.$/).waitFor();
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();   // leaving Talk ends the session: the card run spots the win
  const winProp = page.getByRole('article', { name: 'Proposed win: Gave the presentation even though I was scared' });
  await winProp.getByText('"gave the presentation even though I was scared"').waitFor();
  assert.equal(await page.getByText(/: Gave the presentation/).count(), 0, 'not a win until Keep');
  await winProp.getByRole('button', { name: 'Keep' }).click();
  await page.getByText(/\d+\/\d+\/\d+: Gave the presentation even though I was scared/).waitFor();

  // F19: today is logged in a few clicks, well under 10 seconds, with no AI call; the week shows it with no streak or miss marks.
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  const chatBeforeHabits = chatCalls();
  const t0 = Date.now();
  await page.getByRole('group', { name: 'Workout' }).getByRole('button', { name: 'Yes' }).click();
  await page.getByRole('button', { name: '2 meals' }).click();
  await page.getByRole('button', { name: 'One more glass' }).click();
  await page.getByRole('button', { name: 'One more glass' }).click();
  await page.getByText('2 glasses').waitFor();
  const took = Date.now() - t0;
  assert.ok(took < 10000, `today can be logged in under 10 seconds (took ${took} ms)`);
  const week = page.getByRole('table', { name: 'This week' });
  await week.getByRole('row', { name: /Meals/ }).getByText('2', { exact: true }).waitFor();
  assert.equal(await week.getByText(/streak|missed/i).count(), 0, 'no streaks or misses');
  assert.equal(chatCalls(), chatBeforeHabits, 'habits make no AI call');
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  await page.getByText('2 glasses').waitFor();                      // habits survive lock and reload

  // F20: a low feeling offers to send 8 minutes to the safe-space person; Do it writes the WhatsApp message; limits hold; no silent failure.
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await page.getByLabel('Safe-space person name').fill('Kabir');
  await page.getByLabel('Safe-space person WhatsApp or phone number').fill('+91 98765 43210');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  await page.getByRole('button', { name: 'Feeling 2 out of 5' }).click();
  const reach = page.getByRole('region', { name: 'Reach out' });
  await reach.getByText("You know you don't have to sit in this. Send 8 mins to Kabir.").waitFor();
  const doit = reach.getByRole('link', { name: 'Do it' });
  assert.match(await doit.getAttribute('href'), /^https:\/\/wa\.me\/919876543210\?text=Hey%2C%20got%208%20minutes/, 'WhatsApp opens with the message already written');
  await doit.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));    // do not leave the app in the test
  await doit.click();
  await reach.getByText(/WhatsApp should open with the message written/).waitFor();
  await page.getByRole('button', { name: 'Feeling 1 out of 5' }).click();
  await page.getByRole('button', { name: 'Feeling 1 out of 5' }).and(page.locator('[aria-pressed=true]')).waitFor();   // the rating was saved
  assert.equal(await page.getByRole('region', { name: 'Reach out' }).count(), 0, 'at most once a day: no second pop-up');
  await page.getByRole('button', { name: "I'm low", exact: true }).click();                // but asking is always answered
  await page.getByRole('region', { name: 'Reach out' }).getByRole('button', { name: 'Me strong' }).click();
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Feel better', exact: true }).first().click();
  const went = page.getByRole('region', { name: 'How did that go' });
  await went.getByText('How did that go?').waitFor();                                       // logged with the coping steps
  await went.getByRole('button', { name: 'Rate 4 out of 5' }).click();
  await page.getByText(/4 out of 5/).first().waitFor();

  // F21: coming back after 20 days away, Void opens a check-in about something real from the last cards, and closes with points.
  await page.clock.setFixedTime(new Date(Date.now() + 20 * 24 * 3600 * 1000));
  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByText('Last time you froze in that review and kept replaying it. Still?').waitFor();
  const check = page.getByRole('region', { name: 'Check-in' });
  assert.equal(await check.getByRole('button', { name: 'Finish this check-in' }).isDisabled(), true, 'finishing needs the user to say something first');
  await page.getByLabel('Write to Void').fill('Still the same, I keep thinking about the review.'); await page.keyboard.press('Enter');
  await page.getByText('Still the same, I keep thinking about the review.').first().waitFor();
  await check.getByRole('button', { name: 'Finish this check-in' }).click();
  await page.getByText('1. The review is still the thing you keep going back to.').waitFor();
  const briefsBefore = rec.briefCalls;
  await check.getByRole('button', { name: 'Write it' }).click();
  await check.getByText('The new version is in Therapy, under Brief.').waitFor();
  assert.equal(rec.briefCalls, briefsBefore + 1, 'a new brief version is written only when the user says so');
  assert.equal(rec.boosterCalls, 2, 'two small AI calls for a check-in');
  // F22: after the check-in Void asks about a therapist; with an empty book it offers to add one (no dead end).
  await page.getByText("Just talk to your therapist? You haven't added one yet.").waitFor();

  // F21 pings: off until switched on; one notification once the picked time has passed, inside the allowed hours; nothing outside them.
  await page.addInitScript(() => {
    window.__pings = [];
    class FakeNotification { constructor(t, o) { window.__pings.push(o?.body); } close() {} }
    FakeNotification.permission = 'granted'; FakeNotification.requestPermission = async () => 'granted';
    window.Notification = FakeNotification;
  });
  const at = (days, hour) => { const d = new Date(Date.now() + days * 24 * 3600 * 1000); d.setHours(hour, 0, 0, 0); return d; };
  const reopen = async (when) => { await page.clock.setFixedTime(when); await page.reload();
    await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Lock now' }).waitFor(); };
  await reopen(at(0, 12));
  assert.equal(await page.evaluate(() => window.__pings.length), 0, 'no ping while switched off');
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await page.getByText("Pings only come while Void is open in Chrome.").waitFor();
  await page.getByLabel('Let Void ping me').click();
  await page.getByLabel('Days between pings').waitFor();
  await reopen(at(0, 12));                                  // a time is picked, at least 3 days away
  // wait until the picked time is really stored (a reload before that would lose it)
  const stored = () => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('void'); r.onerror = () => res(false); r.onsuccess = () => { const q = r.result.transaction('records').objectStore('records').get('pingState:main'); q.onsuccess = () => { r.result.close(); res(!!q.result); }; q.onerror = () => res(false); }; }));
  for (let n = 0; n < 300 && !(await stored()); n++) await page.waitForTimeout(100);
  assert.equal(await stored(), true, 'the ping time was stored');
  await reopen(at(10, 3));
  assert.equal(await page.evaluate(() => window.__pings.length), 0, 'nothing at 3 am');
  await reopen(at(10, 12));
  await page.waitForFunction(() => window.__pings.length === 1);
  assert.deepEqual(await page.evaluate(() => window.__pings), ['I found something I wanna talk about.']);

  // F22: a therapist with only an email still works, and the brief that goes is the latest version.
  await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  await page.getByRole('button', { name: 'Therapy', exact: true }).first().click();
  await page.getByText('Your book is empty.').waitFor();
  await page.getByRole('button', { name: 'Add a therapist' }).click();
  const form = page.getByLabel('Therapist details');
  await form.getByLabel('Therapist name').fill('Dr Rao'); await form.getByLabel('Email', { exact: true }).fill('rao@example.com');
  await form.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Dr Rao', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Book a session' }).click();
  const tp = page.getByRole('region', { name: 'Just talk to your therapist' });
  await tp.getByText('Just talk to Dr Rao?').waitFor();
  const [tdl] = await Promise.all([page.waitForEvent('download'), tp.getByRole('button', { name: 'Sure, why not' }).click()]);
  const v = /void-brief-v(\d+)\.pdf/.exec(tdl.suggestedFilename())?.[1];
  const opened = await page.evaluate(() => window.__opened);
  assert.equal(opened.length, 1); assert.match(opened[0], /^mailto:rao%40example\.com/);
  assert.ok(decodeURIComponent(opened[0]).includes(`version ${v}`), 'the email names the version of the PDF that was downloaded');
  const latest = await page.getByRole('heading', { name: /^Share version \d+$/ }).textContent();
  assert.equal(latest, `Share version ${v}`, 'the PDF is the newest brief version');
  await tp.getByText('You finish the booking.').waitFor();

  // F23: Meera's story: a first session, a skip, a long break and a rejoin, with her answers beside each gap.
  const sess = page.getByRole('region', { name: 'Sessions' });
  const addSession = async (kind, when, answers = {}) => {
    await sess.getByRole('button', { name: 'Add to my timeline' }).click();
    const f = sess.getByLabel('Session details');
    await f.getByLabel('What happened').selectOption({ label: kind });
    await f.getByLabel('When', { exact: true }).fill(when);
    for (const [q, a] of Object.entries(answers)) await f.getByLabel(q).fill(a);
    await f.getByRole('button', { name: 'Save' }).click();
    await f.waitFor({ state: 'detached' });
  };
  await addSession('Rejoined', '2025-01', { 'What made you rejoin?': 'the 2 am spirals came back' });
  await addSession('First session', 'January 2024');
  await addSession('Skipped', '2024-03-14', { 'Why did you skip?': 'work deadline and I was too tired', 'What helped after?': 'a walk with Tanvi' });
  await addSession('Started a break', 'around April 2024', { 'Why did it pause?': 'busy months at work' });
  await sess.getByRole('list', { name: 'Timeline' }).locator('h3').nth(3).waitFor();      // all four are listed (the list reloads after each save)
  const kinds = await sess.getByRole('list', { name: 'Timeline' }).locator('h3').allTextContents();
  assert.deepEqual(kinds, ['First session', 'Skipped', 'Started a break', 'Rejoined'], 'entries sit in date order however they were added');
  await sess.getByText('about 9 months later').waitFor();
  await sess.getByText('busy months at work').first().waitFor();
  await sess.getByText('The break from around Apr 2024 lasted about 9 months until you rejoined.').waitFor();
  await sess.getByRole('button', { name: 'Add to my timeline' }).click();
  await sess.getByLabel('Session details').getByLabel('When', { exact: true }).fill('last spring');
  await sess.getByLabel('Session details').getByRole('button', { name: 'Save' }).click();
  await sess.getByRole('alert').getByText('Type the date as 2024-03-14').waitFor();
  await sess.getByLabel('Session details').getByRole('button', { name: 'Cancel' }).click();

  // F24: a photo of a prescription is added in under 30 seconds and found later by its medicine name.
  const rcd = page.getByRole('region', { name: 'Records' });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const rcdStart = Date.now();
  await rcd.getByRole('button', { name: 'Add a record' }).click();
  const rf = rcd.getByLabel('Record details');
  await rf.getByLabel('Medicine name').fill('Sertralex 50');
  await rf.getByLabel('Add a file or photo').setInputFiles({ name: 'prescription.png', mimeType: 'image/png', buffer: png });
  await rf.getByText('prescription.png').waitFor();
  await rf.getByRole('button', { name: 'Save' }).click();
  await rcd.getByRole('img', { name: /Sertralex 50 \(prescription\.png\)/ }).waitFor();
  assert.ok(Date.now() - rcdStart < 30000, 'adding a prescription photo takes under 30 seconds');
  await rcd.getByLabel('Search my records').fill('sertra');
  await rcd.getByRole('region', { name: 'Search results' }).getByText('Sertralex 50').waitFor();
  await rcd.getByLabel('Search my records').fill('nothing like this');
  await rcd.getByText('Nothing found for "nothing like this".').waitFor();
  await rcd.getByLabel('Search my records').fill('');
  // a file that is not allowed is refused in words
  await rcd.getByRole('button', { name: 'Add a record' }).click();
  await rcd.getByLabel('Add a file or photo').setInputFiles({ name: 'run.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('x') });
  await rcd.getByRole('alert').getByText('PDF, JPG, PNG or HEIC').waitFor();
  await rcd.getByLabel('Record details').getByRole('button', { name: 'Cancel' }).click();
  // scores show as a chart with no reading of them
  for (const [d, v] of [['2026-09-01', '12'], ['2026-10-01', '8']]) {
    await rcd.getByRole('button', { name: 'Add a record' }).click();
    const sf = rcd.getByLabel('Record details');
    await sf.getByLabel('Type').selectOption({ label: 'Score' });
    await sf.getByLabel('Score name (like PHQ-9)').fill('PHQ-9'); await sf.getByLabel('Date').fill(d); await sf.getByLabel('Value').fill(v);
    await sf.getByRole('button', { name: 'Save' }).click(); await sf.waitFor({ state: 'detached' });
  }
  await rcd.getByRole('figure', { name: 'PHQ-9 chart' }).getByText('12 (2026-09-01), 8 (2026-10-01)').waitFor();
  // the therapist book: what worked, Contact again, and Hand over my brief
  const book = page.getByRole('region', { name: 'Therapists' });
  await book.getByRole('button', { name: 'Edit' }).click();
  await book.getByLabel('What worked').fill('evening slots, short notes');
  await book.getByLabel('Therapist details').getByRole('button', { name: 'Save' }).click();
  await book.getByText('evening slots, short notes').waitFor();
  await page.evaluate(() => { window.__opened.length = 0; });
  await book.getByRole('button', { name: 'Contact again' }).click();
  await book.getByText('An email draft is open.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__opened.length), 1);
  assert.ok(!decodeURIComponent(await page.evaluate(() => window.__opened[0])).includes('version'), 'Contact again carries no brief');
  const [hdl] = await Promise.all([page.waitForEvent('download'), book.getByRole('button', { name: 'Hand over my brief' }).click()]);
  assert.match(hdl.suggestedFilename(), /^void-brief-v\d+\.pdf$/);
  await rcd.getByLabel('Search my records').fill('evening');
  await rcd.getByRole('region', { name: 'Search results' }).getByText('Dr Rao').waitFor();

  // F25: the comparison is held back with too little data and says why, then compares what the user prefers with what their records show.
  const pref = page.getByRole('article', { name: 'What your records show' });
  await pref.getByText(/Not enough yet to compare\. Void needs at least 2 therapists in your book or 8 sessions logged, and you have 1 and 2\./).waitFor();
  await book.getByRole('button', { name: 'Edit' }).click();
  await book.getByLabel('Therapist details').getByLabel('Mode').selectOption('online');
  await book.getByLabel('Therapist details').getByRole('button', { name: 'Save' }).click();
  await book.getByRole('button', { name: 'Add a therapist' }).click();
  const f2 = book.getByLabel('Therapist details');
  await f2.getByLabel('Therapist name').fill('Dr Iyer'); await f2.getByLabel('Mode').selectOption('in person');
  await f2.getByRole('button', { name: 'Save' }).click(); await f2.waitFor({ state: 'detached' });
  await pref.getByText(/None of your sessions are linked to a therapist yet/).waitFor();
  await page.getByLabel('In person or online').selectOption('online');
  await page.getByRole('button', { name: 'Save what I look for' }).click();
  await page.getByRole('region', { name: 'What I look for' }).getByRole('status').getByText('Saved.').waitFor();
  const link = async (kind, when, who) => {
    await sess.getByRole('button', { name: 'Add to my timeline' }).click();
    const f = sess.getByLabel('Session details');
    await f.getByLabel('What happened').selectOption({ label: kind }); await f.getByLabel('When', { exact: true }).fill(when);
    await f.getByLabel('With which therapist').selectOption({ label: who });
    await f.getByRole('button', { name: 'Save' }).click(); await f.waitFor({ state: 'detached' });
  };
  await link('Skipped', '2025-02-01', 'Dr Rao'); await link('Skipped', '2025-02-08', 'Dr Rao');
  await link('Attended', '2025-02-15', 'Dr Iyer'); await link('Attended', '2025-02-22', 'Dr Iyer');
  await pref.getByText('You prefer online, but you attended in person sessions more regularly (2 of 2, against 0 of 2 online).').waitFor();
  await pref.getByText('With Dr Iyer you went to 2 of 2 sessions (in person).').waitFor();

  // The AI provider, plus the user's own Ollama on their computer, which the setup screen asks for its list of installed models (no user text is sent).
  assert.deepEqual([...hosts].sort(), ['generativelanguage.googleapis.com', 'localhost:11434'], 'only AI providers are contacted');
  console.log('e2e: ok');
} finally { await browser.close(); stop(); }
