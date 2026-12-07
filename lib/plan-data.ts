import type { DayDraft } from "./plan";

export const FUEL = {
  rest: "No session fuel. Eat the rest-day plate, protein at each meal, and be done early enough to sleep.",
  load: "Carb load. Familiar foods only: rice, bread, potatoes, fruit, yoghurt, honey, dates. Salt your meals. No new products and no gels.",
  easy: "Under an hour: water, or one date if you woke hungry. Breakfast after. No gel.",
  easyLong:
    "If the run passes 60 minutes: one date, or a teaspoon of honey with a pinch of salt, around 40 minutes. Water. No gel.",
  threshold:
    "A small breakfast 60–75 minutes before, or two dates if you feel flat. Water during the reps. No gel. Eat the training plate after.",
  long: "Two dates in the 15 minutes before you start, then one date or a honey sachet with a pinch of salt every 30–35 minutes. Salt in the bottle if you sweat early. No gels.",
  race: "The fuel you rehearsed. Two dates 15 minutes before the 06:30 start, then a date or honey with salt about every 5 km. Sip at the stations. No gels.",
  ride: "Water. If you pass 75 minutes, one date or honey with a pinch of salt around 45 minutes. No gel.",
  gym: "Nothing during the session. Protein-forward breakfast after 06:00. Carbs at lunch and dinner.",
  rehearsalShort:
    "Two dates before the 06:30 start. Water on the run. One date with a pinch of salt only if you are out past 70 minutes. No gel.",
};

const CHEST = `Legs first, then the press. Leave 2 reps in reserve. About 50 minutes.

1. Goblet squat — 3×8
2. Romanian deadlift, light — 3×8
3. Dumbbell bench press — 3×8
4. Incline dumbbell press — 3×10
5. Cable fly or push-up — 2×12
6. Triceps pushdown — 3×12
7. Overhead triceps extension — 2×12
8. Dead bug — 3×8 each side
9. Plank — 3×40 s
10. Calf raise — 3×12

Stop a set if a leg gets sloppy. Monday's run matters more than the last rep.`;

const BACK = `Legs first, then the pull. Leave 2 reps in reserve. About 50 minutes.

1. Split squat — 3×8 each leg
2. Back extension or light hip hinge — 3×10
3. Lat pulldown or assisted pull-up — 3×8
4. Seated row — 3×10
5. Single-arm row — 3×10 each side
6. Face pull — 2×15
7. Dumbbell curl — 3×10
8. Hammer curl — 2×12
9. Side plank — 3×30 s each side
10. Calf raise — 3×12`;

const CHEST_TAPER = `Shorter session, about 40 minutes. Two sets, not three. Legs are bodyweight only.

1. Bodyweight split squat — 2×8 each leg
2. Dumbbell bench press — 2×8
3. Incline dumbbell press — 2×10
4. Cable fly or push-up — 2×12
5. Triceps pushdown — 2×12
6. Dead bug — 2×8 each side
7. Plank — 2×30 s`;

const BACK_TAPER = `Shorter session, about 40 minutes. Two easy sets.

1. Bodyweight split squat — 2×6 each leg
2. Lat pulldown — 2×8
3. Seated row — 2×10
4. Single-arm row — 2×10 each side
5. Face pull — 2×15
6. Dumbbell curl — 2×10
7. Side plank — 2×25 s each side`;

const GYM_RACE = `Upper body only. Two sets. No squats, no deadlifts, no lunges. Out in 35 minutes.

1. Lat pulldown — 2×8
2. Dumbbell bench press — 2×8
3. Seated row — 2×10
4. Face pull — 2×15
5. Easy plank — 2×30 s

The legs are for Sunday. Do not test them today.`;

function rest(detail: string, load = false): DayDraft {
  return {
    sessionType: "rest",
    title: load ? "Rest · carb load" : "Rest",
    detail,
    dayType: load ? "load" : "rest",
    fuelling: load ? FUEL.load : FUEL.rest,
    startTime: "",
  };
}

function easy(km: number, detail: string): DayDraft {
  return {
    sessionType: "easy_run",
    title: `Easy run · ${km} km`,
    detail,
    km,
    targetHr: "< 148 bpm",
    durationMin: Math.round(km * 8),
    dayType: "train",
    fuelling: km >= 8 ? FUEL.easyLong : FUEL.easy,
  };
}

