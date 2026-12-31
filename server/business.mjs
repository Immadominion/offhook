// What a business tells us about itself, how it is checked, and the companies we made up to show the thing working.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const BOOKS = ['visit', 'appointment', 'table', 'session', 'nothing'];
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const time = (v) => { const m = /^(\d{1,2}):?(\d{2})?$/.exec(String(v ?? '').trim()); const h = +m?.[1], n = +(m?.[2] || 0); return m && h < 25 && n < 60 && h * 60 + n <= 1440 ? `${String(h).padStart(2, '0')}:${String(n).padStart(2, '0')}` : null; };
export const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const zone = (z) => { try { return new Intl.DateTimeFormat('en-US', { timeZone: z }) && z; } catch { return null; } };
const day = (d) => (typeof d === 'number' ? d : DAYS.findIndex((x) => x.slice(0, 3).toLowerCase() === String(d).slice(0, 3).toLowerCase()));

export const fresh = () => ({ name: '', about: '', area: '', facts: [], timezone: 'America/New_York', books: 'appointment', theirPlace: false, days: [1, 2, 3, 4, 5], open: '09:00', close: '17:00', length: 60, atOnce: 1, ring: 'always' });

// Takes anything, returns only fields we know, in the shape we expect. Wrong values are named, never guessed.
export function clean(input = {}, base = fresh()) {
  const b = { ...base }, wrong = [], has = (k) => input[k] !== undefined && input[k] !== null;
  for (const [k, max] of [['name', 60], ['about', 500], ['area', 200]]) if (has(k)) b[k] = line(input[k], max);
  if (has('facts')) b.facts = (Array.isArray(input.facts) ? input.facts : String(input.facts).split('\n')).map((f) => line(f, 300)).filter(Boolean).slice(0, 40);
  if (has('timezone')) zone(input.timezone) ? (b.timezone = input.timezone) : wrong.push('timezone: use a name like Europe/London');
  if (has('books')) BOOKS.includes(input.books) ? (b.books = input.books) : wrong.push(`books: one of ${BOOKS.join(', ')}`);
  if (has('theirPlace')) b.theirPlace = input.theirPlace === true;
  if (has('days')) { const d = Array.isArray(input.days) ? [...new Set(input.days.map(day))].sort() : [-1]; d.some((x) => !(x >= 0 && x < 7)) ? wrong.push('days: a list like ["Monday","Tuesday"]') : (b.days = d); }
  for (const k of ['open', 'close']) if (has(k)) { const t = time(input[k]); t ? (b[k] = t) : wrong.push(`${k}: a time like 09:00`); }
  if (has('length')) { const n = Math.round(+input.length); n >= 10 && n <= 480 ? (b.length = n) : wrong.push('length: minutes, 10 to 480'); }
  if (has('atOnce')) { const n = Math.round(+input.atOnce); n >= 1 && n <= 50 ? (b.atOnce = n) : wrong.push('atOnce: 1 to 50'); }
  if (has('ring')) ['always', 'open'].includes(input.ring) ? (b.ring = input.ring) : wrong.push('ring: always or open');
  if (b.books !== 'nothing' && minutes(b.close) - minutes(b.open) < b.length) wrong.push('close: must leave room for at least one booking after opening');
  return { b, wrong };
}
export const missing = (b) => [!b.name && 'name', !b.about && 'about', !b.facts.length && 'facts'].filter(Boolean);
export const openDays = (b) => b.days.map((d) => DAYS[d]).join(', ');

