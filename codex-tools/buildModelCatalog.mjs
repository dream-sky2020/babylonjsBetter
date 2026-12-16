import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from './sharedTextureMigration.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const modelRoot = 'resources/Model/GLB/';
const publicRoot = resolve(repo, 'public');
const recordRoot = 'codex-tools/model-assets';
const presetRoot = 'config/sceneEnvironmentPresets';
const output = resolve(repo, recordRoot, 'model-catalog.csv');
const localFiles = (directory) => readdirSync(directory, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => resolve(entry.parentPath, entry.name).slice(directory.length + 1).replaceAll('\\', '/'))
  .sort();
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const normalizePath = (value) => value?.replaceAll('\\', '/').replace(/^\/?(?:public\/)?/u, '');

// Treat these as scene tags for a whole pack. Some packs contain several kinds of props.
const packTags = {
  '办公室・档案室': ['OFFICE', 'OfficeKit', 'demo-office-psx-asset-pack', 'tiny-office-asset-pack'],
  '办公室・书房・图书馆': ['Books', 'Bookshelves', 'Papers', 'Clocks'],
  '住宅・客厅・家具': ['ApartmentKit', 'Chairs', 'Furniture', 'FurnitureProps', 'LivingRoom', 'WoodFurniture',
    'WoodFurniture2', 'chairs-and-tables-psx-asset-pack', 'House', 'Quequis_House', 'Objects_Interior_Village__Demo',
    'Shelves', 'InteriorsA', 'BreakableSeats'],
  '住宅・卧室': ['Bedroom'],
  '住宅・家电・厨房': ['Appliances', 'LegacyAppliances', 'Fridge', 'CabinetsDoors', 'LegacyCabinets',
    'Cocina1', 'Electronics_kitchen', 'RetroFridgePSX'],
  '浴室・洗手间': ['Bath_Hygiene', 'Toilets', 'bathroom-set'],
  '洗衣店・洗衣房': ['Laundry'],
  '中世纪・城堡・奇幻城镇': ['kenney_retro-medieval-kit', 'PSX_Modular_Medieval', 'Castle', 'Castles',
    'CastleWalls', 'GothicFurniture', 'GothicStructures', '3d-retro-medieval-fantasy-kit'],
  '城市・街巷・住宅外景': ['Alley', 'BrickBuildings', 'BrickHouses', 'BrickStructures', 'BrickTown',
    'BuildingKit', 'BuildingKit2', 'BuildingKit2Parts', 'BuildingKit3', 'Buildings', 'Bui', 'BrutalistBuildings',
    'BrutalistParts', 'Bus_stop', 'bus_stop', 'CityIndoor', 'CityStreet', 'HousesProps', 'JapaneseTownKit',
    'ModularBuildings', 'modular-building-kit', 'Rowhouses', 'SovietBlockKit', 'URBAN', 'kenney_retro-urban-kit'],
  '城市・道路交通': ['Roads', 'Traffic', 'PublicFacilities', 'StreetProps', 'StreetSigns', 'RoadBlocks', 'Tires',
    'Cones & Barriers', 'Barriers', 'BarriersRetro', 'street-furniture', 'Vehicles', 'Cars', 'Retro Car1.0',
    'Signs', 'Environment Brazil Theme', 'Garbage-Truck-PSX', 'pejo-9'],
  '城市・围栏・庭院': ['ChainlinkFence', 'all_fences', 'modular-chain-link-fence', 'gate', 'ParkFurniture'],
  '城市・卫生・废料': ['Sanitation', 'Dumpster Bins', 'Trash', 'psx-waste'],
  '地牢・遗迹・石构件': ['Dungeon', 'DungeonFree', 'DungeonTiles', 'DungeonKit', 'DungeonDamaged',
    'IslandStonework', 'Columns', 'Floors', 'Walls', 'Doors', 'Windows', 'ModularWalls', 'Panels'],
  '矿洞・地下探索': ['MinesCaves', 'MineProps', 'Minas', 'Exploration_objects'],
  '地铁・下水道・地下设施': ['Metro_PSX', 'MetroKit', 'Subway', 'Sewer', 'Sewers'],
  '废墟・末日・生存': ['Apocalypse', 'Abandoned_House', 'Shelter', 'Survival', 'SurvivalPickups',
    'FreeSurvivalKit', 'Pickups', 'psx-derelict-furniture-standard'],
  '后室・阈限空间・恐怖': ['BACKROOMS', 'Backrooms', 'BackroomsRE', 'backrooms', 'Backrooms_Vol2_1k',
    'LiminalKit', 'Hallway', 'HorrorProps', 'HorrorProps2', 'SpookyProps', 'MansionKit'],
  '工厂・工业废墟・施工': ['FactoryKit', 'Industrial', 'industrial-exterior-v2', 'construction_pack_1k', 'UnfinishedBuildings',
    'UnfinishedParts', '3d-retro-plumbing-and-wiring', 'Pipes', 'AirConditioners', 'Electrical', 'Maquinas',
    'shacks-shanties-sheds-and-gantries-0001'],
  '仓库・货运・箱桶': ['Cargo', 'Packages', 'Cardboard', 'Boxes', 'Crates', 'Barrels', 'BarrelsBaked256', 'BarrelsBaked512',
    'BarrelsPBR', 'Containers', 'containers', 'BreakableContainers', 'Chests', 'ClosedBoxes', 'OpenBoxes', 'ShippingContainerParts',
    'JerryCan', 'ps1-barrel-asset-pack', 'psx-cardboard-boxes-asset-pack'],
  '商店・便利店・超市': ['6twelve', 'Mini_Market', 'MallKit', 'VHS_Shop', 'Products', 'FoodShelfScene'],
  '集市・摊位': ['Market', 'stalls'],
  '酒馆・餐厅・厨房・食物': ['BurgerPiz', 'DINER', 'Tacos', 'Pizzeria', 'KitchenAndFood', 'Comida_low_poly',
    'Food', 'FoodDishes', 'FoodFruit', 'FoodJunk_Food', 'FoodOther', 'FoodSushi', 'FoodVeggies', 'Fruit',
    'Vegetables', 'Soda', 'psx-sodas-pack-1', 'psx-sodas-pack-2', 'plate', 'RetroMilkshakeMachine'],
  '加油站・路边商店': ['Gas_station', 'GasStationKit', 'benzin-fuel'],
  '海岛・海岸・码头・航海': ['Island', 'IslandRocks', 'IslandTerrain', 'IslandWood', 'WoodenDocks', 'Boat', 'BoatsFishing',
    'ModularRaft', 'Houses_on_the_water', 'Pirate', 'Pesca', 'RetroJetSki'],
  '农场・乡村・木屋': ['Farm', 'farm-pack-1', 'WoodStructures', 'WoodObjects', 'WoodProps', 'Cabanas', 'Carts', 'Wagon', 'Wood'],
  '营地・户外': ['Trailer_Park', 'PortableStoves'],
  '森林・植被・园艺': ['Arboles', 'Tree', 'trees', 'Trees', 'Forest', 'Foliage', 'plants', 'All bushes', 'pots & plants',
    'IslandPlants', 'Cacti', 'FlowerArrangements', 'Vegetation', 'forest-model-pack'],
  '岩石・峡谷・自然地形': ['Rocks', 'RockVariants', 'Rocas', 'Stones', 'Canyon', 'RockPack1', 'RockPack2', 'MoonDesert', 'Nature'],
  '林地・洞穴・蘑菇': ['Mushrooms', 'Mycelium', 'ps1-mushroom-asset-pack'],
  '雪地・冬季': ['Snow'],
  '科幻・太空・机械': ['SciFi', 'SciFiStationKit', 'Spacecraft', 'Kiosk', 'Consoles', 'PuzzleMachinery'],
  '蒸汽朋克・机械': ['Steampunk'],
  '西部小镇': ['mini-psx-western-pack', 'WesternTownKit'],
  '医院・诊所・医疗道具': ['Medical', 'MedicalCase', 'MedicalSupplies', 'HospitalKit', 'Ambulance', 'Wheelchair', 'psx-med-pack'],
  '警局・监狱・军事设施': ['Military_Post', 'PoliceStationKit', 'Prison', 'BunkerKit', 'interrogation', 'dieselpunk-tanks'],
  '学校': ['SchoolKit'],
  '游戏厅・游乐场・体育活动': ['air_hockey', 'table_tennis', 'gym_environment', 'Playground', 'Inflatables', 'SportsBalls',
    'Balloons', 'Arena', 'Toys'],
  '舞台・录音': ['Microphones', 'Stage'],
  '万圣节・墓园': ['Halloween', 'halloween', 'HalloweenProps', 'halloween-asset-pack', 'CoffinsFlowers', 'Coffin', 'Pumpkins', 'Skull'],
  '圣诞・节庆': ['Christmas', 'ChristmasCandles', 'ChristmasSnowman', 'ChristmasTree', 'Candles'],
  '角色・人形': ['Characters', 'Personajes'],
  '怪物・恐怖生物': ['Criaturas1', 'Personajes_terror'],
  '动物・鱼・昆虫': ['Fish', 'Ladybug', 'Animals'],
  '武器・工具': ['Weapons', 'Tools', 'WeaponsTools', 'MedievalWeapons', 'MeleeWeapons', 'axe-gun', 'baseball-bats',
    'Knives', 'Kukri Knife', 'M9 Bayonet', 'Retro Baseball Bat', 'Retro_Axe_PSX', 'stiletto', 'chainsaw', 'Shovel'],
  '电子设备・复古家电': ['Electronics', 'Technology Props', 'Television', 'Computer', 'RetroComputer', 'RetroJunk',
    'psx-mobile-phone', 'Fan', 'retro-model-pack'],
  '应急照明・可拾取道具': ['Flashlights', 'flashlight-pack-1', 'flashlight-pack-2', 'flashlight-pack-3',
    'flashlight-pack-4', 'flashlight-pack-5', 'lantern-pack-6', 'keys'],
  '杂货・生活小物': ['EverydayClutter', 'Props', 'Misc', 'Misc Props', 'Accessories', 'Blend Extras', 'Variants',
    'Caps', 'Markers', 'Paint', 'SprayCans', 'Cigarettes', 'puro-cigar', 'Money', 'Gems'],
  '国际象棋・棋盘': ['Black', 'Board', 'White'],
  '通用场景・混合道具，按名称筛选': ['All', 'ArchiveLegacy', 'Models_pack_psx', 'Deds_others', 'Survival', 'Units'],
};

