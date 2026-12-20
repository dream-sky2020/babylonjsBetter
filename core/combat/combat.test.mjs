import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { startCombat } from "./index.ts";

function readToml(file) {
  return parse(readFileSync(new URL(file, import.meta.url), "utf8"));
}

function loadTeams() {
  const { teams } = readToml("./test-teams.toml");
  for (const team of teams) {
    for (const file of team.compositeFiles ?? []) {
      const { composite, attributes, statuses, equipmentSlots } = readToml(file);
      (team.composites ??= []).push(composite);
      team.characterIds.push(...composite.memberIds);
      Object.assign(team.attributes, attributes);
      Object.assign(team.statuses ??= {}, statuses);
      Object.assign(team.equipmentSlots ??= {}, equipmentSlots);
    }
    delete team.compositeFiles;
  }
  return teams;
}

test("普通行动和额外行动分别扣除，两者耗尽后才交接行动权", () => {
  const combat = startCombat(loadTeams());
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
  assert.equal(combat.currentTeamId, "enemy");
  assert.ok(combat.endAction("dragonHead"));
  assert.equal(combat.getRemainingActions("dragonBody"), 1);
  assert.ok(combat.endAction("dragonBody"));
  assert.ok(combat.endAction("dragonTail"));
  assert.equal(combat.round, 2);
  assert.equal(combat.actionCount, 10);
  assert.deepEqual(combat.getActionCounts("A"), { normal: 1, extra: 0 });
});

test("队伍整体速度只在回合开始时参与排序，未提供时使用基础速度", () => {
  const teams = loadTeams();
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
  const teams = loadTeams();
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

test("血肉损失由角色状态保存，战斗不能按状态是否存在判断", () => {
  const { statuses } = readToml("./test-statuses.toml");
  assert.deepEqual(statuses.fleshLoss.fields, ["value"]);
  assert.deepEqual(statuses.baseCritical.fields, ["value"]);
  for (const status of Object.values(statuses)) {
    assert.equal(Object.hasOwn(status, "scope"), false);
  }
  assert.deepEqual(statuses.incapacitated.fields, []);
  for (const team of loadTeams()) {
    for (const id of team.characterIds) {
      assert.equal(team.statuses[id].fleshLoss.value, 0);
      assert.equal(Object.hasOwn(team.attributes[id], "fleshLoss"), false);
      assert.ok(team.attributes[id].combat.fleshLoss);
      assert.equal(Object.hasOwn(team.statuses[id], "incapacitated"), false);
    }
  }
});

test("巨龙只记录成员归属，各部位独立保存血肉损失", () => {
  const teams = loadTeams();
  const enemy = teams.find(team => team.teamId === "enemy");
  const dragon = enemy.composites.find(group => group.id === "dragon");
  assert.deepEqual(dragon.memberIds, ["dragonBody", "dragonHead", "dragonTail"]);
  assert.ok(!enemy.characterIds.includes(dragon.id));
  for (const id of dragon.memberIds) assert.ok(enemy.characterIds.includes(id));
  enemy.statuses.dragonTail.fleshLoss.value = 30;
  assert.equal(enemy.statuses.dragonBody.fleshLoss.value, 0);
  assert.equal(enemy.statuses.dragonHead.fleshLoss.value, 0);
});

test("各角色独立配置装备栏，同类栏位可单独指定", () => {
  const teams = loadTeams();
  for (const team of teams) {
    for (const id of team.characterIds) {
      const slots = team.equipmentSlots[id];
      assert.equal(new Set(slots.map(slot => slot.id)).size, slots.length);
      for (const slot of slots) {
        for (const key of ["canEquip", "canUnequip", "canActivate"]) {
          assert.equal(typeof slot[key], "boolean");
        }
        for (const key of ["search", "steal", "drop", "disarm"]) {
          assert.equal(typeof slot[key].enabled, "boolean");
          assert.ok(Number.isInteger(slot[key].level));
        }
      }
    }
  }
  const { D, dragonHead } = teams[1].equipmentSlots;
  D[0].canActivate = false;
  assert.equal(D[1].canActivate, true);
  assert.equal(dragonHead[0].canUnequip, false);
  assert.equal(dragonHead[0].canActivate, true);
});
