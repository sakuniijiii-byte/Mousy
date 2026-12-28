import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// --- 3D models (Poly Haven, CC0) — optimised offline and inlined into the bundle ---
// chapter 1: the basement
import rat from '../assets/models/street_rat.glb?url';
import cheesebox from '../assets/models/CheeseBox_01.glb?url';
import trap from '../assets/models/mousetrap.glb?url';
import cardboard from '../assets/models/cardboard_box_01.glb?url';
import crate from '../assets/models/wooden_crate_01.glb?url';
import shelves from '../assets/models/steel_frame_shelves_01.glb?url';
import can from '../assets/models/can_rusted.glb?url';
import barrel from '../assets/models/Barrel_01.glb?url';
import heater from '../assets/models/scandinavian_masonry_heater.glb?url';
import bulb from '../assets/models/lightbulb_01.glb?url';
import tyre from '../assets/models/old_tyre.glb?url';
import ladder from '../assets/models/wooden_ladder.glb?url';
import toolbox from '../assets/models/metal_toolbox.glb?url';
import boots from '../assets/models/rubber_boots.glb?url';
import tv from '../assets/models/Television_01.glb?url';
import table from '../assets/models/WoodenTable_01.glb?url';
import cement from '../assets/models/cement_bag.glb?url';
import trash from '../assets/models/trashbag.glb?url';
import foodcans from '../assets/models/russian_food_cans_01.glb?url';
import duck from '../assets/models/rubber_duck_toy.glb?url';
import hammer from '../assets/models/cross_pein_hammer.glb?url';
import winebarrel from '../assets/models/wine_barrel_01.glb?url';
import baseball from '../assets/models/baseball_01.glb?url';
// chapter 2: the kitchen
import stove from '../assets/models/electric_stove.glb?url';
import dtable from '../assets/models/dining_table.glb?url';
import chairW from '../assets/models/painted_wooden_chair_01.glb?url';
import chairB from '../assets/models/painted_wooden_chair_02.glb?url';
import stool from '../assets/models/painted_wooden_stool.glb?url';
import barstool from '../assets/models/metal_stool_01.glb?url';
import pot from '../assets/models/pot_enamel_01.glb?url';
import pan from '../assets/models/brass_pan_01.glb?url';
import kettle from '../assets/models/vintage_electric_kettle.glb?url';
import jug from '../assets/models/jug_01.glb?url';
import lemon from '../assets/models/lemon.glb?url';
import apple from '../assets/models/food_apple_01.glb?url';
import pears from '../assets/models/food_pears_asian_01.glb?url';
import croissant from '../assets/models/croissant.glb?url';
import cake from '../assets/models/carrot_cake.glb?url';
import board from '../assets/models/wooden_cutting_board.glb?url';
import spoon from '../assets/models/wooden_spoon.glb?url';
import bowl from '../assets/models/wooden_bowl_02.glb?url';
import pantry from '../assets/models/long_life_food.glb?url';
import plant from '../assets/models/potted_plant_04.glb?url';
import clock from '../assets/models/wall_clock.glb?url';
import onion from '../assets/models/yellow_onion.glb?url';
import bananas from '../assets/models/bananas.glb?url';
import cat from '../assets/models/concrete_cat_statue.glb?url';
import vase from '../assets/models/antique_ceramic_vase_01.glb?url';
import hutch from '../assets/models/painted_wooden_cabinet_02.glb?url';
import basket from '../assets/models/wicker_basket_02.glb?url';

