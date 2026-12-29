import {
  UIScript,
  Input,
  Property,
  State,
  Computed,
  Action,
  Watch,
  Expose,
  UIEvent,
  UIEmitter,
} from '../../../../core/ui-script/index.ts';
import type { PartyCharacter } from '../../../../labs/modules/shared/party-data/partyCharacters.ts';
import type { Attributes } from '../../../../labs/modules/shared/character-definitions/characterDefinitions.ts';
import type { AttributeDefinitions } from '../../../../labs/modules/shared/attribute-definitions/attributeDefinitions.ts';
import { attributeBindings, type AttributePage } from './AttributeFormatter.ts';

export default class PartyAttributes extends UIScript {
  @Input() roster: PartyCharacter[] = [];
  @Input() definitions!: AttributeDefinitions;
  @Input() getAttributes!: (id: string) => Attributes;
  @Property({ label: '默认页签' }) defaultPage: AttributePage = 'general';
  @State() selectedId = '';
  @State() page: AttributePage = 'general';
  @UIEvent() characterChanged = new UIEmitter<string>();
  @UIEvent() pageChanged = new UIEmitter<AttributePage>();

  onMount() {
    this.reset();
  }

  @Watch('roster')
  reconcile() {
    if (!this.roster.some((c) => c.id === this.selectedId)) this.selectedId = this.roster[0]?.id ?? '';
  }
  @Expose()
  reset() {
    this.page = this.defaultPage;
    this.selectedId = this.roster[0]?.id ?? '';
  }

  @Action({ alias: 'select' })
  @Expose()
  selectCharacter(id: string) {
    if (!this.roster.some((c) => c.id === id)) return this.warn('找不到角色 ' + id);
    this.selectedId = id;
    this.characterChanged.emit(id);
  }
  @Expose()
  switchPage(page: AttributePage) {
    if (page !== 'general' && page !== 'combat') return this.warn('未知页签 ' + page);
    this.page = page;
    this.pageChanged.emit(page);
  }
  @Action({ alias: 'general' }) showGeneral() {
    this.switchPage('general');
  }
  @Action({ alias: 'combat' }) showCombat() {
    this.switchPage('combat');
  }

  private get view() {
    return this.ui.oncePerRefresh(
      this,
      () =>
        attributeBindings(this.roster, this.selectedId, this.getAttributes, this.definitions, this.page).bindings,
    );
  }
  @Computed() get characters() {
    return this.view['attributes.characters'];
  }
  @Computed() get character() {
    return this.view['attributes.character'];
  }
  @Computed() get general() {
    return this.view['attributes.general'];
  }
  @Computed() get combat() {
    return this.view['attributes.combat'];
  }
  @Computed() get generalActive() {
    return this.page === 'general';
  }
  @Computed() get combatActive() {
    return this.page === 'combat';
  }
  @Computed() get generalEmpty() {
    return this.generalActive && !this.general.length;
  }
  @Computed() get combatEmpty() {
    return this.combatActive && !this.combat.length;
  }
}
