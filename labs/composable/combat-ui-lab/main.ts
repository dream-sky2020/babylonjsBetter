import { attributeDefinitionsLabModule } from '@/labs/modules/shared/attribute-definitions/attributeDefinitions.labModule';
import { ITEM_DEFINITIONS, itemDefinitionsLabModule } from '@/labs/modules/shared/item-definitions/itemDefinitions.labModule';
import { CHARACTER_DEFINITIONS, characterDefinitionsLabModule } from '@/labs/modules/shared/character-definitions/characterDefinitions.labModule';
import { createLab } from '@/labs/kit';
import { uiRuntimeLabModule } from '@/labs/modules/shared/ui-runtime/uiRuntime.labModule';
import { createPartyDataLabModule } from '@/labs/modules/shared/party-data/partyData.labModule';
import { PLAYER_TEAM_ID } from '@/labs/modules/shared/party-data/partyData.memory';
import { readPartyTeam } from '@/labs/modules/shared/party-data/partyCharacters';
import { partyAttributesLabModule } from '@/labs/modules/shared/party-attributes/partyAttributes.labModule';
import { partyEquipmentLabModule } from '@/labs/modules/shared/party-equipment/partyEquipment.labModule';
import teamsSource from '@/core/combat/test-teams.toml?raw';
import { partyInventoryLabModule } from '@/labs/modules/shared/party-inventory/partyInventory.labModule';
import { otherPartyDataLabModule } from '@/labs/modules/combat/other-party-data/otherPartyData.labModule';
import { turnManagerLabModule } from '@/labs/modules/combat/turn-manager/turnManager.labModule';
import '@/labs/kit/styles.css';

const { characters, sharedInventory } = readPartyTeam(teamsSource, PLAYER_TEAM_ID);
if (characters[0]?.equipmentSlots.some(slot => slot.id === 'ring01' && slot.type === 'ring')) {
  characters[0].equipment = { ring01: 'powerRing' };
}
const partyDataLabModule = createPartyDataLabModule(characters, sharedInventory, {
  characters: CHARACTER_DEFINITIONS, items: ITEM_DEFINITIONS,
});
const root = document.querySelector('#root');
if (!(root instanceof HTMLElement)) throw new Error('缺少 Lab 根节点 #root。');
const host = await createLab({
  root, labId: 'combat-ui-lab', title: '战斗 UI Lab', badge: '战斗 UI',
  description: '查看玩家队伍共享仓库和队伍数据，手动推进战斗回合。',
  objectTransforms: false,
  modules: ['attribute-definitions', 'character-definitions', 'party-data', 'other-party-data', 'turn-manager', 'item-definitions', 'party-inventory', 'party-equipment', 'party-attributes'],
  catalog: {
    [attributeDefinitionsLabModule.id]: attributeDefinitionsLabModule,
    [characterDefinitionsLabModule.id]: characterDefinitionsLabModule,
    [partyAttributesLabModule.id]: partyAttributesLabModule,
    [partyEquipmentLabModule.id]: partyEquipmentLabModule,
    [itemDefinitionsLabModule.id]: itemDefinitionsLabModule,
    [partyDataLabModule.id]: partyDataLabModule,
    [partyInventoryLabModule.id]: partyInventoryLabModule,
    [otherPartyDataLabModule.id]: otherPartyDataLabModule,
    [uiRuntimeLabModule.id]: uiRuntimeLabModule,
    [turnManagerLabModule.id]: turnManagerLabModule,
  },
});
window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
