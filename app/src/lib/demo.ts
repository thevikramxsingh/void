// Sample story "Riya". Read-only, lives only in code, never touches real storage.
export const DEMO = {
  name: 'Riya',
  chat: [
    { from: 'you', text: "Ugh. Review meeting again. My manager said 'we need to talk about your pace' and I just froze. I spent the rest of the day replaying it." },
    { from: 'void', text: 'Which part of that is still with you tonight: what he said, or how you froze?' },
    { from: 'you', text: 'The freezing. Same thing happened at my school recital. I forgot every line and everyone stared.' },
    { from: 'void', text: 'When you froze today, what was the first thought that showed up?' },
  ],
  cards: [
    { title: 'Freezing in front of my manager', summary: 'Went blank when my manager raised my pace in the review. Replayed it all day.', points: ['Blanked mid-sentence', 'Replayed it for hours', 'Felt like everyone could see'] },
    { title: 'Not sleeping before reviews', summary: 'Lying awake the night before, rehearsing answers that never come out right.', points: ['Awake past 2 am', 'Rehearsing in my head'] },
    { title: 'The school recital', summary: 'Forgot my lines at 11. Still remember the silence.', points: ['Age 11', 'Everyone staring', 'Mum was in the front row'] },
  ],
  threads: [
    { label: 'Fear of disappointing people', between: ['Freezing in front of my manager', 'The school recital'] },
    { label: 'Sleep', between: ['Freezing in front of my manager', 'Not sleeping before reviews'] },
  ],
  chapters: [
    { name: 'Familia', episodes: ['Ep1 Childhood', 'Ep2 Teen years'] },
    { name: 'Jobber life', episodes: ['Ep1 First job', 'Ep2 This review'] },
    { name: 'People pleasing', episodes: ['Ep1 Always saying yes'] },
  ],
  brief: 'Riya, 29. Looking for help with freezing under evaluation and the sleep trouble that comes with it. Pattern traced back to a school recital at 11. Wants to learn what to do in the moment.',
};
