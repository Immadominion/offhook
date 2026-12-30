// Listening for the moments a model tends to miss: goodbyes, "hang up", promises to pass something on, asking for a person, and selling.
const end = '[^a-z]*$', name = '(?:,? [a-z\'’]+)?';
const CLOSING = new RegExp(`\\b(?:good ?-?bye|bye(?:[- ]bye)?|good ?night|take care|(?:have|enjoy) (?:(?:a|an|your|the)(?: [a-z]+)?(?: rest of your)?) (?:day|night|evening|afternoon|morning|weekend|one|week))${name}${end}`, 'i');
const HANG_UP = /\b(?:hang(?:ing)? up|end (?:the|this) call|drop the call|cut (?:the|this) call|you can go now|stop talking to me)\b/i, NOT_YET = /\b(?:don['’]?t|do not|never|before (?:you|we|i)|why (?:did|do|would)|did you|will you|will it|if (?:you|i|it))\b[^.?!]*\b(?:hang|end|drop|cut)\b/i;
const PROMISE = /\b(?:i['’]?ll|i will|i['’]?ve|i have|let me|we['’]?ll)\b[^.?!]{0,40}\b(?:pass (?:that|it|this|your)|passed (?:that|it|this|your)|let (?:them|the team|him|her) know|tell (?:them|the team|him|her)|(?:taken|left|saved) (?:a|that|your|the) message|made a note|make a note|note that down|send (?:that|it|this|your message) (?:to|along|over))\b/i, OFFER = /\?\s*$|\b(?:if you['’]?d like|would you like|want me to|shall i|can i|should i)\b/i;
export const closing = (t = '') => CLOSING.test(t.trim());
export const wantsToGo = (t = '') => HANG_UP.test(t) && !NOT_YET.test(t);
export const promised = (t = '') => t.split(/(?<=[.!?])\s+/).some((x) => PROMISE.test(x) && !OFFER.test(x));
export const wantsPerson = (t = '') => /\b(?:person|human|someone (?:real|else|there)|real one|(?:speak|talk) (?:to|with)|put me through|owner|manager|boss|receptionist|representative|agent|not a (?:robot|machine|bot))\b/i.test(t);
export const selling = (t = '') => /\b(?:google (?:business |maps )?listings?|search (?:engine|ranking)s?|seo|business loans?|loan offers?|working capital|business funding|merchant services|lead generation|card processing)\b/i.test(t);