// --- PBR texture sets (Poly Haven, CC0) ---
import floorDiff from '../assets/tex/dirty_concrete_diff.webp';
import floorNor from '../assets/tex/dirty_concrete_nor.webp';
import floorArm from '../assets/tex/dirty_concrete_arm.webp';
import wallDiff from '../assets/tex/damaged_plaster_diff.webp';
import wallNor from '../assets/tex/damaged_plaster_nor.webp';
import wallArm from '../assets/tex/damaged_plaster_arm.webp';
import brickDiff from '../assets/tex/brick_wall_001_diff.webp';
import brickNor from '../assets/tex/brick_wall_001_nor.webp';
import woodDiff from '../assets/tex/rough_wood_diff.webp';
import woodNor from '../assets/tex/rough_wood_nor.webp';
import planksDiff from '../assets/tex/old_planks_02_diff.webp';
import planksNor from '../assets/tex/old_planks_02_nor.webp';
import rustDiff from '../assets/tex/rusty_metal_04_diff.webp';
import rustNor from '../assets/tex/rusty_metal_04_nor.webp';
import rustArm from '../assets/tex/rusty_metal_04_arm.webp';
import carpetDiff from '../assets/tex/dirty_carpet_diff.webp';
import carpetNor from '../assets/tex/dirty_carpet_nor.webp';
import tileDiff from '../assets/tex/brown_floor_tiles_diff.webp';
import tileNor from '../assets/tex/brown_floor_tiles_nor.webp';
import tileArm from '../assets/tex/brown_floor_tiles_arm.webp';
import plasterDiff from '../assets/tex/painted_plaster_wall_diff.webp';
import plasterNor from '../assets/tex/painted_plaster_wall_nor.webp';
import wtileDiff from '../assets/tex/long_white_tiles_diff.webp';
import wtileNor from '../assets/tex/long_white_tiles_nor.webp';
import paintDiff from '../assets/tex/blue_painted_planks_diff.webp';
import paintNor from '../assets/tex/blue_painted_planks_nor.webp';
import oakDiff from '../assets/tex/oak_veneer_01_diff.webp';
import oakNor from '../assets/tex/oak_veneer_01_nor.webp';
import ginghamDiff from '../assets/tex/gingham_check_diff.webp';
// chapter 4: the house
import sofa from '../assets/models/Sofa_01.glb?url';
import armchair from '../assets/models/ArmChair_01.glb?url';
import ottoman from '../assets/models/Ottoman_01.glb?url';
import psofa from '../assets/models/painted_wooden_sofa.glb?url';
import nightstand from '../assets/models/ClassicNightstand_01.glb?url';
import drawers from '../assets/models/drawer_cabinet.glb?url';
import vdrawers from '../assets/models/vintage_wooden_drawer_01.glb?url';
import bookshelf from '../assets/models/wooden_bookshelf_worn.glb?url';
import desklamp from '../assets/models/desk_lamp_arm_01.glb?url';
import oillamp from '../assets/models/vintage_oil_lamp.glb?url';
import mirror from '../assets/models/ornate_mirror_01.glb?url';
import mantelClock from '../assets/models/mantel_clock_01.glb?url';
import gclock from '../assets/models/vintage_grandfather_clock_01.glb?url';
import frame from '../assets/models/hanging_picture_frame_01.glb?url';
import dartboard from '../assets/models/dartboard.glb?url';
import console_ from '../assets/models/gaming_console.glb?url';
import gamepad from '../assets/models/gamepad.glb?url';
import laptop from '../assets/models/classic_laptop.glb?url';
import clipboard from '../assets/models/clipboard.glb?url';
import ukulele from '../assets/models/Ukulele_01.glb?url';
import suitcase from '../assets/models/vintage_suitcase.glb?url';
import daybed from '../assets/models/vintage_day_bed.glb?url';
import bust from '../assets/models/marble_bust_01.glb?url';
import securityLight from '../assets/models/security_light.glb?url';
import officeDesk from '../assets/models/metal_office_desk.glb?url';
import trashCan from '../assets/models/metal_trash_can.glb?url';
import cleaner from '../assets/models/all_purpose_cleaner.glb?url';
// chapter 3: the garden
import gnome from '../assets/models/garden_gnome.glb?url';
import sprinkler from '../assets/models/garden_sprinkler_01.glb?url';
import bench from '../assets/models/painted_wooden_bench.glb?url';
import planter from '../assets/models/planter_box_01.glb?url';
import gpot from '../assets/models/planter_pot_clay.glb?url';
import stump from '../assets/models/tree_stump_01.glb?url';
import rockA from '../assets/models/rock_07.glb?url';
import rockB from '../assets/models/rock_09.glb?url';
import wcan from '../assets/models/watering_can_metal_01.glb?url';
import bucket from '../assets/models/wooden_bucket_01.glb?url';
import bistro from '../assets/models/outdoor_table_chair_set_01.glb?url';
import trowel from '../assets/models/trowel_01.glb?url';
import fern from '../assets/models/fern_02.glb?url';
import empodium from '../assets/models/flower_empodium.glb?url';
import compost from '../assets/models/compost_bag_02.glb?url';
import wbasket from '../assets/models/wicker_basket_01.glb?url';
import gazania from '../assets/models/flower_gazania.glb?url';
import grassDiff from '../assets/tex/leafy_grass_diff.webp';
import grassNor from '../assets/tex/leafy_grass_nor.webp';
import soilDiff from '../assets/tex/farm_soil_diff.webp';
import soilNor from '../assets/tex/farm_soil_nor.webp';
import pavingDiff from '../assets/tex/precast_stone_paving_diff.webp';
import pavingNor from '../assets/tex/precast_stone_paving_nor.webp';
import gravelDiff from '../assets/tex/gravel_floor_02_diff.webp';
import gravelNor from '../assets/tex/gravel_floor_02_nor.webp';
import rockDiff from '../assets/tex/mossy_rock_diff.webp';
import rockNor from '../assets/tex/mossy_rock_nor.webp';
// Pexels photo, used as the view through the kitchen window
import gardenDiff from '../assets/ref/garden.webp';