function gym(
  which: "chest" | "back" | "chest-taper" | "back-taper" | "race",
  detail?: string,
): DayDraft {
  const map = {
    chest: { sessionType: "gym_chest" as const, title: "Gym · Chest & triceps", text: CHEST, durationMin: 50 },
    back: { sessionType: "gym_back" as const, title: "Gym · Back & biceps", text: BACK, durationMin: 50 },
    "chest-taper": {
      sessionType: "gym_chest" as const,
      title: "Gym · Chest & triceps, lighter",
      text: CHEST_TAPER,
      durationMin: 40,
    },
    "back-taper": {
      sessionType: "gym_back" as const,
      title: "Gym · Back & biceps, lighter",
      text: BACK_TAPER,
      durationMin: 40,
    },
    race: { sessionType: "gym_light" as const, title: "Gym · upper body only", text: GYM_RACE, durationMin: 35 },
  };
  const item = map[which];
  return {
    sessionType: item.sessionType,
    title: item.title,
    detail: detail ? `${detail}\n\n${item.text}` : item.text,
    durationMin: item.durationMin,
    dayType: "train",
    fuelling: FUEL.gym,
    targetHr: null,
  };
}

function ride(minutes: number, detail: string): DayDraft {
  return {
    sessionType: "ride",
    title: `Easy ride · ${minutes} min`,
    detail,
    durationMin: minutes,
    targetHr: "< 148 bpm",
    dayType: "ride",
    fuelling: FUEL.ride,
  };
}

function longRun(km: number, detail: string, startTime = "06:00"): DayDraft {
  return {
    sessionType: "long_run",
    title: `Long run · ${km} km`,
    detail,
    km,
    targetHr: "< 148 bpm",
    durationMin: Math.round(km * 8),
    startTime,
    dayType: "long",
    fuelling: FUEL.long,
  };
}

export const WEEK_THEMES = [
  "Settle the week",
  "Add a little",
  "First threshold",
  "Longer Monday",
  "Peak volume",
  "Race pace",
  "Taper",
  "Race week",
] as const;

