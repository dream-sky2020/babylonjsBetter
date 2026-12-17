import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { startCombat } from "./index.ts";

test("普通行动和额外行动分别扣除，两者耗尽后才交接行动权", () => {
  const source = readFileSync(new URL("./test-teams.toml", import.meta.url), "utf8");
  const combat = startCombat(parse(source).teams);
  assert.equal(combat.currentTeamId, "player");
  assert.deepEqual(combat.getActionCounts("A"), { normal: 1, extra: 0 });
  combat.grantExtraAction("A");
  combat.grantExtraAction("A");
  combat.endAction("A", "extra");
  assert.deepEqual(combat.getActionCounts("A"), { normal: 1, extra: 1 });
  combat.endAction("A");
  assert.equal(combat.endAction("A", "normal"), false);
  combat.endAction("B");
  combat.endAction("C");
  assert.equal(combat.currentTeamId, "player");
  assert.equal(combat.getRemainingActions("A"), 1);
  combat.endAction("A");
  assert.equal(combat.currentTeamId, "enemy");
  combat.endAction("D");
  combat.endAction("E");
  assert.equal(combat.round, 2);
  assert.equal(combat.actionCount, 7);
  assert.deepEqual(combat.getActionCounts("A"), { normal: 1, extra: 0 });
});

test("队伍整体速度只在回合开始时参与排序，未提供时使用基础速度", () => {
  const source = readFileSync(new URL("./test-teams.toml", import.meta.url), "utf8");
  const { teams } = parse(source);
  const combat = startCombat(teams);
  teams[0].currentRoundSpeed = 0;
  assert.deepEqual(combat.teamOrder, ["player", "enemy"]);
  combat.endTeamTurn();
  combat.endTeamTurn();
  assert.deepEqual(combat.teamOrder, ["enemy", "player"]);
  delete teams[0].currentRoundSpeed;
  combat.nextRound();
  assert.deepEqual(combat.teamOrder, ["player", "enemy"]);
});

test("每回合从角色配置重新分配普通行动和额外行动", () => {
  const { teams } = parse(readFileSync(new URL("./test-teams.toml", import.meta.url), "utf8"));
  for (const team of teams) {
    for (const id of team.characterIds) {
      assert.deepEqual({ ...team.attributes[id].defaultActions }, { normal: 1, extra: 0 });
    }
  }
  teams[0].attributes.A.defaultActions = { normal: 0, extra: 2 };
  const combat = startCombat(teams);
  assert.deepEqual(combat.getActionCounts("A"), { normal: 0, extra: 2 });
  combat.endAction("A", "extra");
  combat.nextRound();
  assert.deepEqual(combat.getActionCounts("A"), { normal: 0, extra: 2 });
});
