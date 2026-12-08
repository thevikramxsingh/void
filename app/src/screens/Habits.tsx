// Habit tracker (F19): a quiet row for today (one click each) and a week view with no streaks and no red.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { addWater, habitEvents, logToday, MAX_MEALS, setMeals, setWorkout, getDay, weekEnding, type HabitDay, type HabitWeekDay } from '../lib/habits';

export function HabitsSection({ vault }: { vault: Vault }) {
  const [today, setToday] = useState<HabitDay | null>(null);
  const [week, setWeek] = useState<HabitWeekDay[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([getDay(vault), weekEnding(vault)]).then(([t, w]) => { if (live) { setToday(t); setWeek(w); } });
    load();
    habitEvents.addEventListener('change', load);
    return () => { live = false; habitEvents.removeEventListener('change', load); };
  }, [vault]);
  if (!today) return null;
  const now = new Date();
  return (
    <section className="stack" aria-label="Habits">
      <h2>Today</h2>
      <div className="stack habit-row">
        <div className="row" role="group" aria-label="Workout">
          <span className="habit-name">Workout</span>
          <button aria-pressed={today.workout === true} onClick={() => void (today.workout === true ? logToday(vault, now, { workout: null, workoutNote: undefined }) : setWorkout(vault, now, true))}>Yes</button>
          <button aria-pressed={today.workout === false} onClick={() => void (today.workout === false ? logToday(vault, now, { workout: null }) : setWorkout(vault, now, false))}>No</button>
        </div>
        <div className="row" role="group" aria-label="Meals">
          <span className="habit-name">Meals</span>
          {Array.from({ length: MAX_MEALS + 1 }, (_, n) => <button key={n} aria-pressed={today.food === n} aria-label={`${n} ${n === 1 ? 'meal' : 'meals'}`} onClick={() => void setMeals(vault, now, n)}>{n}</button>)}
        </div>
        <div className="row" role="group" aria-label="Water">
          <span className="habit-name">Water</span>
          <button aria-label="One more glass" onClick={() => void addWater(vault, now, 1)}>+</button>
          <span aria-live="polite">{today.water} {today.water === 1 ? 'glass' : 'glasses'}</span>
          {today.water > 0 && <button className="link small" aria-label="One less glass" onClick={() => void addWater(vault, now, -1)}>−</button>}
        </div>
      </div>
      <h2>This week</h2>
      <table className="week small" aria-label="This week">
        <thead><tr><th scope="col"></th>{week.map((d) => <th key={d.date} scope="col">{new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Workout</th>{week.map((d) => <td key={d.date}>{d.workout === null ? '·' : d.workout ? 'Yes' : 'No'}</td>)}</tr>
          <tr><th scope="row">Meals</th>{week.map((d) => <td key={d.date}>{d.food === null ? '·' : d.food}</td>)}</tr>
          <tr><th scope="row">Water</th>{week.map((d) => <td key={d.date}>{d.water === 0 ? '·' : d.water}</td>)}</tr>
        </tbody>
      </table>
    </section>
  );
}
