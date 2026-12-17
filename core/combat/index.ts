type ActionCounts = { normal: number; extra: number };

export interface TeamSpeed {
  teamId: string;
  speed: number; // 队伍基础速度
  currentRoundSpeed?: number; // 外部提供的本回合整体速度，未提供时使用基础速度
  // 临时用队内唯一的角色 ID 表示成员。空数组表示无人出战。
  characterIds?: readonly string[];
  attributes?: Record<string, { defaultActions?: Partial<ActionCounts>; [key: string]: unknown }>;
}

function prepareRound(teams: readonly TeamSpeed[]) {
  const actions = new Map<string, Map<string, ActionCounts>>();
  for (const team of teams) {
    if (team.characterIds) {
      const remaining = new Map<string, ActionCounts>();
      for (const id of team.characterIds) {
        // 每回合复制初始次数，消耗和奖励只修改本回合的剩余次数。
        const defaults = team.attributes?.[id]?.defaultActions;
        remaining.set(id, { normal: defaults?.normal ?? 1, extra: defaults?.extra ?? 0 });
      }
      actions.set(team.teamId, remaining);
    }
  }

  // 跳过空队伍。同速时保持外部传入的顺序。
  const order = teams
    .filter(team => team.characterIds?.length !== 0)
    .sort((a, b) => (b.currentRoundSpeed ?? b.speed) - (a.currentRoundSpeed ?? a.speed))
    .map(team => team.teamId);

  return { actions, teamOrder: Object.freeze(order) };
}

export function startCombat(teams: readonly TeamSpeed[] = []) {
  let round = 1;
  let actionCount = 0;
  let currentTeamIndex = 0;
  let { actions, teamOrder } = prepareRound(teams);

  function nextRound(updatedTeams: readonly TeamSpeed[] = teams) {
    teams = updatedTeams;
    ({ actions, teamOrder } = prepareRound(teams));
    currentTeamIndex = 0;
    round++;
  }

  function endTeamTurn(updatedTeams: readonly TeamSpeed[] = teams) {
    if (teamOrder.length === 0) return;
    teams = updatedTeams;
    if (currentTeamIndex + 1 < teamOrder.length) {
      currentTeamIndex++;
    } else {
      nextRound();
    }
  }

  return {
    get currentTeamId(): string | null {
      return teamOrder[currentTeamIndex] ?? null;
    },

    get teamOrder() {
      return teamOrder;
    },

    get round() {
      return round;
    },

    get actionCount() {
      return actionCount;
    },

    getRemainingActions(characterId: string, teamId = teamOrder[currentTeamIndex]) {
      const counts = actions.get(teamId)?.get(characterId);
      return counts ? counts.normal + counts.extra : 0;
    },

    getActionCounts(characterId: string, teamId = teamOrder[currentTeamIndex]) {
      const counts = actions.get(teamId)?.get(characterId);
      return counts ? { ...counts } : undefined;
    },

    // 额外行动在本回合有效，可给当前队伍中已经行动过的角色。
    grantExtraAction(characterId: string) {
      const remaining = actions.get(teamOrder[currentTeamIndex]);
      const count = remaining?.get(characterId);
      if (!count) return false;
      count.extra++;
      return true;
    },

    endAction(characterId?: string, kind?: keyof ActionCounts) {
      const teamId = teamOrder[currentTeamIndex];
      if (teamId === undefined) return false;
      const remaining = actions.get(teamId);

      // 兼容未传角色列表的旧用法，由外部手动结束队伍行动。
      if (!remaining) {
        if (characterId !== undefined || kind !== undefined) return false;
        actionCount++;
        return true;
      }

      if (characterId === undefined) return false;
      const count = remaining.get(characterId);
      if (!count) return false;

      // 未指定行动类型时，先用普通行动，再用额外行动。
      const type = kind ?? (count.normal > 0 ? "normal" : "extra");
      if (count[type] === 0) return false;
      count[type]--;
      actionCount++;

      // 只要还有人能行动，就保留当前队伍的行动权。
      if (![...remaining.values()].some(value => value.normal > 0 || value.extra > 0)) {
        endTeamTurn();
      }
      return true;
    },

    endTeamTurn,
    nextRound,
  };
}

