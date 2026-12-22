// Packs the source assets (mostly CC0; see ATTRIBUTION.md) into the small set of GLBs the game ships.
// Usage: node tools/build-assets.mjs <dir containing the cloned source packs>
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, mergeDocuments, unpartition, textureCompress, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2] ?? path.join(process.env.HOME, 'ninth-bell-assets-src');
const OUT = 'public/assets';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const ADV = `${SRC}/Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures`;
const SKL = `${SRC}/Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons`;
const DUN = `${SRC}/Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf`;

const CHARS = {
  knight: `${ADV}/Characters/gltf/Knight.glb`, barbarian: `${ADV}/Characters/gltf/Barbarian.glb`,
  mage: `${ADV}/Characters/gltf/Mage.glb`, rogue: `${ADV}/Characters/gltf/Rogue.glb`, hooded: `${ADV}/Characters/gltf/Rogue_Hooded.glb`,
  sk_warrior: `${SKL}/Characters/gltf/Skeleton_Warrior.glb`, sk_mage: `${SKL}/Characters/gltf/Skeleton_Mage.glb`,
  sk_minion: `${SKL}/Characters/gltf/Skeleton_Minion.glb`,
};
const CLIPS = `1H_Melee_Attack_Chop 1H_Melee_Attack_Jump_Chop 1H_Melee_Attack_Slice_Diagonal 1H_Melee_Attack_Slice_Horizontal 1H_Melee_Attack_Stab
1H_Ranged_Aiming 1H_Ranged_Shoot 2H_Melee_Attack_Chop 2H_Melee_Attack_Slice 2H_Melee_Attack_Spin 2H_Melee_Attack_Spinning 2H_Melee_Attack_Stab 2H_Melee_Idle
2H_Ranged_Aiming 2H_Ranged_Shoot 2H_Ranged_Reload Block Block_Attack Block_Hit Blocking Cheer Death_A Death_B Death_C_Skeletons Dodge_Backward Dodge_Forward
Dodge_Left Dodge_Right Hit_A Hit_B Idle Idle_B Idle_Combat Interact Jump_Idle Jump_Land Jump_Start Lie_Idle Lie_StandUp PickUp Running_A Running_B
Running_Strafe_Left Running_Strafe_Right Sit_Chair_Idle Sit_Floor_Idle Skeletons_Inactive_Floor_Pose Skeletons_Awaken_Floor Skeletons_Awaken_Standing
Skeleton_Inactive_Standing_Pose Spawn_Ground_Skeletons Spellcast_Long Spellcast_Raise Spellcast_Shoot Spellcast_Summon Spellcasting Taunt Taunt_Longer Throw
Unarmed_Idle Unarmed_Melee_Attack_Kick Unarmed_Melee_Attack_Punch_A Use_Item Walking_A Walking_B Walking_Backwards Walking_C Walking_D_Skeletons`.split(/\s+/);

const webp = (size) => textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 92 });
fs.mkdirSync(OUT, { recursive: true });

for (const [name, file] of Object.entries(CHARS)) {
  const doc = await io.read(file);
  for (const a of doc.getRoot().listAnimations()) { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(s => s.dispose()); a.dispose(); }
  for (const n of doc.getRoot().listNodes()) if (/^(control-|IK-|kneeIK|heelIK|elbowIK|handIK)/.test(n.getName()) && !doc.getRoot().listSkins().some(s => s.listJoints().includes(n))) n.dispose();
  await doc.transform(prune({ keepLeaves: true }), dedup(), webp(512));
  await io.write(`${OUT}/${name}.glb`, doc);
}

