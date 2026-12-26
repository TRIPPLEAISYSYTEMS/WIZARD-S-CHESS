export type ChessPieceType = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export type DialogueMood = 'fear' | 'beg' | 'taunt' | 'cheer';
export type GeminiVoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export interface PieceVoiceProfile {
  title: string;
  geminiVoice: GeminiVoiceName;
  blackGeminiVoice: GeminiVoiceName;
  whiteStyle: string;
  blackStyle: string;
  voiceMatchHints: string[];
  pitch: number;
  rate: number;
  timberHz: number;
  characterLabel: string;
}

export interface PiecePhraseBank {
  fearTargeted: string[];
  begAndScream: string[];
  tauntEnemy: string[];
  cheerAlly: string[];
}

export const PIECE_VOICE_PROFILES: Record<ChessPieceType, PieceVoiceProfile> = {
  pawn: {
    title: 'Pawn',
    geminiVoice: 'Puck',
    blackGeminiVoice: 'Puck',
    whiteStyle: 'Young, scrappy foot-soldier grit with snappy urgency and underdog bravado',
    blackStyle: 'Gritty, street-smart obsidian vanguard soldier, tense and defiant',
    voiceMatchHints: ['male', 'david', 'mark', 'alex', 'fred', 'us english'],
    pitch: 1.24,
    rate: 1.12,
    timberHz: 1450,
    characterLabel: 'Scrappy Grit',
  },
  knight: {
    title: 'Knight',
    geminiVoice: 'Puck',
    blackGeminiVoice: 'Fenrir',
    whiteStyle: 'Quick, theatrical armored cavalier cadence, dashing and sharp-tongued',
    blackStyle: 'Swaggering, theatrical dark cavalry lancer with reckless bravado',
    voiceMatchHints: ['uk english male', 'daniel', 'arthur', 'oliver', 'ryan', 'guy'],
    pitch: 0.96,
    rate: 1.10,
    timberHz: 1180,
    characterLabel: 'Theatrical Cavalier',
  },
  bishop: {
    title: 'Bishop',
    geminiVoice: 'Zephyr',
    blackGeminiVoice: 'Zephyr',
    whiteStyle: 'Measured liturgical echo, calm solemn cathedral cleric with resonant diction',
    blackStyle: 'Measured ominous dark-abbey zealot, hushed liturgical echo and prophecy',
    voiceMatchHints: ['samantha', 'karen', 'moira', 'serena', 'uk', 'natural'],
    pitch: 1.01,
    rate: 0.89,
    timberHz: 1320,
    characterLabel: 'Liturgical Echo',
  },
  rook: {
    title: 'Rook',
    geminiVoice: 'Fenrir',
    blackGeminiVoice: 'Fenrir',
    whiteStyle: 'Heavy, gravelly stone cadence, booming fortress warden with crushing weight',
    blackStyle: 'Colossal basalt siege-tower with slow gravelly rumble',
    voiceMatchHints: ['george', 'grandpa', 'rishi', 'aaron', 'male', 'bass'],
    pitch: 0.66,
    rate: 0.82,
    timberHz: 740,
    characterLabel: 'Gravelly Stone',
  },
  queen: {
    title: 'Queen',
    geminiVoice: 'Kore',
    blackGeminiVoice: 'Kore',
    whiteStyle: 'Commanding, luminous alto-mezzo sovereign with fierce royal poise',
    blackStyle: 'Commanding, razor-sharp obsidian empress alto with aristocratic authority',
    voiceMatchHints: ['female', 'uk english female', 'victoria', 'kate', 'zira', 'aria'],
    pitch: 1.08,
    rate: 0.96,
    timberHz: 1620,
    characterLabel: 'Commanding Alto',
  },
  king: {
    title: 'King',
    geminiVoice: 'Charon',
    blackGeminiVoice: 'Charon',
    whiteStyle: 'Deep noble monarch baritone with subtle cathedral reverb and grave authority',
    blackStyle: 'Deep iron-crowned warlord baritone with dark reverberant majesty',
    voiceMatchHints: ['uk english male', 'daniel', 'christopher', 'roger', 'baritone', 'male'],
    pitch: 0.61,
    rate: 0.84,
    timberHz: 840,
    characterLabel: 'Deep Baritone',
  },
};