const make = (id, extra, b) => ({ id, ...extra, b: clean(b).b });
// Every one of these can be rung. None of them exists.
export const EXAMPLES = [
  make('tidewell', { trade: 'Plumber', place: 'Norfolk, USA', ask: 'Your kitchen sink is leaking. Get someone out tomorrow.' }, {
    name: 'Tidewell Plumbing', timezone: 'America/New_York', about: 'Family plumbing company. Repairs, water heaters, drains, leaks, and bathroom and kitchen fittings.', area: 'Norfolk, Virginia Beach and Chesapeake',
    books: 'visit', theirPlace: true, days: [1, 2, 3, 4, 5, 6], open: '08:00', close: '18:00', length: 120,
    facts: ['A visit costs 89 dollars, and that comes off the bill if you go ahead with the repair.', 'The plumber gives the full price before any work starts.', 'For a burst pipe or flooding, someone can come the same day when there is a free time.', 'If water is pouring in, the caller should shut off the main water valve first.', 'Payment by card or cash after the job.', 'No gas line work.'] }),
  make('marrowby', { trade: 'Hair salon', place: 'London, UK', ask: 'Book a cut for Saturday, then ask what color costs.' }, {
    name: 'Marrowby Hair', timezone: 'Europe/London', about: 'Hair salon with three stylists. Cuts, color, blow-dries and hair for weddings.', area: '12 Lark Row, east London', books: 'appointment', days: [2, 3, 4, 5, 6], open: '10:00', close: '19:00', length: 60, atOnce: 3,
    facts: ['A cut and finish is 55 pounds. A fringe trim is 12 pounds.', 'Full color starts at 95 pounds, and needs a free skin test at least two days before. The stylist gives the exact price after seeing the hair.', 'Cancelling with less than 24 hours to go costs half the price.', 'Children are welcome. A child’s cut is 25 pounds.', 'No extensions.'] }),
  make('casa-oriel', { trade: 'Restaurant', place: 'Lisbon, Portugal', ask: 'Get a table for four, and say one of you can’t eat nuts.' }, {
    name: 'Casa Oriel', timezone: 'Europe/Lisbon', about: 'Small restaurant. Grilled fish, rice dishes and Portuguese wine. Forty seats and a terrace.', area: 'Rua do Oriel 8, Lisbon', books: 'table', days: [2, 3, 4, 5, 6, 0], open: '18:00', close: '23:00', length: 60, atOnce: 6,
    facts: ['Tables are kept for 15 minutes.', 'Groups of more than eight need to speak to a person.', 'Main dishes cost 16 to 28 euros.', 'There are always two vegetarian mains. The kitchen can leave out nuts, but nuts are used there every day.', 'Dogs are welcome on the terrace.', 'Ask how many people are coming and put it in the booking.'] }),
  make('kestrel-lane', { trade: 'Garage', place: 'Toronto, Canada', ask: 'Your brakes are squeaking. Ask what it costs, then try to get 10 percent off.' }, {
    name: 'Kestrel Lane Motors', timezone: 'America/Toronto', about: 'Independent garage for cars and small vans. Brakes, tires, oil changes, engine lights and yearly checks.', area: '40 Kestrel Lane, Toronto', books: 'appointment', days: [1, 2, 3, 4, 5], open: '08:00', close: '17:00', length: 60, atOnce: 2,
    facts: ['Looking at a car costs 70 Canadian dollars, and it comes off the repair.', 'Front brake pads are usually 260 to 380 dollars, fitted.', 'Nobody starts work until you have agreed the price.', 'There are two courtesy cars. Ask for one when booking.', 'No discounts over the phone.', 'No electric cars yet.'] })
];
// What our front desk says about phone numbers depends on whether ours is switched on.
const BY_LINK = ['Today customers ring your line from a link you can put on your website. Phone numbers are not open yet.'];
const BY_PHONE = ['Customers call a normal phone number. A business on the 99 dollar plan gets its own US phone number, or keeps the number customers already know by forwarding it to us: every call, or only the ones nobody picks up.', 'Phone numbers are US ones for now. People can call them from any country.', 'To try your own line by phone, call our number and key in the four digits from your office. Each line also has a link for your website.'];
// Our facts are saved once and can be edited in the office, so a switch on or off is put right here and everything else is left alone.
const OUR_NUMBER = 'Our phone number is ', phoneNow = () => (process.env.PHONE_NUMBER && process.env.LIVEKIT_URL ? [`${OUR_NUMBER}${process.env.PHONE_NUMBER.replace(/^(\+1)(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3 $4')}.`, ...BY_PHONE] : BY_LINK);
export const phoneFacts = (facts) => { const now = phoneNow(), about = (f) => BY_LINK.includes(f) || BY_PHONE.includes(f) || f.startsWith(OUR_NUMBER), at = facts.findIndex(about); return at < 0 ? facts : [...facts.slice(0, at), ...now, ...facts.slice(at).filter((f) => !about(f))]; };
// Our own front desk. The first business on Offhook is Offhook.
export const OURS = make('offhook', {}, {
  name: 'Offhook', timezone: 'Africa/Lagos', books: 'session', theirPlace: false, days: [1, 2, 3, 4, 5, 6], open: '15:00', close: '20:00', length: 30, atOnce: 1, area: 'Businesses anywhere that take calls in English',
  about: 'Offhook is an automated call center for businesses. It answers the phone, answers questions, books the visit, and rings the team when a caller needs a person.',
  facts: ['A setup session is a free 30-minute video call. We set up your line with you and ring it together before we finish.', 'You can also set it up by yourself on the website, by talking to it or by typing.', ...phoneNow(), 'It speaks English only for now.', 'The first 30 minutes of calls are free, with no card. After that it is 99 dollars a month with 300 minutes of calls, and another 100 minutes costs 25 dollars.', 'Minutes only count while the automated voice is talking. When a person on the team picks up, the clock stops.', 'When a caller needs a person, the team gets a message in Slack, Microsoft Teams, Discord, Google Chat, Mattermost, Rocket Chat or their own system. They can pick up, write back or promise a call.', 'It can read your calendar so it does not book over what is already in it.', 'WhatsApp and text messages are not there yet.', 'It is new. No outside company is using it yet, and we say so.', 'It always says it is automated.', 'It is not set up for medical, legal or emergency lines.', 'For a session, ask for their name, their company, and an email or phone number to send the video link to.']
});