{ // one shared animation library
  const doc = await io.read(CHARS.sk_warrior);
  const root = doc.getRoot();
  for (const a of root.listAnimations()) {
    if (!CLIPS.includes(a.getName())) { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(s => s.dispose()); a.dispose(); continue; }
    for (const c of a.listChannels()) {
      const t = c.getTargetNode()?.getName() ?? '', p = c.getTargetPath();
      const keep = p === 'rotation' ? !/^(control|IK|knee|heel|elbow|handIK)/.test(t) : p === 'translation' && (t === 'hips' || t === 'root');
      if (!keep) { const s = c.getSampler(); c.dispose(); if (s && !s.listParents().some(x => x !== a && x.propertyType === 'AnimationChannel')) s.dispose(); }
    }
  }
  root.listMeshes().forEach(m => m.dispose()); root.listSkins().forEach(s => s.dispose());
  root.listMaterials().forEach(m => m.dispose()); root.listTextures().forEach(t => t.dispose());
  await doc.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true }), dedup());
  await io.write(`${OUT}/anims.glb`, doc);
}

async function pack(files, out, size) {
  const doc = new Document(); const scene = doc.createScene('props');
  for (const [name, file] of files) {
    const d = await io.read(file);
    const map = mergeDocuments(doc, d);
    const holder = doc.createNode(name);
    for (const s of d.getRoot().listScenes()) { const ns = map.get(s); for (const c of ns.listChildren()) { ns.removeChild(c); holder.addChild(c); } ns.dispose(); }
    scene.addChild(holder);
  }
  await doc.transform(dedup(), prune(), webp(size), unpartition());
  await io.write(`${OUT}/${out}.glb`, doc);
}
const dun = `banner_patternA_blue banner_patternC_white banner_patternB_yellow banner_thin_blue banner_thin_white banner_triple_blue barrel_large barrel_small barrel_small_stack bed_decorated bed_frame bottle_A_brown bottle_B_green
box_large box_small_decorated box_stacked candle_lit candle_triple candle_thin_lit chair chest chest_gold coin_stack_medium coin_stack_small column crates_stacked floor_dirt_large floor_dirt_large_rocky floor_tile_large
floor_tile_large_rocks floor_tile_small_broken_A floor_wood_large_dark floor_wood_large keg key pillar pillar_decorated plate_food_A rubble_half rubble_large shelf_large shelf_small_candles shelves stairs_wide stool sword_shield
sword_shield_broken table_long table_long_broken table_medium table_medium_decorated_A table_long_decorated_A table_small torch_lit torch_mounted trunk_medium_A wall wall_arched wall_archedwindow_gated wall_broken wall_corner wall_cracked wall_doorway wall_gated wall_half wall_pillar wall_shelves wall_endcap barrier barrier_column`.split(/\s+/)
  .map(n => [n, fs.existsSync(`${DUN}/${n}.gltf.glb`) ? `${DUN}/${n}.gltf.glb` : `${DUN}/${n}.glb`]);
const find = (root, n) => { for (const e of fs.readdirSync(root, { recursive: true })) if (e.endsWith('/' + n + '.gltf')) return path.join(root, e); throw new Error(n); };
const hal = 'coffin crypt fence fence_broken fence_pillar grave_A grave_B gravemarker_A gravestone lantern_hanging lantern_standing post_lantern shrine_candles skull skull_candle ribcage bone_A tree_dead_large tree_dead_medium bench arch arch_gate'.split(' ').map(n => [n, find(`${SRC}/Halloween-Bits-1.0`, n)]);
const wep = 'arrow axe_1handed axe_2handed crossbow_1handed crossbow_2handed dagger quiver shield_badge_color shield_round shield_square_color shield_spikes_color spellbook_open staff sword_1handed sword_2handed_color sword_2handed wand mug_full'.split(' ').map(n => [n, `${ADV}/Assets/gltf/${n}.gltf`])
  .concat('Skeleton_Axe Skeleton_Blade Skeleton_Shield_Large_A Skeleton_Shield_Small_A Skeleton_Staff Skeleton_Crossbow'.split(' ').map(n => [n, find(`${SRC}/Character-Pack-Skeletons-1.0`, n)]));
await Promise.all([pack(dun, 'dungeon', 1024), pack(hal, 'graveyard', 1024), pack(wep, 'weapons', 512)]);
fs.copyFileSync(`${SRC}/fox/Fox.glb`, `${OUT}/fox.glb`);
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(`${OUT}/${f}`).size / 1024 | 0) + 'KB');