// Searchable object names where the individual GLB file name identifies the object.
const objectTerms = {
  '门': /\b(?:door|puerta)\b/, '窗': /\b(?:window|ventana)\b/, '墙': /\b(?:wall|pared|muro)\b/,
  '楼梯': /\b(?:stair\w*|escalera)\b/, '地板': /\b(?:floor\w*|suelo)\b/, '屋顶': /\b(?:roof|techo)\b/,
  '柱子': /\b(?:pillar|column|columna)\b/, '围栏': /\bfence\b/, '柜子': /\b(?:cabinet|cupboard|dresser|wardrobe)\b/,
  '床': /\b(?:bed|cama)\b/, '抽屉': /\b(?:drawer|caj[oó]n)\b/, '桌子': /\b(?:desk|table|mesa)\b/,
  '椅子': /\b(?:chair|armchair|stool|silla)\b/,
  '长凳': /\bbench\b/, '货架': /\b(?:shelf|shelves|shelving)\b/, '沙发': /\b(?:sofa|couch)\b/,
  '电视': /\b(?:tv|crt|television)\b/, '电脑': /\b(?:computer|keyboard|pc)\b/, '照明': /\b(?:light|lamp|lantern|torch|candle)\b/,
  '手电筒': /\bflashlight\b/, '空调': /\b(?:ac|air[ -]?condition\w*)\b/, '冰箱': /\b(?:refrigerator|fridge|freezer)\b/,
  '货箱': /\b(?:crate|box|cardboard)\b/, '桶': /\b(?:barrel|drum|bucket)\b/, '宝箱': /\btreasure chest\b/,
  '摊位': /\b(?:stall|kiosk)\b/, '棚布': /\bcanopy\b/, '路牌': /\b(?:street sign|road sign|signpost)\b/,
  '消防栓': /\bhydrant\b/, '机器人': /\b(?:robot|droid)\b/,
  '车辆': /\b(?:car|truck|bus|ambulance|police car|vehicle)\b/, '船': /\b(?:boat|raft|ship|canoe)\b/,
  '管线': /\b(?:pipe\w*|duct)\b/, '碎石': /\b(?:rubble|debris)\b/, '岩石': /\b(?:rock|boulder|roca)\b/,
  '树': /\b(?:tree|arbol)\b/, '花盆': /\b(?:planter|flowerpot|flower pot)\b/, '蘑菇': /\b(?:mushroom|mycelium)\b/,
  '苹果': /\b(?:apple|manzana)\b/, '书': /\b(?:books?|libro)\b/, '收音机': /\bradio\b/,
  '喷泉': /\b(?:fountain|fuente)\b/, '棺材': /\b(?:coffin|casket)\b/, '骷髅': /\b(?:skull|skeleton)\b/,
  '电脑终端': /\bterminal\b/, '栅格瓦片': /\btiles?\b/,
  '剑': /\b(?:sword|claymore|rapier|espada)\b/, '斧头': /\baxe\b/, '刀': /\b(?:knife|dagger|kukri|bayonet)\b/,
};
const tagByPack = new Map();
for (const [tag, packs] of Object.entries(packTags)) {
  for (const pack of packs) {
    const tags = tagByPack.get(pack) ?? [];
    tags.push(tag);
    tagByPack.set(pack, tags);
  }
}

