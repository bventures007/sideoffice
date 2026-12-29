/** The timetable's colours for team members, as classes Tailwind can see; a member's place in the team picks one. */
export const CAL_TONES = ["bg-cal-1", "bg-cal-2", "bg-cal-3", "bg-cal-4", "bg-cal-5", "bg-cal-6"] as const;
/** An entry nobody in the team is named for. */
export const CAL_NONE = "bg-mute";
export const calTone = (index: number) => (index < 0 ? CAL_NONE : CAL_TONES[index % CAL_TONES.length]);
/** The same colours as a light wash, for the dates of a calendar: a date reads as a date, not as work, at a glance. */
export const CAL_TINTS = ["bg-cal-1/15", "bg-cal-2/15", "bg-cal-3/15", "bg-cal-4/15", "bg-cal-5/15", "bg-cal-6/15"] as const;