export const PIECE_PHRASES: Record<ChessPieceType, PiecePhraseBank> = {
  pawn: {
    fearTargeted: [
      'Wait—why is it staring right at me?!',
      'I am only a Pawn! Pick someone else!',
      'My stone knees are shaking... stay back!',
      'Someone guard my square—please!',
      'Not me! Do not march this way!',
      'Hold steady, shield... I feel its gaze!',
    ],
    begAndScream: [
      'Nooo! Please, I beg you—spare me!',
      'Aaaah! Do not shatter me to dust!',
      'Mercy! Lower your blade—I yield!',
      'Wait, please! Have pity on a humble Pawn!',
      'Help! Somebody block this strike—aaagh!',
      'No! Not the sword—nooo, have mercy!',
      'Please let me retreat! I surrender!',
      'Aaaah! My shield is cracking—nooo!',
    ],
    tauntEnemy: [
      'Eat granite, coward!',
      'Front line coming through—down you go!',
      'One short step, one giant fall for you!',
      'Beg all you like—your square is mine!',
      'Time to sweep you off the altar!',
      'Should have stayed out of my diagonal!',
      'Say goodbye to your pedestal!',
    ],
    cheerAlly: [
      'Yeah! Smash them to pebbles!',
      'What a strike! Keep pushing the line!',
      'That is how our vanguard fights!',
      'Haha! Nothing left but stone dust!',
      'Knock them flat, comrade! Bravo!',
      'Another enemy broken—for our side!',
      'Righteous blow! Press the attack!',
    ],
  },
  knight: {
    fearTargeted: [
      'Easy, steed... why are we in its sights?',
      'Even a bold Knight knows when danger looms!',
      'Stay back, fiend! Keep off my flank!',
      'Wait—we can settle this without bloodshed!',
      'Hold ground, charger... do not bolt now!',
      'An ambush on this square?! Not like this!',
    ],
    begAndScream: [
      'Nooo! Spare my charger—have mercy!',
      'Aaaagh! Stay your blade—I yield my lance!',
      'Mercy! Do not cut us down—please!',
      'Wait—no! Not in front of the whole court!',
      'Stop! Let my steed flee—nooo!',
      'Please! Even a Knight begs for quarter!',
      'Aaaagh! My armor cannot take that blow!',
      'Nooo! Do not shatter us—spare me!',
    ],
    tauntEnemy: [
      'Trampled beneath iron hooves!',
      'Nowhere to hide from a knightly charge!',
      'You call that a guard? Watch it shatter!',
      'Outflanked, cornered, and finished!',
      'My lance claims this square by right!',
      'Vaulted straight into your doom!',
      'Ride hard, strike true—goodnight!',
    ],
    cheerAlly: [
      'Bravo! A magnificent charge!',
      'Clean strike! Ride them into rubble!',
      'To glory! Look at those stone shards fly!',
      'Fearless blow, comrade! Well struck!',
      'Ha! What a glorious takedown!',
      'Sound the horns—another foe has fallen!',
      'Onward to victory, champion!',
    ],
  },
  bishop: {
    fearTargeted: [
      'Heaven shield me... a shadow falls on my tile!',
      'The dark omens spoke of this very hour!',
      'Do not strike a servant of the cathedral!',
      'Stay back—this square is consecrated ground!',
      'Have grace! My prayers are not yet finished!',
      'Let this cup pass from me... stay back!',
    ],
    begAndScream: [
      'Mercy! Spare your humble priest—aaah!',
      'Nooo! Forgive me—stay that wicked strike!',
      'Heavens save me—do not crush me to dust!',
      'Please! I yield my staff—have mercy!',
      'No! Not inside the sanctum—aaagh!',
      'Stop! I beg forgiveness—let me live!',
      'Aaaah! Do not shatter these sacred stones!',
      'Mercy, merciful spirit—nooo!',
    ],
    tauntEnemy: [
      'By ancient decree, return to gravel!',
      'Your diagonal sin ends on this tile!',
      'Confess your defeat to the falling dust!',
      'The cathedral passes judgment upon you!',
      'No prayer can save your pedestal now!',
      'Across the marble, doom arrives swiftly!',
      'Kneel before the sanctum wrath!',
    ],
    cheerAlly: [
      'Bless that strike! Righteous victory!',
      'The cathedral favors our bold vanguard!',
      'So falls the adversary! Well struck!',
      'A sacred blow—nothing remains!',
      'Glory echoes from the rose window!',
      'Praise the blade! Advance without fear!',
      'Light triumphs upon the obsidian altar!',
    ],
  },
  rook: {
    fearTargeted: [
      'My mortar trembles beneath that cold stare...',
      'Man the battlements—why am I shaking?!',
      'Wait! No siege here—spare these walls!',
      'Even fortress stone can crack under pressure!',
      'Stand down, assailant! Leave this tower!',
      'Reinforcements! My bastion is exposed!',
    ],
    begAndScream: [
      'Nooo! Do not bring my tower down—please!',
      'Aaaagh! My walls are splitting—mercy!',
      'Spare the bastion! Halt your strike!',
      'No! I will crumble to rubble—please stop!',
      'Help! The fortress falls—nooo!',
      'Wait! Hold your blow—show pity!',
      'Aaaagh! My stone foundation gives way!',
      'Mercy! Leave these ramparts unbroken!',
    ],
    tauntEnemy: [
      'Out of my lane—the siege arrives!',
      'Crushed beneath heavy fortress stone!',
      'Nothing survives a full tower charge!',
      'Tear down their rank! Crumble!',
      'Stand before a moving citadel and break!',
      'Granite meets fragile pride—brace yourself!',
      'My battlements roll straight over you!',
    ],
    cheerAlly: [
      'Crushed like chalk! Solid work!',
      'Boom! That shook the whole cathedral nave!',
      'Hold the line—what a mighty smash!',
      'Strong as bedrock! Well done, ally!',
      'Ha! Reduced to mere pebbles!',
      'Nothing stands against our iron rank!',
      'Bring their fortress down, comrade!',
    ],
  },
  queen: {
    fearTargeted: [
      'How dare you threaten the Queen?! Stay back!',
      'No... not my crown! Guards, intercept!',
      'Stay your hand! Do not come near me!',
      'You would dare raise steel against royalty?!',
      'Away from me! Someone shield your Queen!',
      'This cannot be how the crown falls!',
    ],
    begAndScream: [
      'Nooo! How dare you—please, spare me!',
      'Guards! Save your Queen—aaagh!',
      'Stop! Spare the crown—I beg of you!',
      'No! Not to dust—not like this—nooo!',
      'Have mercy! Stay that cursed blade!',
      'Wait—please! Let me yield the square!',
      'Aaaagh! Someone aid me—mercy!',
      'Nooo! Do not shatter your Queen!',
    ],
    tauntEnemy: [
      'Bow before true majesty and crumble!',
      'Begging will not save you from the Queen!',
      'A sovereign does not ask twice—vanish!',
      'Your whole flank collapses at my command!',
      'Pathetic obstacle—out of my sight!',
      'Witness royal wrath unleashed!',
      'Did you truly think you could survive me?!',
    ],
    cheerAlly: [
      'Exquisite execution, my champion!',
      'Marvelous! Leave their rank in ruins!',
      'Now THAT serves the crown proudly!',
      'Sweep the board clean—brilliant strike!',
      'Worthy of the royal sanctum court!',
      'Press onward! Victory draws near!',
      'Magnificent—crush their remaining spirit!',
    ],
  },
  king: {
    fearTargeted: [
      'Guards! Form a wall around your King!',
      'Stay back! None may strike the throne!',
      'Mercy upon the crown—hold your sword!',
      'Block that lane at once! Protect the throne!',
      'No... the royal line cannot end here!',
      'Please—stand down before the sovereign!',
    ],
    begAndScream: [
      'Nooo! Spare the King—guards, to me!',
      'Aaaagh! Have mercy on the crown!',
      'Please! I yield the field—stay your blade!',
      'No! Do not shatter the sovereign—nooo!',
      'Mercy! Spare my life, I implore you!',
      'Help! My kingdom falls—aaagh!',
      'Wait—hold your hand! Show royal pity!',
      'Nooo! The sanctum falls with me!',
    ],
    tauntEnemy: [
      'By royal decree, your stand is over!',
      'Even a King claims his own spoils!',
      'Step to the throne and pay the price!',
      'Sovereign steel strikes last and hardest!',
      'Out of my realm, insolent intruder!',
      'The crown tolerates no trespassers!',
      'Fall before your King!',
    ],
    cheerAlly: [
      'Well struck, my loyal champion!',
      'Honor to the crown! Press the advantage!',
      'That blow echoes through the cathedral!',
      'Splendid valor! Claim the center!',
      'A true defender of the throne!',
      'Stand proud—your King salutes you!',
      'Victory belongs to our royal banner!',
    ],
  },
};