const MODEL_URLS = {
  rat, cheesebox, trap, cardboard, crate, shelves, can, barrel, heater, bulb, tyre, ladder,
  toolbox, boots, tv, table, cement, trash, foodcans, duck, hammer, winebarrel, baseball,
  stove, dtable, chairW, chairB, stool, barstool, pot, pan, kettle, jug, lemon, apple, pears, croissant, cake,
  board, spoon, bowl, pantry, plant, clock, onion, bananas, cat, vase, hutch, basket,
  gnome, sprinkler, bench, planter, gpot, stump, rockA, rockB, wcan, bucket, bistro, trowel, fern, empodium, compost, wbasket, gazania,
  sofa, armchair, ottoman, psofa, nightstand, drawers, vdrawers, bookshelf, desklamp, oillamp, mirror, mantelClock, gclock, frame, dartboard,
  console_, gamepad, laptop, clipboard, ukulele, suitcase, daybed, bust, securityLight, officeDesk, trashCan, cleaner,
} as const;

const TEX_URLS = {
  floorDiff, floorNor, floorArm, wallDiff, wallNor, wallArm, brickDiff, brickNor,
  woodDiff, woodNor, planksDiff, planksNor, rustDiff, rustNor, rustArm, carpetDiff, carpetNor,
  tileDiff, tileNor, tileArm, plasterDiff, plasterNor, wtileDiff, wtileNor, paintDiff, paintNor, oakDiff, oakNor,
  ginghamDiff, gardenDiff,
  grassDiff, grassNor, soilDiff, soilNor, pavingDiff, pavingNor, gravelDiff, gravelNor, rockDiff, rockNor,
} as const;

export type ModelId = keyof typeof MODEL_URLS;
export type TexId = keyof typeof TEX_URLS;

/** World scale: 1 unit = 10 cm. Models are authored in metres (the shelves are authored 10x too big). */
const MODEL_SCALE: Partial<Record<ModelId, number>> = { shelves: 1 };

export interface Assets {
  models: Record<ModelId, THREE.Group>;
  tex: Record<TexId, THREE.Texture>;
}

const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;

export async function loadAssets(maxAniso: number, onProgress: (f: number) => void): Promise<Assets> {
  const gltf = new GLTFLoader();
  gltf.setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new THREE.TextureLoader();
  const modelIds = Object.keys(MODEL_URLS) as ModelId[];
  const texIds = Object.keys(TEX_URLS) as TexId[];
  const total = modelIds.length + texIds.length;
  let done = 0;
  const tick = () => onProgress(++done / total);
  const models = {} as Record<ModelId, THREE.Group>;
  const tex = {} as Record<TexId, THREE.Texture>;
  const aniso = Math.max(1, Math.min(4, maxAniso));

  await Promise.all([
    ...modelIds.map(async (id) => {
      const g = await gltf.loadAsync(MODEL_URLS[id]);
      const holder = new THREE.Group();
      holder.name = id;
      g.scene.scale.setScalar(MODEL_SCALE[id] ?? 10);
      holder.add(g.scene);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) {
          const p = mt as THREE.MeshPhysicalMaterial;
          // Real transmission needs an extra full-scene pass — far too costly on phones.
          if (p.transmission) {
            p.transmission = 0;
            p.transparent = true;
            p.opacity = 0.3;
            p.depthWrite = false;
            p.roughness = 0.06;
            m.castShadow = false;
          }
          for (const k of MAP_KEYS) {
            const t = p[k];
            if (t) t.anisotropy = aniso;
          }
        }
      });
      holder.updateMatrixWorld(true);
      models[id] = holder;
      tick();
    }),
    ...texIds.map(async (id) => {
      const t = await texLoader.loadAsync(TEX_URLS[id]);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.max(1, Math.min(8, maxAniso));
      if (id.endsWith('Diff')) t.colorSpace = THREE.SRGBColorSpace;
      tex[id] = t;
      tick();
    }),
  ]);
  return { models, tex };
}
