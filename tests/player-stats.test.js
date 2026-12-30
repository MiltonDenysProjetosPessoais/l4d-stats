import { strict as assert } from "node:assert";
import test from "node:test";
import { balanceTeams, getPlayerStats } from "../src/player-stats.js";

test("retorna estatísticas vazias para jogador sem avaliações", () => {
  assert.deepEqual(getPlayerStats("Ana", [{ player: "Bia", mira: 5 }]), {
    votesCount: 0,
    averages: {},
    overall: 0,
  });
});

test("calcula médias e overall usando apenas os votos do jogador", () => {
  const votes = [
    { player: "Ana", mira: 5, cover: 4, comunicacao: 3, infectado: 2, nocao: 1 },
    { player: "Ana", mira: 3, cover: 2, comunicacao: 1, infectado: 4, nocao: 5 },
    { player: "Bia", mira: 0, cover: 0, comunicacao: 0, infectado: 0, nocao: 0 },
  ];
  assert.deepEqual(getPlayerStats("Ana", votes), {
    votesCount: 2,
    averages: { mira: 4, cover: 3, comunicacao: 2, infectado: 3, nocao: 3 },
    overall: 3,
  });
});

test("considera atributos ausentes como zero", () => {
  const stats = getPlayerStats("Ana", [{ player: "Ana", mira: 5 }]);
  assert.equal(stats.votesCount, 1);
  assert.equal(stats.averages.cover, 0);
  assert.equal(stats.overall, 1);
});

test("não altera a seleção e distribui jogadores entre times iguais", () => {
  const players = [1, 5, 3, 4, 2].map((overall) => ({ name: `p${overall}`, overall }));
  const original = [...players];
  const result = balanceTeams(players);
  assert.deepEqual(players, original);
  assert.deepEqual(result.teamA.map((player) => player.name), ["p5", "p2"]);
  assert.deepEqual(result.teamB.map((player) => player.name), ["p4", "p3"]);
  assert.equal(result.sumA, 7);
  assert.equal(result.sumB, 7);
  assert.equal(result.reserva.name, "p1");
});

test("mantém os times e a reserva consistentes para seleção vazia e um jogador", () => {
  assert.deepEqual(balanceTeams([]), { teamA: [], teamB: [], reserva: null, sumA: 0, sumB: 0 });
  const player = { name: "Ana", overall: 4 };
  assert.deepEqual(balanceTeams([player]), { teamA: [], teamB: [], reserva: player, sumA: 0, sumB: 0 });
});

test("mantém todos os jogadores em times iguais quando a quantidade é par", () => {
  const players = [4, 3, 2, 1].map((overall, id) => ({ id, overall }));
  const result = balanceTeams(players);
  assert.equal(result.teamA.length, 2);
  assert.equal(result.teamB.length, 2);
  assert.equal(result.reserva, null);
  assert.deepEqual([...result.teamA, ...result.teamB].map((player) => player.id).sort(), [0, 1, 2, 3]);
  assert.equal(result.sumA, result.teamA.reduce((sum, player) => sum + player.overall, 0));
  assert.equal(result.sumB, result.teamB.reduce((sum, player) => sum + player.overall, 0));
});
