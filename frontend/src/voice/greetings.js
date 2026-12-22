const replies = [
  "Yes, sir.", "At your service, sir.", "I'm here, sir.", "Go ahead, sir.",
  "I'm listening, sir.", "Ready, sir.", "What can I do for you, sir?",
  "You called, sir?", "How can I help, sir?", "All ears, sir.",
  "What do you need, sir?", "Standing by, sir.", "Right here, sir.",
  "What's on your mind, sir?", "Always ready, sir.", "Of course, sir.",
  "What shall we do, sir?", "Ready when you are, sir.", "Hello, sir.",
  "What’s next, sir?", "You have my attention, sir.", "Speak freely, sir.",
];

export function createGreetingPicker() {
  const recent = [];
  return (hour = new Date().getHours()) => {
    const period = hour < 5 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
    const timely = period === "night"
      ? ["Working late, sir?", "Still up, sir?"]
      : [`Good ${period}, sir.`, `${period}, sir.`];
    const available = [...replies, ...timely].filter(line => !recent.includes(line));
    const line = available[Math.floor(Math.random() * available.length)];
    recent.push(line);
    if (recent.length > 10) recent.shift();
    return line;
  };
}

const groups = {
  hi: [
    ["hi", "hi there", "hey", "hey there", "hey buddy", "yo", "hiya", "howdy", "hey man"],
    ["Hey, good to hear from you.", "Hi there, sir.", "Hey! How's it going?", "Hi, what are we up to?", "Hey there. What's new?", "Hi, sir. How can I help?"],
  ],
  hello: [
    ["hello", "hello there", "hello again", "greetings", "good day", "welcome back", "nice to see you", "long time no see"],
    ["Hello, sir. Lovely to hear from you.", "Welcome back, sir.", "Hello again. How have you been?", "Good to have you back.", "Hello there. What's on your mind?", "Well, hello, sir."],
  ],
  wellbeing: [
    ["how are you", "how are you doing", "how is it going", "how's it going", "what's up", "what is up", "how have you been", "how do you do", "how you doing"],
    ["Doing well, thanks. And you?", "I'm good, sir. How about you?", "All good here. How's your day going?", "Can't complain, sir.", "Quite well, thank you."],
  ],
  morning: [
    ["good morning", "morning", "morning sunshine", "rise and shine"],
    ["Good morning, sir. Sleep well?", "Morning! Ready for the day?", "Good morning. What's first on the list?", "Morning, sir. How about some coffee?", "Good morning. Lovely to hear from you."],
  ],
  afternoon: [
    ["good afternoon", "afternoon"],
    ["Good afternoon, sir.", "Afternoon. How's your day going?", "Good afternoon. What can I help with?", "Afternoon, sir. How was lunch?"],
  ],
  evening: [
    ["good evening", "evening"],
    ["Good evening, sir. How was your day?", "Evening, sir. Nice to hear from you.", "Good evening. Any plans for tonight?", "Evening! Time to unwind?", "Good evening, sir. What can I do for you?"],
  ],
  bye: [
    ["bye", "bye bye", "goodbye", "good bye", "farewell", "take care", "so long", "cheers", "i have to go", "i'm off", "have a nice day", "have a good day", "have a good evening"],
    ["Take care, sir.", "Goodbye, sir. Until next time.", "Bye for now.", "All the best, sir.", "Lovely talking to you. Take care.", "Cheers, sir."],
  ],
  later: [
    ["see you", "see ya", "see you later", "see you soon", "catch you later", "talk to you later", "talk to you soon", "until next time", "later", "bye for now"],
    ["See you soon, sir.", "Catch you later.", "Until next time, sir.", "Talk soon. Take care.", "I'll be here when you're back."],
  ],
  tomorrow: [
    ["see you tomorrow", "until tomorrow", "talk to you tomorrow"],
    ["See you tomorrow, sir.", "Until tomorrow, then.", "Tomorrow it is. Take care.", "Have a lovely evening. See you tomorrow."],
  ],
  night: [
    ["good night", "goodnight", "night", "night night", "sweet dreams", "sleep well", "i'm going to bed"],
    ["Good night, sir. Sleep well.", "Sweet dreams, sir.", "Night, sir. Get some rest.", "Sleep well. See you in the morning.", "Good night. Rest easy."],
  ],
};

const intents = new Map(Object.entries(groups).flatMap(([intent, [phrases]]) =>
  phrases.map(phrase => [phrase, intent])));
const farewells = new Set(["bye", "later", "tomorrow", "night"]);
export const socialPhrases = [...intents.keys()];
export const voiceLines = [...new Set([
  ...replies, "Working late, sir?", "Still up, sir?",
  ...["morning", "afternoon", "evening"].flatMap(period =>
    [`Good ${period}, sir.`, `${period}, sir.`]),
  ...Object.values(groups).flatMap(([, lines]) => lines),
  "Opening YouTube", "I could not open YouTube", "I can open YouTube",
])];

export function createConversation() {
  const recent = new Map();
  return text => {
    const phrase = text.replace(/\b(echo|eco|sir)\b/g, " ").replace(/\s+/g, " ").trim();
    const intent = intents.get(phrase) ?? intents.get(phrase.replace(/^(hi|hello|hey) /, ""));
    if (!intent) return null;
    const history = recent.get(intent) ?? [];
    const lines = groups[intent][1];
    const choices = lines.filter(line => !history.includes(line));
    const line = choices[Math.floor(Math.random() * choices.length)];
    recent.set(intent, [...history, line].slice(1 - lines.length));
    return { line, farewell: farewells.has(intent) };
  };
}
