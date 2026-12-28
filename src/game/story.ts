/**
 * Chapter 4 — The House: story, districts, rulers, missions, colony characters and endings.
 *
 * Layout (1 unit = 10 cm), taken from the house cross-section reference:
 *
 *      x = -32 ................ x = 9 | x = 10 ................ x = 72
 *   z = -148  +-------- BEDROOM -----+---- ATTIC --------+   (top floor, night)
 *   z = -84   +-------- LIVING ------+---- STUDY --------+   (middle floor)
 *   z = -22   +-------- CELLAR ------+---- KITCHEN ------+   (ground floor)
 *   z = 24    +------------------------------------------+
 */
export interface District {
  id: string;
  name: string;
  sub: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  colour: string;
  ruler: string;
  puzzle: string;
  mission: string;
  hint: string;
}
export const DISTRICTS: District[] = [
  {
    id: 'cellar', name: 'The Cellar', sub: 'Old stone, rust and a warm furnace',
    x0: -32, x1: 9, z0: -22, z1: 24, colour: '#c98a58',
    ruler: 'Bram the Scarred', puzzle: 'Align three rusted valve wheels to open the old water gate',
    mission: 'Find the colony behind the boiler and speak to Elder Pip',
    hint: 'The cellar is home. Bram guards the warm pipes.',
  },
  {
    id: 'kitchen', name: 'The Kitchen', sub: 'Tiles, crumbs and a dangerous stove',
    x0: 10, x1: 72, z0: -22, z1: 24, colour: '#9ec9a8',
    ruler: 'Mina Crumbwright', puzzle: 'Slide three spice jars onto their matching rings to unlock the pantry',
    mission: 'Climb to the kitchen worktop and challenge Mina',
    hint: 'Mina hoards the pantry. The jars are on the shelf above the worktop.',
  },
  {
    id: 'living', name: 'The Living Room', sub: 'Rugs, sofa forts and the human’s chair',
    x0: -32, x1: 9, z0: -84, z1: -22, colour: '#c9b48a',
    ruler: 'Duke Whisker', puzzle: 'Rotate the three dials on the mantel clock to 2 · 0 · 2',
    mission: 'Cross the rug and confront Duke Whisker beneath the sofa',
    hint: 'Duke Whisker rules the rug. The wall clock holds the combination.',
  },
  {
    id: 'study', name: 'The Study', sub: 'Books, letters and a locked desk',
    x0: 10, x1: 72, z0: -84, z1: -22, colour: '#8a7a5a',
    ruler: 'Professor Quill', puzzle: 'Light the three candles in the order of the book titles',
    mission: 'Solve the desk puzzle and defeat Professor Quill',
    hint: 'Quill knows about the human. The answers are in his notes.',
  },
  {
    id: 'bedroom', name: 'The Bedroom', sub: 'Soft blankets and the cat’s cushion',
    x0: -32, x1: 9, z0: -148, z1: -84, colour: '#7a8ec9',
    ruler: 'Duchess Mochi', puzzle: 'Press three silver buttons under the bed into the lit sockets',
    mission: 'Sneak past the sleeping cat and face Duchess Mochi',
    hint: 'The cat sleeps on the cushion. Don’t wake her.',
  },
  {
    id: 'attic', name: 'The Attic', sub: 'Dust, trunks and the old crown',
    x0: 10, x1: 72, z0: -148, z1: -84, colour: '#b08a5a',
    ruler: 'King Nutmeg', puzzle: 'Place three brass gears in their matching sockets',
    mission: 'Climb the rafters and take the crown from King Nutmeg',
    hint: 'Nutmeg has ruled the attic for a hundred winters.',
  },
];

