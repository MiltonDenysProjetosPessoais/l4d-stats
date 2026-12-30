export const STATS = ["mira", "cover", "comunicacao", "infectado", "nocao"];

export function getPlayerStats(playerName, allVotes) {
  const pVotes = allVotes.filter((vote) => vote.player === playerName);
  if (pVotes.length === 0) {
    return { votesCount: 0, averages: {}, overall: 0 };
  }

  const averages = {};
  for (const stat of STATS) {
    const total = pVotes.reduce((sum, vote) => sum + (vote[stat] || 0), 0);
    averages[stat] = total / pVotes.length;
  }
  const overall = STATS.reduce((sum, stat) => sum + averages[stat], 0) / STATS.length;
  return { votesCount: pVotes.length, averages, overall };
}

export function balanceTeams(selectedPlayers) {
  const sorted = [...selectedPlayers].sort((a, b) => b.overall - a.overall);
  const teamA = [];
  const teamB = [];
  let sumA = 0;
  let sumB = 0;

  for (const player of sorted) {
    if (teamA.length < teamB.length) {
      teamA.push(player);
      sumA += player.overall;
    } else if (teamB.length < teamA.length) {
      teamB.push(player);
      sumB += player.overall;
    } else if (sumA <= sumB) {
      teamA.push(player);
      sumA += player.overall;
    } else {
      teamB.push(player);
      sumB += player.overall;
    }
  }

  let reserva = null;
  if (teamA.length > teamB.length) {
    reserva = teamA.pop();
    sumA -= reserva.overall;
  } else if (teamB.length > teamA.length) {
    reserva = teamB.pop();
    sumB -= reserva.overall;
  }

  return { teamA, teamB, reserva, sumA, sumB };
}
