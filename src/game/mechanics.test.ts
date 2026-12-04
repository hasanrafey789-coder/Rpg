import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPartyEnergy,
  applyDamageToActiveMember,
  computeDamage,
  createInitialParty,
  groundHeightAt,
  healParty,
  PLAYER_SPAWN,
  resolveElementalReaction,
  SANCTUARY_POS,
  stepPartyCooldowns,
  stepStamina,
  switchPartySlot,
} from './mechanics';

test('groundHeightAt is finite and smooth across spawn and sanctuary', () => {
  const spawnY = groundHeightAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z);
  const sancY = groundHeightAt(SANCTUARY_POS.x, SANCTUARY_POS.z);
  assert.equal(Number.isFinite(spawnY), true);
  assert.equal(Number.isFinite(sancY), true);
  assert.ok(sancY > spawnY, 'Sanctuary terrace should sit slightly higher than spawn clearing');
});

test('elemental reaction resolves Melt (Pyro+Cryo) and Swirl (Anemo+Element)', () => {
  const applyPyro = resolveElementalReaction('pyro', null);
  assert.equal(applyPyro.reaction, 'none');
  assert.equal(applyPyro.newAura, 'pyro');
  assert.equal(applyPyro.multiplier, 1.0);

  const melt = resolveElementalReaction('cryo', applyPyro.newAura);
  assert.equal(melt.reaction, 'melt');
  assert.equal(melt.multiplier, 2.0);
  assert.equal(melt.newAura, null);

  const swirl = resolveElementalReaction('anemo', 'pyro');
  assert.equal(swirl.reaction, 'swirl');
  assert.equal(swirl.multiplier, 1.45);
  assert.ok(swirl.bonusAoERadius > 4);
  assert.equal(swirl.newAura, null);
});

test('computeDamage applies crit and reaction multipliers accurately', () => {
  const normal = computeDamage(100, 1.0, 1.0, false);
  const meltCrit = computeDamage(100, 1.0, 2.0, true);
  assert.equal(normal, 100);
  assert.equal(meltCrit, 310);
  assert.equal(computeDamage(100, 1.0, 2.0, true, true), 0);
});

test('party switching, damage fallback, cooldowns, and energy sharing work cleanly', () => {
  const party = createInitialParty();
  assert.equal(party.length, 3);
  assert.equal(switchPartySlot(party, 1, 2), 2);

  party[0].skillCd = 4.0;
  stepPartyCooldowns(party, 1.5);
  assert.equal(party[0].skillCd, 2.5);

  // Knock out slot 2 -> auto-swaps to slot 1
  const knockOut = applyDamageToActiveMember(party, 2, 5000);
  assert.equal(knockOut.allDefeated, false);
  assert.equal(knockOut.nextSlot, 1);
  assert.equal(switchPartySlot(party, 1, 2), 1);

  // Knock out remaining alive members -> allDefeated = true
  applyDamageToActiveMember(party, 1, 5000);
  const wipe = applyDamageToActiveMember(party, 3, 5000);
  assert.equal(wipe.allDefeated, true);

  // Fresh party energy & heal test
  const fresh = createInitialParty();
  fresh[0].hp = 600;
  const healed = healParty(fresh, 0.25, 1.0);
  assert.equal(healed, 300);
  addPartyEnergy(fresh, 1, 20);
  assert.equal(fresh[0].energy, 50);
  assert.equal(fresh[1].energy, 41);
});

test('stamina drains, delays regen, and recovers cleanly', () => {
  const drained = stepStamina(100, 100, 40, 0, 1.0);
  assert.equal(drained.stamina, 60);
  assert.ok(drained.regenDelayTimer > 0);

  const waiting = stepStamina(drained.stamina, 100, 0, drained.regenDelayTimer, 0.3);
  assert.equal(waiting.stamina, 60);

  const recovered = stepStamina(60, 100, 0, 0, 1.0);
  assert.equal(recovered.stamina, 88);
});