export interface Ruler {
  id: string;
  district: string;
  name: string;
  title: string;
  hp: number;
  x: number;
  y: number;
  z: number;
  quote: string;
  defeat: string;
  crown: string;
}
export const RULERS: Ruler[] = [
  { id: 'bram', district: 'cellar', name: 'Bram the Scarred', title: 'Warden of the Pipes', hp: 8, x: 4, y: 0, z: -6, quote: 'Nobody leaves the cellar without my say-so, wheel or no wheel.', defeat: 'Bram lowers his head. "You roll like you belong to the whole house. Go on."', crown: 'Rusty Pipe Sigil' },
  { id: 'mina', district: 'kitchen', name: 'Mina Crumbwright', title: 'Keeper of the Pantry', hp: 10, x: 54, y: 8.5, z: -14, quote: 'Those crumbs are mine. Every last one.', defeat: 'Mina dusts off her whiskers. "Take the pantry key. I’m tired of guarding crumbs."', crown: 'Pantry Key' },
  { id: 'duke', district: 'living', name: 'Duke Whisker', title: 'Lord of the Rug', hp: 12, x: -10, y: 0, z: -56, quote: 'A wheel? On MY rug? How delightfully vulgar.', defeat: 'The Duke bows stiffly. "The rug is yours, little upstart."', crown: 'Velvet Cushion Seal' },
  { id: 'quill', district: 'study', name: 'Professor Quill', title: 'Reader of the Human', hp: 14, x: 40, y: 7.9, z: -58, quote: 'You think the human doesn’t notice you? I have read every note she writes.', defeat: 'Quill closes his notebook. "Her affection is real. Prove it, and perhaps… she’ll keep you."', crown: 'Ink-stained Ledger' },
  { id: 'mochi', district: 'bedroom', name: 'Duchess Mochi', title: 'Queen of the Blanket', hp: 16, x: -16, y: 11.3, z: -126, quote: 'Careful, little one. The cat wakes when the floorboards complain.', defeat: 'Mochi purrs. "The blanket is soft enough for both of us. Mind the cat."', crown: 'Silver Bell' },
  { id: 'nutmeg', district: 'attic', name: 'King Nutmeg', title: 'The Last King of the House', hp: 20, x: 40, y: 0, z: -122.5, quote: 'Six districts. Six crowns. Only one mouse ever took them all — and she never came back.', defeat: 'Nutmeg sets down the crown. "Then the house is yours. Now choose what you will become."', crown: 'The Acorn Crown' },
];

export interface Mission {
  id: string;
  district: string;
  title: string;
  desc: string;
  rewardAffection: number;
  rewardCheese: number;
}
export const MISSIONS: Mission[] = [
  { id: 'colony', district: 'cellar', title: 'Find the Colony', desc: 'Follow Tansy through the gap behind the boiler and meet Elder Pip', rewardAffection: 0, rewardCheese: 0 },
  { id: 'crumbs', district: 'cellar', title: 'A Meal for the Colony', desc: 'Carry 6 cheese crumbs back to Elder Pip at the colony table', rewardAffection: 1, rewardCheese: 3 },
  { id: 'light', district: 'cellar', title: 'The Flickering Lamp', desc: 'Turn the three valve wheels on the manifold to restore the colony’s lamp', rewardAffection: 1, rewardCheese: 2 },
  { id: 'jar', district: 'kitchen', title: 'Jar Juggling', desc: 'Slide the three spice jars onto their matching rings', rewardAffection: 1, rewardCheese: 3 },
  { id: 'clock', district: 'living', title: 'The Human’s Secret', desc: 'Read the letter by the fireplace and set the mantel dials to 2 · 0 · 2', rewardAffection: 2, rewardCheese: 3 },
  { id: 'candles', district: 'study', title: 'What the Human Wrote', desc: 'Light the study candles in the order of the three book titles', rewardAffection: 2, rewardCheese: 3 },
  { id: 'buttons', district: 'bedroom', title: 'Quiet as a Whisper', desc: 'Press the three buttons beneath the bed without waking the cat', rewardAffection: 2, rewardCheese: 4 },
  { id: 'gears', district: 'attic', title: 'The Clockwork Trunk', desc: 'Fit the three brass gears into their matching sockets', rewardAffection: 2, rewardCheese: 4 },
  { id: 'heart', district: 'study', title: 'A Small Kindness', desc: 'Leave a shiny button on the human’s desk while she sleeps', rewardAffection: 2, rewardCheese: 0 },
];

export interface AffectionStep {
  at: number;
  text: string;
}
export const AFFECTION_STEPS: AffectionStep[] = [
  { at: 3, text: 'The human pauses… and leaves a crumb on the floor. Was that for you?' },
  { at: 6, text: 'A saucer of milk appears near the skirting board. She knows you’re here.' },
  { at: 9, text: 'She whispers, "Hello, little one," when she thinks you’re asleep.' },
  { at: 12, text: 'A tiny cardboard house with a soft towel appears beside the boiler. She’s waiting for you.' },
];