const lastPhraseIdx: Record<string, number> = {};

export function pickPiecePhrase(
  pieceType: string,
  category: keyof PiecePhraseBank
): string {
  const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
  const bank = PIECE_PHRASES[normalized] || PIECE_PHRASES.pawn;
  const list = bank[category];
  if (!list || list.length === 0) return '';
  const key = `${normalized}:${category}`;
  const prev = lastPhraseIdx[key] ?? -1;
  let idx = Math.floor(Math.random() * list.length);
  if (list.length > 1 && idx === prev) {
    idx = (idx + 1) % list.length;
  }
  lastPhraseIdx[key] = idx;
  return list[idx];
}

export function getPieceVoiceProfile(pieceType: string): PieceVoiceProfile {
  const normalized = (pieceType?.toLowerCase() || 'pawn') as ChessPieceType;
  return PIECE_VOICE_PROFILES[normalized] || PIECE_VOICE_PROFILES.pawn;
}

export function buildPieceSpeechConfig(
  text: string,
  pieceType: string,
  mood: DialogueMood,
  color: 'w' | 'b' = 'w'
): { voice: GeminiVoiceName; style: string; spokenText: string } {
  const profile = getPieceVoiceProfile(pieceType);
  const voice = color === 'b' ? profile.blackGeminiVoice : profile.geminiVoice;
  const personaStyle = color === 'b' ? profile.blackStyle : profile.whiteStyle;

  let moodDirection = '';
  let spokenText = text.trim();
  if (mood === 'beg') {
    moodDirection = 'Terrified, trembling voice cracking with desperate panic, begging frantically for mercy';
    spokenText = `<gasp> ${spokenText}`;
  } else if (mood === 'fear') {
    moodDirection = 'Shaky nervous whisper, breathless dread and paranoia';
    spokenText = `<breath> ${spokenText}`;
  } else if (mood === 'taunt') {
    moodDirection = 'Fierce, arrogant battlefield mockery, commanding aggressive projection';
  } else {
    moodDirection = 'Jubilant, roaring triumphant ally cheer bursting with pride';
    spokenText = `<laugh> ${spokenText}`;
  }

  return {
    voice,
    style: `${personaStyle}; ${moodDirection}`,
    spokenText,
  };
}