const publicRecords = new Set(localFiles(resolve(publicRoot, modelRoot)).map((file) => modelRoot + file));
const modelPaths = [...publicRecords].filter((file) => /\.glb$/i.test(file));
if (!modelPaths.length) throw new Error('No GLBs found. Restore the project public directory before generating the catalog.');

const manifests = new Map();
for (const file of localFiles(resolve(repo, recordRoot)).filter((name) => name.endsWith('/manifest.json'))) {
  const source = `${recordRoot}/${file}`;
  for (const model of readJson(resolve(repo, source)).models ?? []) {
    const modelPath = normalizePath(model.modelPath);
    if (modelPath) manifests.set(modelPath, { model, source });
  }
}

const previews = new Map();
const index = readJson(resolve(repo, presetRoot, 'index.json'));
// Keep derived gallery pages out of the original author index.
const presetFiles = Object.entries(index.presets).filter(([key]) => !key.startsWith('asset-gallery-')).map(([key, file]) => ({
  key, models: readJson(resolve(repo, presetRoot, file)).models ?? [],
}));
// Prefer an author showcase and then the smaller preset when it lists the same GLB.
presetFiles.sort((a, b) =>
  Number(!/^(?:artists?-|bathroom-set-)/.test(a.key)) - Number(!/^(?:artists?-|bathroom-set-)/.test(b.key))
  || a.models.length - b.models.length || a.key.localeCompare(b.key, 'en'));
