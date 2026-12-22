import { BUILT } from './voices';
import type { DView } from './dialogue';
/** Text and markers may follow the state of the story, so that the journal is right at every step. */
export type Told = string | ((v: DView) => string);
export const say = (t: Told, v: DView) => (typeof t === 'string' ? t : t(v));
export interface Objective<T = string> { type: 'talk' | 'kill' | 'collect' | 'reach' | 'flag'; target: T; count?: number; text: T; /** Map marker: a location, a person, a thing outdoors, or `zone/thing` for something in a dungeon. */ at?: T }
export interface QuestDef { id: string; name: string; main?: boolean; giver: string; summary: Told; stages: { /** A name for the stage. Give one before adding, removing or moving stages: saves then find their place by it. */ id?: string; log: Told; objectives: Objective<Told>[] }[]; reward: { xp: number; gold?: number; items?: [string, number][] }; /** This chapter waits for someone to offer it, instead of starting when the one before it ends. */ offered?: boolean }
const lairMarker = (v: DView, z: 'choir' | 'foundry') => {
  const keeper = z === 'choir' ? 'precentor' : 'founder';
  if (!v.flag(z + '_west')) return z + '/' + z + '_west';
  if (!v.flag(z + '_east')) return z + '/' + z + '_east';
  return z + '/' + (v.s.world.defeated.includes(keeper) ? 'heart' : keeper);
};
const belfry = (v: DView) => v.built('belfry');
export const QUESTS: QuestDef[] = [
  { id: 'm1', main: true, name: 'The Silent Morning', giver: 'maud', summary: 'You slept for three days and woke to one bell-note, and then nothing. Master Anselm went up to the Keep on the first of them and has not come down.',
    stages: [
      { log: "Nobody has rung the dawn bell. Go down the road to Wrenhollow and find the reeve, Maud Tarrant. She'll know what Anselm meant to do.", objectives: [{ type: 'talk', target: 'maud', text: "Go down the road to Wrenhollow and talk to Maud, the reeve, on the green", at: 'maud' }] },
      { log: 'Wolves have come right to the fold now the bells are quiet. Drive them off, east of the village, then ring the bell on the green by hand and see if the old rite still holds.', objectives: [{ type: 'kill', target: 'wolf', count: 3, text: 'Kill 3 wolves at the sheepfold, just east of Wrenhollow', at: 'fold' }, { type: 'flag', target: 'rang_village', text: 'Ring the bell on the green, in the middle of Wrenhollow', at: 'b_village' }] },
      { log: 'The bell answered you, and your sword answered the bell. Maud was standing right there. See what she makes of it.', objectives: [{ type: 'talk', target: 'maud', text: 'Talk to Maud again, on the green in Wrenhollow', at: 'maud' }] },
    ], reward: { xp: 90, gold: 40, items: [['potion_hp', 2]] } },
  { id: 'm2', main: true, offered: true, name: 'Three Tongues', giver: 'maud', summary: 'Only the Ninth Bell can let the dead leave, and it hangs over Carrow Keep. The gate opens to three of the voices that tuned it: root, stone and water.',
    stages: [
      { log: v => ['Gather the Wind, Thunder and Ice Fangs in any order. Each carries a voice of the bell.',
        v.has('voice_root') ? 'Root is yours.' : !v.built('rootvault') ? 'Root is under the great tree in the Elderwood ruins, to the east. The four chimes there open the way, if they are struck in the right order.' : v.flag('root_open') ? 'Beyond the Rootvault Warden, climb to the High Boughs. Use fire against Sedgewing.' : 'Root is somewhere under the great tree in the Elderwood ruins, to the east. The four chimes there open the way down, if they are struck in the right order.',
        v.has('voice_stone') ? 'Stone is yours.' : 'Stone went down Deepdelve Mine with the last shift. Take the north road, and turn east at the old watchtower.',
        v.has('voice_water') ? 'Water is yours.' : !v.built('choir') ? 'Water was kept in the lake chapel until Red Marl walked off with it. Her stockade is west, over Reed Crossing. She can be fought, paid, or told the truth.' : v.flag('choir_open') ? 'Water is in the Drowned Choir, down the stair behind the chapel font.' : v.has('dry_tongue') ? 'You have the glass tongue that Marl took, but the voice is not in it. Put it back in the font of the Drowned Chapel, on the lake.' : 'Water was kept in the lake chapel until Red Marl walked off with its glass tongue. Her stockade is west, over Reed Crossing. She can be fought, paid, or told the truth.'].join(' '), objectives: [
        { type: 'collect', target: 'voice_root', text: v => v.has('voice_root') ? 'The Voice of Root is yours' : !v.built('rootvault') ? (v.flag('root_open') ? 'Elderwood ruins, far east: take the Voice of Root from under the great tree' : 'Elderwood ruins, far east: strike the four chimes, from one glowing bar to four, then take the Voice of Root') : v.flag('root_open') ? 'Beyond the Rootvault Warden, climb to Sedgewing for the Wind Fang' : 'Strike the Elderwood chimes east of the village, from one bar to four.', at: v => v.built('rootvault') && v.flag('root_open') ? v.built('gale') ? 'gale/heart' : 'rootvault/p_root' : 'elderwood' },
        { type: 'collect', target: 'voice_stone', text: v => (v.has('voice_stone') ? 'The Voice of Stone is yours' : v.s.world.defeated.includes('guardian') ? 'Follow the thunder beyond the Stone Listener. Ironclap guards the Thunder Fang' : 'Defeat the Stone Listener in Deepdelve Mine to the north-east.'), at: v => v.built('storm') ? 'storm/heart' : 'mine/to_storm' },
        { type: 'collect', target: 'voice_water', text: v => !v.built('choir') || v.has('voice_water') ? (v.has('voice_water') ? 'The Voice of Water is yours' : v.s.world.defeated.includes('marl') ? "Red Marl's stockade, west: take the Voice of Water from inside her house" : "Red Marl's stockade, west over Reed Crossing: talk to Marl to get the Voice of Water") : v.flag('choir_open') ? (!v.flag('choir_west') ? 'Sound the low pipe in the west aisle.' : !v.flag('choir_east') ? 'Sound the high pipe in the east aisle.' : !v.s.world.defeated.includes('precentor') ? 'Face the Precentor beyond the north gate.' : 'Defeat Stillwater to claim the Ice Fang.') : v.has('dry_tongue') ? 'In the Drowned Chapel, use the blue stair beside the font' : v.s.world.defeated.includes('marl') ? "Red Marl's stockade, west: take the dry tongue from inside her house" : "Red Marl's stockade, west over Reed Crossing: talk to Marl to get the dry tongue", at: v => !v.has('dry_tongue') && !v.flag('choir_open') && v.s.world.defeated.includes('marl') ? 'p_water' : !v.built('choir') ? 'marl' : v.flag('choir_open') ? lairMarker(v, 'choir') : v.has('dry_tongue') ? 'to_choir' : 'marl' }] },
      { log: 'All three tongues are yours. They hum when you face north. Take them up the north road and over the causeway, and speak to the gate of Carrow Keep.', objectives: [{ type: 'flag', target: 'gate_open', text: 'Carrow Keep, at the top of the north road: speak to the gate to open it', at: 'keep_gate' }] },
    ], reward: { xp: 260, gold: 80 } },
  { id: 'm_flame', main: true, name: 'The Fourth Voice', giver: 'anselm', summary: 'The gate has let you in, but the door under the Keep has not. The Ninth Bell was poured from four voices, and it will not be woken by three.',
    stages: [
      { log: 'Flame is missing. There is heat coming up through the paving of the Keep courtyard, where a lift goes down to the foundry the bell was cast in. Take it.', objectives: [{ type: 'reach', target: 'foundry', text: 'Keep courtyard: take the lift down to the Bell Foundry', at: 'foundry/p_flame' }] },
      { log: 'The Voice of Flame is at the far end of the foundry, where the bell was poured. Somebody down here is humming the dusk changes. You know who hums the dusk changes.', objectives: [{ type: 'collect', target: 'voice_flame', text: v => !v.flag('foundry_west') ? 'Vent the west furnace.' : !v.flag('foundry_east') ? 'Quench the east mould.' : !v.s.world.defeated.includes('founder') ? 'Face Orra beyond the north gate.' : 'Defeat Cinderwake to claim the Fire Fang.', at: v => lairMarker(v, 'foundry') }] },
      { log: 'You have the fourth voice. Before you go back up, there is an old man down here who owes you the end of a lesson.', objectives: [{ type: 'flag', target: 'anselm_met', text: 'Talk to Anselm, in the foundry', at: 'anselm' }] },
    ], reward: { xp: 320, gold: 60, items: [['hush_shard', 2]] } },
  { id: 'm3', main: true, name: 'The Ninth Bell', giver: 'maud', summary: 'Edric Carrow lost his daughter in the war. He stilled the Ninth Bell in the hope of bringing her back. Until it rings, the dead of the Vale have nowhere to go.',
    stages: [
      { log: 'The way under the Keep is open. Go in by the doors at the back of the courtyard, and down through the Undercroft to the bell.', objectives: [{ type: 'reach', target: 'undercroft', text: 'Cross the Keep courtyard to the doors at the back, and go down into the Undercroft', at: 'keepdoor' }] },
      { log: 'The inner gate is locked, and someone down here still carries the key. Listen for singing with the sound taken out.', objectives: [{ type: 'flag', target: 'inner_gate', text: v => (v.has('undercroft_key') ? 'Undercroft: use the key on the inner gate' : 'Undercroft: defeat the Hush-singer, who carries the key to the inner gate'), at: 'innergate' }] },
      { log: 'He is waiting beneath the bell. He has been waiting a long time.', objectives: [{ type: 'kill', target: 'regent', text: 'Go on through the inner gate and defeat Edric Carrow', at: 'boss' }] },
      { log: v => (belfry(v) ? 'The hall is quiet, and Idony has come in from the next room. In sixty years nobody has asked her what she wants and then waited for the answer. Ask her.' : 'The hall is quiet, and Idony has come in from the next room. Talk to her, if you like. The bell is above you both, and the choice is yours.'), objectives: [{ type: 'flag', target: v => (belfry(v) ? 'idony_asked' : 'ending'), text: v => (belfry(v) ? 'Talk to Idony, in Edric\'s hall, and ask what she wants' : 'Stand under the Ninth Bell in Edric\'s hall, and choose whether to ring it'), at: v => (belfry(v) ? 'idony' : 'boss') }] },
    ], reward: { xp: 600 } },
  { id: 'm_dragon', main: true, name: 'The Golden Dragon', giver: 'idony', summary: "Edric's quiet was cruel, and it was the only thing holding the voice in the bell still. It is awake now. It has been gagged for sixty years, and it does not remember what it was for.",
    stages: [
      { log: "Climb the stair behind Edric's hall to the Belfry. Go rested. Kinryū has not stopped humming, and something up there is trying to hum it back.", objectives: [{ type: 'reach', target: 'belfry', text: "Climb the stair behind Edric's hall to the Belfry", at: 'belfry/ninth_belfry' }] },
      { log: 'It is not evil. It is hurt, and it is very large. It has four voices, and each must be brought to rest in turn. You are not here to kill it. You are here to remind it of its name.', objectives: [{ type: 'flag', target: 'dragon_calm', text: v => v.flag('summoned') || v.s.world.defeated.includes('kinryu') ? 'Calm the golden dragon' : 'Sound all four Fangs at the coloured dais on the Belfry landing', at: v => v.flag('summoned') || v.s.world.defeated.includes('kinryu') ? 'belfry/ninth_belfry' : 'belfry/summon_kinryu' }] },
      { log: 'It has laid its head down under the bell. The scarf is still tied. Somebody has to choose, and you are the one with the sword.', objectives: [{ type: 'flag', target: 'ending', text: 'Stand under the Ninth Bell in the Belfry, and choose whether to ring it', at: 'belfry/ninth_belfry' }] },
    ], reward: { xp: 800 } },
  { id: 's_wolf', name: 'The Grey Matron', giver: 'corin', summary: "Corin Dray has tracked the same wolf for eleven winters, and has killed it twice. It keeps getting up. Nothing in the Vale can finish dying, and it is in pain.",
    stages: [
      { log: "The pack dens in the stones east of Corin's camp. Kill the Grey Matron.", objectives: [{ type: 'kill', target: 'alpha', text: "Defeat the Grey Matron, the old wolf in the standing stones east of Corin's camp", at: 'den' }] },
      { log: 'It is done, and this time she has stayed down. Corin should hear it from you, at the camp.', objectives: [{ type: 'talk', target: 'corin', text: "Talk to Corin again, at his camp in the forest", at: 'corin' }] },
    ], reward: { xp: 130, gold: 30, items: [['corin_seal', 1]] } },
  { id: 's_iron', name: 'Iron and Ash', giver: 'oswin', summary: "Oswin's forge is cold for want of ore, and the ore is up where the dead are.",
    stages: [
      { log: 'Bring Oswin 5 pieces of hill iron. It shows as red-veined rock on the northern slopes and in the mine.', objectives: [{ type: 'collect', target: 'iron_ore', count: 5, text: 'Mine red-veined rock on the Red Shelf, north of the forest near Deepdelve', at: 'orefield' }] },
      { log: "That's enough to work with. Take it to the forge.", objectives: [{ type: 'talk', target: 'oswin', text: 'Take the ore to Oswin, at the forge in Wrenhollow', at: 'oswin' }] },
    ], reward: { xp: 100, gold: 25, items: [['watch_tsuba', 1]] } },
  { id: 's_petal', name: 'Flowers for the Sleepless', giver: 'bettany', summary: 'Nobody in Wrenhollow has slept properly since the bells stopped. Bettany has a remedy and no flowers.',
    stages: [
      { log: 'Moonpetals open where the forest is oldest and darkest, past the Elderwood. Bettany needs 4.', objectives: [{ type: 'collect', target: 'moonpetal', count: 4, text: 'Pick moonpetals in the hidden glade, in the forest south of the Elderwood ruins', at: 'glade' }] },
      { log: 'Take the moonpetals to Bettany, at her shop by the green.', objectives: [{ type: 'talk', target: 'bettany', text: 'Take the moonpetals to Bettany, at her shop by the green in Wrenhollow', at: 'bettany' }] },
    ], reward: { xp: 100, gold: 35, items: [['potion_mp', 2], ['charm_wren', 1]] } },
  { id: 's_token', name: 'What the Miner Left', giver: 'wilmot', summary: 'A miner in Deepdelve has not noticed that he is dead. He would like his brother to have something.',
    stages: [
      { log: "Wilmot's pay-token is in the collapsed gallery where he fell. Find it.", objectives: [{ type: 'collect', target: 'pay_token', text: "Deepdelve Mine: pick up Wilmot's pay-token from the collapsed gallery", at: 'mine/p_token' }] },
      { log: 'Take the token to Hob Fennick at the inn in Wrenhollow. What you tell him is up to you.', objectives: [{ type: 'flag', target: 'token_told', text: 'Talk to Hob, at the inn in Wrenhollow, about his brother Wilmot', at: 'hob' }] },
    ], reward: { xp: 140, gold: 20, items: [['charm_brother', 1]] } },
  { id: 's_ledger', name: 'The Quiet Ledger', giver: 'ansgar', summary: 'Ansgar the ferryman says Red Marl was a lake farmer once, and that there is a book that explains why she stopped.',
    stages: [
      { log: 'The toll ledger was hidden at the top of the old watchtower on the north road.', objectives: [{ type: 'collect', target: 'toll_ledger', text: 'Climb the old watchtower on the north road, and take the toll ledger from the top', at: 'tower' }] },
      { log: 'Every page is headed: for the upkeep of the quiet. Marl\'s harvests went to pay for the silence, and Maud signed for them. Choose who receives it. Marl is at her stockade, over Reed Crossing. Maud is on the green.', objectives: [{ type: 'flag', target: 'ledger_given', text: 'Give the ledger to Maud, on the green in Wrenhollow, or to Red Marl, at her stockade in the west', at: 'marl' }] },
    ], reward: { xp: 140, gold: 60 } },
  { id: 's_names', name: 'Sunken Names', giver: 'ysolt', summary: 'The dead carry name-stones so they can be called home. Even the Ninth Bell cannot call someone nobody can name, and Sister Ysolt is missing five.',
    stages: [
      { log: 'Find the five name-stones lost across the Vale. Ysolt says the handbell can make hidden things shine.', objectives: [{ type: 'collect', target: 'name_stone', count: 5, text: 'Find name-stones. The marker shows the place nearest you; ring your handbell there to make them glitter', at: 'names' }] },
      { log: 'Five names. Bring them to Ysolt in the graveyard chapel.', objectives: [{ type: 'talk', target: 'ysolt', text: 'Take the name-stones to Sister Ysolt, at the graveyard south-east of Wrenhollow', at: 'ysolt' }] },
    ], reward: { xp: 220, gold: 50, items: [['charm_names', 1]] } },
];
export const QUEST: Record<string, QuestDef> = Object.fromEntries(QUESTS.map(q => [q.id, q]));
/** The chapters as this build tells them: a chapter whose place does not exist yet is left out. */
export const chapters = () => QUESTS.filter(q => q.main && (q.id !== 'm_flame' || BUILT.has('foundry')) && (q.id !== 'm_dragon' || BUILT.has('belfry'))).map(q => q.id);
export const chapterOf = (id: string) => chapters().indexOf(id) + 1;
/** The main quest that follows this one, or null at the end of the story. */
export const nextChapter = (id: string) => { const L = chapters(), i = L.indexOf(id); return i < 0 ? null : L[i + 1] ?? null; };
