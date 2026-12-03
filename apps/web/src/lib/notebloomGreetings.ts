/**
 * 100 unique welcome greetings written live by the pen onto NoteBloom's half-page intro.
 * No emojis are included; all messages address the active user cleanly by first name.
 */

type NoteBloomGreetingBuilder = (name: string) => string;

const TEMPLATES: readonly NoteBloomGreetingBuilder[] = [
  (n) => `Welcome to NoteBloom, ${n}. Open a fresh page and start shaping your ideas.`,
  (n) => `Glad you are here, ${n}. Ready to capture something memorable today?`,
  (n) => `Hello ${n}, your desk is set and your pen is inked for crisp notes.`,
  (n) => `Good to see you, ${n}. Every great notebook starts with a single line.`,
  (n) => `Welcome back, ${n}. Let us turn scattered thoughts into clear pages.`,
  (n) => `Ready when you are, ${n}. Speak or sketch your next big chapter.`,
  (n) => `Step right in, ${n}. Fresh paper and clean ink await your voice.`,
  (n) => `Hey ${n}, your study sanctuary is open and listening closely.`,
  (n) => `Welcome aboard, ${n}. Which subject are we building today?`,
  (n) => `Nice to see you again, ${n}. Let us write something worth keeping.`,
  (n) => `Hello there, ${n}. Your notebooks are lined up and waiting for you.`,
  (n) => `Good day, ${n}. May today bring sharp focus and effortless notes.`,
  (n) => `Welcome, ${n}. Turn spoken thoughts into neat study pages anytime.`,
  (n) => `Happy writing, ${n}. A calm mind makes the clearest notebook.`,
  (n) => `Great to have you, ${n}. Pick a notebook cover and dive straight in.`,
  (n) => `Welcome back to your desk, ${n}. Let us organize what matters most.`,
  (n) => `Hey ${n}, clean grid paper and fresh diagrams are one tap away.`,
  (n) => `Salute to your curiosity today, ${n}. Let us map out your notes.`,
  (n) => `Welcome in, ${n}. Speak naturally and watch every idea take form.`,
  (n) => `Good to have you back, ${n}. What lesson or topic leads today?`,
  (n) => `Ready to brainstorm, ${n}? Your ink flows at the speed of thought.`,
  (n) => `Hello ${n}, every page here is yours to color, sketch, and refine.`,
  (n) => `Welcome to your quiet corner, ${n}. Let us build notes that stick.`,
  (n) => `Hi ${n}, crisp cursive lines and clean diagrams are standing by.`,
  (n) => `Step into focus, ${n}. Today is a wonderful day to learn deeply.`,
  (n) => `Welcome, ${n}. Pick your favorite theme and make this book yours.`,
  (n) => `Always a pleasure, ${n}. Let us give your best ideas a proper home.`,
  (n) => `Greetings, ${n}. From quick reminders to full chapters, we have you covered.`,
  (n) => `Hey ${n}, grab a digital pen and let your thoughts run free.`,
  (n) => `Welcome back, ${n}. Ready to fill another A4 sheet with clarity?`,
  (n) => `Hello ${n}, nothing beats opening a neatly organized notebook.`,
  (n) => `Good to catch you here, ${n}. Let us craft notes you will love reviewing.`,
  (n) => `Welcome, ${n}. Speak a concept aloud and watch the diagram bloom.`,
  (n) => `Right on time, ${n}. Your personalized notebook shelf is ready.`,
  (n) => `Hi ${n}, quiet space, steady ink, and room for every big concept.`,
  (n) => `Welcome back, ${n}. Let us capture clarity one heading at a time.`,
  (n) => `Glad you dropped by, ${n}. New pages, fresh themes, zero clutter.`,
  (n) => `Hello ${n}, your voice-powered study desk is ready for action.`,
  (n) => `Welcome, ${n}. Take a breath, choose a book, and write with flow.`,
  (n) => `Hey ${n}, great notes turn complex topics into simple steps.`,
  (n) => `Welcome back, ${n}. Which cover catches your eye this session?`,
  (n) => `Good seeing you, ${n}. Let us leave blank pages wiser than we found them.`,
  (n) => `Hi ${n}, sketch freely, type smoothly, or speak hands-free.`,
  (n) => `Welcome to NoteBloom, ${n}. Your notes deserve both structure and style.`,
  (n) => `Hello ${n}, let us sketch connections and highlight the essentials.`,
  (n) => `Welcome back, ${n}. Small daily notes grow into lasting mastery.`,
  (n) => `Hey ${n}, fresh margins and steady ruling are ready for your ideas.`,
  (n) => `Good to see you, ${n}. Make room on the page for new discoveries.`,
  (n) => `Welcome, ${n}. Where should our pen start writing today?`,
  (n) => `Hi ${n}, whether studying or planning, your workspace is wide open.`,
  (n) => `Welcome back, ${n}. Bring your toughest topic and let us break it down.`,
  (n) => `Hello ${n}, clean typography meets effortless handwritten ink.`,
  (n) => `Glad you are back, ${n}. Your past chapters are safe and sound.`,
  (n) => `Welcome, ${n}. Let us pair crisp headings with visual diagrams.`,
  (n) => `Hey ${n}, a thoughtful page today saves hours tomorrow.`,
  (n) => `Welcome in, ${n}. Choose pastel calm or bold ink to match your mood.`,
  (n) => `Good morning, afternoon, or evening, ${n} — your desk never sleeps.`,
  (n) => `Hello ${n}, ready to turn voice memos into structured A4 study sheets?`,
  (n) => `Welcome, ${n}. Every diagram begins with a curious question.`,
  (n) => `Hi ${n}, your shelf keeps every subject neatly sorted and ready.`,
  (n) => `Welcome back, ${n}. Ink your best thoughts before they slip away.`,
  (n) => `Good to be writing with you again, ${n}. Let us begin smoothly.`,
  (n) => `Hello ${n}, crisp notebooks make even tough chapters feel lighter.`,
  (n) => `Welcome to your studio, ${n}. Dictate, draw, highlight, and export anytime.`,
  (n) => `Hey ${n}, ready to map out today's lectures and key takeaways?`,
  (n) => `Welcome, ${n}. Your voice guides the pen; the page remembers everything.`,
  (n) => `Hi ${n}, start a brand-new book or jump right back into page one.`,
  (n) => `Welcome back, ${n}. Let us organize your study shelf with care.`,
  (n) => `Hello ${n}, steady pens and open pages make ideas easier to see.`,
  (n) => `Glad to welcome you, ${n}. Make every margin count today.`,
  (n) => `Welcome, ${n}. Sharp highlights and clear summaries start right here.`,
  (n) => `Hey ${n}, bring your ideas aloud and watch them settle cleanly onto grid paper.`,
  (n) => `Welcome back, ${n}. Today looks like a great day to add a new notebook.`,
  (n) => `Hello ${n}, from biology sketches to quick checklists, we are ready.`,
  (n) => `Good to have you, ${n}. Let us keep every concept crystal clear.`,
  (n) => `Welcome in, ${n}. A calm page helps every good thought stand out.`,
  (n) => `Hi ${n}, tailor each notebook cover with the theme that inspires you.`,
  (n) => `Welcome back, ${n}. Your pen is ready at the very first heading.`,
  (n) => `Hello ${n}, speak freely — NoteBloom writes, formats, and stores for you.`,
  (n) => `Glad to see your name on this page, ${n}. Let us dive into great work.`,
  (n) => `Welcome, ${n}. Neat folders and clean A4 pages keep stress away.`,
  (n) => `Hey ${n}, ready to sketch, highlight, and export polished notes?`,
  (n) => `Welcome back, ${n}. Great clarity starts with writing things down.`,
  (n) => `Hello ${n}, turn fast spoken lectures into calm, readable chapters.`,
  (n) => `Good to see you, ${n}. Your personal notebook library is open.`,
  (n) => `Welcome, ${n}. Add diagrams, tables, and ink drawings whenever insight strikes.`,
  (n) => `Hi ${n}, no rush and no noise — just you and a clean sheet of paper.`,
  (n) => `Welcome back, ${n}. Pick up where you left off or craft something new.`,
  (n) => `Hello ${n}, let us color-code your key points and make them unforgettable.`,
  (n) => `Glad you opened NoteBloom, ${n}. What story or subject begins now?`,
  (n) => `Welcome, ${n}. Precision voice capture paired with full studio tools.`,
  (n) => `Hey ${n}, every note you keep builds a stronger library of your own.`,
  (n) => `Welcome back, ${n}. Slide into focus and enjoy smooth writing.`,
  (n) => `Hello ${n}, your creativity deserves an uncluttered A4 canvas.`,
  (n) => `Good day for great thinking, ${n}. Let us put your ideas on paper.`,
  (n) => `Welcome in, ${n}. Ready to make today's pages clean, colorful, and complete.`,
  (n) => `Hi ${n}, voice, ink, and diagrams work hand in hand right here.`,
  (n) => `Welcome back, ${n}. Your pen awaits at line one — what shall we write?`,
  (n) => `Hello ${n}, enjoy a fresh notebook page crafted just for your session.`,
  (n) => `Welcome to NoteBloom, ${n}. Step onto your shelf and create with ease.`,
];

export const NOTEBLOOM_GREETING_COUNT = TEMPLATES.length;

let lastPickedIndex = -1;

/**
 * Pick one of the 100 unique NoteBloom greetings personalized for `firstName`.
 * Rotates without repeating the immediately preceding greeting when `seed` is omitted.
 */
export function pickNoteBloomWelcomeGreeting(
  firstName?: string | null,
  seed?: number,
): { text: string; index: number } {
  const who = firstName?.trim() || "there";
  let idx: number;
  if (typeof seed === "number" && Number.isFinite(seed)) {
    idx = Math.abs(Math.floor(seed)) % TEMPLATES.length;
  } else {
    idx = Math.floor(Math.random() * TEMPLATES.length);
    if (idx === lastPickedIndex) {
      idx = (idx + 1 + Math.floor(Math.random() * 7)) % TEMPLATES.length;
    }
    lastPickedIndex = idx;
  }
  return {
    text: TEMPLATES[idx](who),
    index: idx,
  };
}
