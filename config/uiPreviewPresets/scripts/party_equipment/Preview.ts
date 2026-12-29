import { UIPreviewScript, Action } from '@/core/ui-script';
import type PartyEquipment from './Controller.ts';
import items from '@/core/combat/test-items.toml?raw';
import attributes from '@/core/combat/test-attributes.toml?raw';
import characters from '@/core/combat/test-characters.toml?raw';
import teams from '@/core/combat/test-teams.toml?raw';
import { parseAttributeDefinitions } from '@/labs/modules/shared/attribute-definitions/attributeDefinitions';
import { parseItemDefinitions } from '@/labs/modules/shared/item-definitions/itemDefinitions';
import { parseCharacterDefinitions } from '@/labs/modules/shared/character-definitions/characterDefinitions';
import { initializeCharacters, readPartyCharacters } from '@/labs/modules/shared/party-data/partyCharacters';
import type { PartyData } from './Controller.ts';

export default class EquipmentPreview extends UIPreviewScript<PartyEquipment> {
  onPrepare() {
    this.restore();
  }
  @Action({ label: '恢复队伍与装备' }) restore() {
    this.provideInputs({
      party: {
        id: 'player',
        名称: '预览队伍',
        sharedInventory: { ironSword: 1, greatSword: 1, powerRing: 2 },
        characters: initializeCharacters(
          readPartyCharacters(teams, 'player'),
          parseCharacterDefinitions(characters),
        ),
      },
      definitions: parseItemDefinitions(items),
      rules: parseAttributeDefinitions(attributes),
      replace: (state: PartyData) => {
        this.target.party = state;
      },
    });
    this.target.reset();
  }
}