export interface Ending {
  id: string;
  title: string;
  subtitle: string;
  text: string;
  colour: string;
}
export const ENDINGS: Record<string, Ending> = {
  pet: {
    id: 'pet', title: 'A Very Small Friend', subtitle: 'Ending 1 of 5 · The Good Ending',
    text: 'She sets a soft blanket in a shoebox by the warm radiator. "You’re not a pest," she says. "You’re family." Every evening she leaves a tiny wedge of cheese, and every night you curl up on her sleeve while she reads. The whole house is yours — and so is her heart.',
    colour: '#fff1d6',
  },
  human: {
    id: 'human', title: 'Too Clever by Half', subtitle: 'Ending 2 of 5 · The Cruel Ending',
    text: 'She found the crumbs, the opened jars, the crowns lined up along the skirting. Her face goes cold. The trap is quick and merciful, and the house goes quiet again. Some mice, she decides, are simply too much mouse for one home.',
    colour: '#e8dfd8',
  },
  cat: {
    id: 'cat', title: 'A Very Round Mouse', subtitle: 'Ending 3 of 5 · The Cat Ending',
    text: 'Too many cakes, too many crumbs, too many lazy afternoons. You can still fit through the mouse hole, but only just. The cat is waiting by the booster, purring, and for once you are far too slow to roll away.',
    colour: '#f4e3dc',
  },
  king: {
    id: 'king', title: 'The Smallest King', subtitle: 'Ending 4 of 5 · The Conquest Ending',
    text: 'Six crowns, six districts, and not a single ruler left to challenge you. You wear the Acorn Crown on your wheel as you patrol the skirting boards. The human never sees you, the cat never catches you, and the colony calls you King. It is a lonely sort of glory.',
    colour: '#e6e2f4',
  },
  colony: {
    id: 'colony', title: 'One of the Colony', subtitle: 'Ending 5 of 5 · The Quiet Ending',
    text: 'You leave the crowns in the attic and roll back down to the boiler. Elder Pip makes room by the warm pipe. There are songs about the human upstairs, and stories about a mouse who saw the whole house and chose to come home. Some conquests are better left unclaimed.',
    colour: '#e5f0e0',
  },
};

/**
 * The four chapters, in story order. Shared by the game and the HUD so the whole
 * journey (basement → kitchen → garden → house) reads as one continuous story.
 */
export interface ChapterDef {
  n: number;
  id: string;
  title: string;
  sub: string;
  /** key into Hud.card */
  card: string;
  /** one line for the title screen */
  blurb: string;
  /** how the next chapter begins, from this one */
  handover: string;
}
export const CHAPTERS: ChapterDef[] = [
  {
    n: 1, id: 'basement', title: 'The Basement', sub: 'Wake up in the dark', card: 'basement',
    blurb: 'A mouse wakes under a bare bulb with no wheel and no way out but up.',
    handover: 'Out through the crack in the skirting board, into the kitchen.',
  },
  {
    n: 2, id: 'kitchen', title: 'The Kitchen', sub: 'Parkour to the open window', card: 'kitchen',
    blurb: 'A kitchen the size of a country, and one open window.',
    handover: 'Through the window and down into the wet grass.',
  },
  {
    n: 3, id: 'garden', title: 'The Garden', sub: 'Battles, a toad, freedom', card: 'garden',
    blurb: 'Three golden acorns, three battles, and a gate that leads back inside.',
    handover: 'Back through the kitchen door — into the whole house.',
  },
  {
    n: 4, id: 'house', title: 'The Whole House', sub: 'Colony, rulers, five endings', card: 'house',
    blurb: 'Six districts, six rulers, a colony behind the boiler, and a woman who leaves crumbs out.',
    handover: 'The story ends here — five ways.',
  },
];

/** Shown once the whole journey is closed, after any house ending. */
export const FINALE = {
  title: 'The Whole House',
  text:
    'It began in a basement with a wheel and a bare bulb, and it ends in a house with six rulers, a colony behind the boiler, a cat on a cushion and a woman who leaves crumbs out on purpose. ' +
    'Kitchen, garden, cellar, attic — every room in this story has been yours, if only for a night.',
  coda: 'Thank you for riding along.',
};

export const COLONY = [
  { id: 'pip', name: 'Elder Pip', role: 'Leader of the colony', line: 'You have the look of a traveller. The house has six rulers, and none of them are kind.' },
  { id: 'tansy', name: 'Tansy', role: 'Scout', line: 'I saw a mouse with a cheese wheel by the window! Come on, I’ll show you the way in.' },
  { id: 'bramble', name: 'Bramble', role: 'Keeper of the larder', line: 'Bring me crumbs and I’ll keep your wheel greased. Don’t let the cat smell you.' },
  { id: 'olive', name: 'Olive', role: 'Elder of the old tunnel', line: 'The human isn’t cruel. She’s just lonely. Prove you’re more than a pest and she might surprise you.' },
];

/** The Acorn Crown is the finale trigger: every option becomes available here. */
export const FINALE_AFFECTION = 12;
export const FINALE_CROWNS = 6;
export const CRUMBS_FOR_PIP = 6;