export const WEEK_DRAFTS: DayDraft[][] = [
  [
    longRun(
      12,
      "First long run. Keep the whole thing under 148 bpm, including the last two kilometres. Practice the date-and-honey rhythm even though you may only need one feed.",
    ),
    easy(
      6,
      "First easy run of the block. Even effort on the flat. If heart rate climbs and stays there, walk a minute and start again. This is aerobic base, not a test.",
    ),
    gym("chest"),
    easy(
      5,
      "Short and unforced. Finish with 4 × 20 second strides, walking back to a full recovery. Smooth, not a sprint. Heart rate under 148 outside the strides.",
    ),
    gym("back"),
    ride(
      70,
      "Easy spin, heart rate under 148. Dubai morning, done before the heat. Stay seated on any rise. Nose breathing is a good sign you are in the right place.",
    ),
    rest(
      "Full rest. A walk after dinner is fine. No gym and no jog to keep a streak. Sleep is the session.",
    ),
  ],
  [
    longRun(
      13,
      "Build one kilometre on last Monday. Heart rate under 148. Take the first feed by 40 minutes even if you feel fine — the habit is the point.",
    ),
    easy(
      7,
      "One kilometre more than last Tuesday, same heart-rate cap. Start slower than you think. The pace should feel like you could talk in full sentences.",
    ),
    gym("chest"),
    easy(
      6,
      "Easy throughout, then 4 × 20 second strides with a full walk-back. If the legs are heavy from yesterday's squats, keep the strides short.",
    ),
    gym("back"),
    ride(
      75,
      "Five minutes longer than last week. Still easy, still under 148. This is time on the bike, not a workout.",
    ),
    rest("Full rest. If Sunday feels rusty, that is the point of the day. Walk if you want air, then stop."),
  ],
  [
    longRun(
      14,
      "Easy long run, under 148. Fuel on the clock, not by feel. If a kilometre feels sharp, walk it and continue — do not turn this into a tempo.",
    ),
    easy(
      8,
      "Longest easy run so far. Stay under 148 the whole way. If the sun is already up and HR drifts, shorten the stride before you slow the watch by walking.",
    ),
    gym("chest", "Keep the leg sets honest but do not grind. Thursday is the first threshold session."),
    {
      sessionType: "threshold",
      title: "Threshold · 3 × 6 min",
      detail:
        "15 min easy, then 3 × 6 min at 165–169 bpm with 3 min easy jog between. 10 min easy to finish. The reps are controlled, not a sprint. Heart rate under 148 outside the work.",
      km: 7,
      targetHr: "165–169 bpm on the reps",
      durationMin: 49,
      dayType: "train",
      fuelling: FUEL.threshold,
    },
    gym("back"),
    ride(80, "Easy 80 minutes, heart rate under 148. No town-line sprints on the way home."),
    rest("Full rest. Threshold is on Thursday. Arrive at it with a quiet Sunday."),
  ],
  [
    longRun(
      16,
      "Longest run of the month. Under 148 bpm. Dates and honey with salt every 30–35 minutes, starting before you feel like you need it. Walk the drink if you have to swallow.",
    ),
    easy(8, "Same easy 8 km as last Tuesday. Boring is correct. Heart rate under 148."),
    gym("chest"),
    {
      sessionType: "threshold",
      title: "Threshold · 4 × 6 min",
      detail:
        "Christmas Eve morning. 15 min easy, then 4 × 6 min at 165–169 bpm with 2.5 min easy jog between. 10 min easy to finish. One more rep than last week, not a faster one.",
      km: 8,
      targetHr: "165–169 bpm on the reps",
      durationMin: 57,
      dayType: "train",
      fuelling: FUEL.threshold,
    },
    gym(
      "back",
      "Christmas morning. Same session if the gym is open. If it is shut, do the rows and hinges at home with a band or a backpack and keep the leg sets.",
    ),
    ride(85, "Easy 85 minutes. Heart rate under 148. Boxing Day spin, not a race against traffic."),
    rest("Full rest. The week holds a longer Monday and Christmas morning gym. Protect the sleep."),
  ],
  [
    longRun(
      18,
      "The longest run of the block. Heart rate under 148 from the first step. Full race fuel: dates and honey with salt. If you fade, you fade easy — do not chase the last kilometre. Finish able to walk the stairs.",
    ),
    easy(8, "Easy 8 km, under 148. Nothing clever. The week spends its money on Thursday and Monday."),
    gym("chest", "Leg sets stay in the plan, but leave 3 reps in reserve. Monday is 18 km."),
    {
      sessionType: "threshold",
      title: "Threshold · 3 × 8 min",
      detail:
        "New Year's Eve morning. 15 min easy, then 3 × 8 min at 165–169 bpm with 3 min easy jog between. 10 min easy. Longer reps, same heart rate. Do not start the year by sprinting the last one.",
      km: 8,
      targetHr: "165–169 bpm on the reps",
      durationMin: 55,
      dayType: "train",
      fuelling: FUEL.threshold,
    },
    gym("back", "New Year's morning. Same session, home for breakfast. No extra sets because the calendar turned."),
    ride(
      70,
      "Shorter than last week on purpose. Easy, under 148, and done. Monday is the longest run of the plan.",
    ),
    rest("Full rest between Christmas and the biggest Monday of the block."),
  ],
  [
    {
      sessionType: "rehearsal",
      title: "Rehearsal long run · 16 km",
      detail:
        "Start at 06:30, the race clock. Wear the kit you will race in. Fuel with dates and honey plus salt, no gels. Run easy under 148, and if the legs are honest from 10 km, run the last 6 km at 6:50–6:55. If they are heavy, stay easy. A rehearsal that finishes healthy beats one that impresses nobody.",
      km: 16,
      targetHr: "< 148 bpm, last 6 km at 6:50–6:55 if honest",
      durationMin: 125,
      startTime: "06:30",
      dayType: "long",
      fuelling: FUEL.long,
    },
    easy(6, "Short easy run, under 148. Shake yesterday's 18 km out. Stop if anything is sharp rather than heavy."),
    gym("chest", "Maintenance. Two or three sets is enough. Do not add a finisher."),
    {
      sessionType: "goal_pace",
      title: "Goal pace · 5 km",
      detail:
        "2 km easy, 5 km at 6:50–6:55/km, 1 km easy. This is the pace for 24 January. If heart rate is still climbing past 169 at the end of the 5 km, you went out too quick — note it, and do not force the last kilometre.",
      km: 8,
      targetHr: "6:50–6:55/km · work up to 169 bpm",
      durationMin: 58,
      dayType: "train",
      fuelling: FUEL.threshold,
    },
    gym("back", "Light pulls. Leave the legs alone if Thursday's pace is still in them."),
    ride(60, "Very easy 60 minutes, under 148. This ride exists so Saturday still has a shape. It does not exist to tire you."),
    rest("Full rest. The quality this week is pace, not more kilometres."),
  ],
  [
    {
      sessionType: "rehearsal",
      title: "Routine rehearsal · 10 km",
      detail:
        "Start at 06:30 and rehearse the race morning, not the race. Alarm, dates, salt, shoes, out the door. Run easy. Put 3 km at 6:50–6:55 in the middle, then easy home. Notice what you forgot. Fix it this week, not on the start line.",
      km: 10,
      targetHr: "easy, with 3 km at 6:50–6:55",
      durationMin: 78,
      startTime: "06:30",
      dayType: "train",
      fuelling: FUEL.rehearsalShort,
    },
    easy(6, "Easy 6 km, under 148. Legs should feel a little lighter than last week. If they don't, that is information, not a reason to push."),
    gym("chest-taper"),
    easy(
      5,
      "Easy 5 km under 148, then 4 × 1 min at goal pace (6:50–6:55) with a full easy jog back. The minutes should click, not strain.",
    ),
    gym("back-taper"),
    ride(45, "Spin 45 minutes, very easy, under 148. Stretch after. No hills for the sake of them."),
    rest("Taper starts. Full rest. The fitness is already there. Do not add a secret run."),
  ],
  [
    rest("Race week. Full rest. The work is done."),
    {
      sessionType: "goal_pace",
      title: "Sharpener · 8 km",
      detail:
        "3 km easy warm-up, 3 km at goal pace (about 6:52/km, HR up to about 160), 2 km easy cool-down. Dates or honey with salt; no gels. This is a sharpener, not a test. If the legs are heavy, stay easy and skip the goal-pace kilometres.",
      km: 8,
      targetHr: "3 km at 6:52/km, HR up to ~160; easy otherwise",
      durationMin: 61,
      dayType: "train",
      fuelling: "Dates or honey with a pinch of salt. Water. No gels.",
    },
    gym("race"),
    {
      sessionType: "shakeout",
      title: "Shakeout · 3 km",
      detail:
        "06:30 start, so the clock feels normal. 3 km very easy, under 148, then 3 strides of about 15 seconds. Stop while you still want another kilometre. This opens the lungs. It is not a fitness check.",
      km: 3,
      targetHr: "< 148 bpm",
      durationMin: 26,
      startTime: "06:30",
      dayType: "train",
      fuelling: FUEL.easy,
    },
    rest(
      "Rest. Carb load starts today. Familiar food only. Protein a notch lower. Lay the kit out tonight: shoes, bib, singlet, the small bag of dates, honey sachets, salt. Charge the watch.",
      true,
    ),
    rest(
      "Rest. No ride. Second carb-load day. Keep fibre lower at dinner so Sunday morning is quiet. A 15 minute walk only if you are restless. Pin the bib. Sleep.",
      true,
    ),
    {
      sessionType: "race",
      title: "Burj2Burj · 21.1 km",
      detail:
        "Coca-Cola Arena, City Walk to Sunset Beach. Sub 2:30 batch, 06:30 start, 3 hour cut-off. First 3 km held back of goal pace — let the wave go. Settle at 6:50–6:55/km. Heart rate under 169 until the last 3 km; you can spend it once Sunset Beach is in sight. Walk a drink station if you need to swallow. You trained for this pace.",
      km: 21.1,
      targetHr: "6:50–6:55/km · stay under 169 until the last 3 km",
      durationMin: 146,
      startTime: "06:30",
      dayType: "long",
      fuelling: FUEL.race,
    },
  ],
];