for (const { key, models } of presetFiles) {
  for (const model of models) {
    const modelPath = normalizePath(model.modelPath);
    if (modelPath && !previews.has(modelPath)) previews.set(modelPath, { key, name: model.name });
  }
}

const csvCell = (value) => {
  const text = String(value ?? '').replace(/\s*[\r\n]+\s*/g, ' ');
  const cell = /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${cell.replaceAll('"', '""')}"`;
};
const lines = [['作者目录', '套件目录', '模型名称', '场景关键词（套件）', '物件关键词（按名称）',
  '动画数', '动画名称', '展示预设ID', '模型路径', '来源记录']];
const summary = { models: 0, animated: 0, previewed: 0, sourceRecords: 0, untaggedPacks: new Set() };
for (const modelPath of modelPaths) {
  const parts = modelPath.slice(modelRoot.length).split('/');
  const filename = parts.pop();
  const author = parts.shift() ?? '';
  const pack = parts[0] ?? '';
  const manifest = manifests.get(modelPath);
  const preview = previews.get(modelPath);
  const modelName = manifest?.model.catalog?.title || manifest?.model.name || preview?.name || filename;
  const stem = filename.replace(/\.glb$/i, '');
  const searchableName = `${modelName} ${stem}`.replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_./-]+|(?<=[a-z])(?=\d)/gi, ' ').toLowerCase();
  const terms = Object.entries(objectTerms).filter(([, pattern]) => pattern.test(searchableName)).map(([term]) => term);
  const tags = tagByPack.get(pack);
  if (pack && !tags) summary.untaggedPacks.add(`${author}/${pack}`);
  const publicRecord = ['LICENSE-SOURCES.json', 'manifest.json', 'NOTICE.md', 'README.md', 'NOTES.txt']
    .map((name) => `${modelRoot}${author}/${name}`).find((path) => publicRecords.has(path));
  const source = manifest?.source || (publicRecord ? `public/${publicRecord}` : '');
  const { json } = decode(readFileSync(resolve(publicRoot, modelPath)));
  const animations = json.animations ?? [];
  lines.push([author || '根目录', pack, modelName, tags?.join(' / '), terms.join(' / '),
    animations.length, animations.map((animation) => animation.name || '未命名').join(' / '),
    preview?.key, modelPath, source]);
  summary.models++;
  if (animations.length) summary.animated++;
  if (preview) summary.previewed++;
  if (source) summary.sourceRecords++;
}

const csv = '\uFEFF' + lines.map((line) => line.map(csvCell).join(',')).join('\n') + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8').replaceAll('\r\n', '\n') !== csv) throw new Error('Model catalog is out of date.');
} else {
  writeFileSync(output, csv);
}
console.log({ ...summary, bytes: statSync(output).size, untaggedPacks: [...summary.untaggedPacks] });
