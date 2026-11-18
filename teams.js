export const TEAMS = [
  { id: 'red', name: 'Crimson FC', short: 'CRIMSON', primary: '#ef4d4d', secondary: '#fff3e9', keeper: '#f5c34d', kitStyle: 'solid', formation: '4-4-2', rating: 82, attack: 84, defense: 80 },
  { id: 'yellow', name: 'Golden United', short: 'GOLDEN', primary: '#f6c445', secondary: '#253044', keeper: '#56c9bd', kitStyle: 'stripes', formation: '4-3-3', rating: 78, attack: 80, defense: 76 },
  { id: 'green', name: 'Emerald City', short: 'EMERALD', primary: '#39b980', secondary: '#eafff3', keeper: '#ef718b', kitStyle: 'hoops', formation: '3-5-2', rating: 84, attack: 83, defense: 85 },
  { id: 'purple', name: 'Violet Rovers', short: 'VIOLET', primary: '#a779e8', secondary: '#fff', keeper: '#e4a449', kitStyle: 'solid', formation: '3-4-3', rating: 80, attack: 85, defense: 75 },
  { id: 'white', name: 'Whitecaps', short: 'WHITECAPS', primary: '#f4f4ed', secondary: '#546779', keeper: '#fa7886', kitStyle: 'stripes', formation: '4-2-3-1', rating: 79, attack: 77, defense: 81 },
];

export const FORMATIONS = {
  '4-4-2': [4, 4, 2],
  '4-3-3': [4, 3, 3],
  '3-3-4': [3, 3, 4],
  '3-5-2': [3, 5, 2],
  '4-2-3-1': [4, 2, 3, 1],
  '3-4-3': [3, 4, 3],
};

export const TURFS = {
  classic: { name: 'Emerald Park', dark: '#14552f', light: '#1b6338', stripe: '#246d40' },
  bright: { name: 'Sunrise Field', dark: '#75b934', light: '#81c43c', stripe: '#91d24b' },
};

export function getTeam(id) {
  return TEAMS.find((team) => team.id === id) || TEAMS[0];
}

export function formationAnchors(formation, direction, width, height) {
  const lines = Array.isArray(formation) ? formation : FORMATIONS[formation] || FORMATIONS['4-4-2'];
  const anchors = [];
  const attackSign = direction === 1 ? 1 : -1;
  for (let line = 0; line < lines.length; line += 1) {
    const count = lines[line];
    const depth = 0.18 + (line / Math.max(1, lines.length - 1)) * 0.58;
    for (let slot = 0; slot < count; slot += 1) {
      const lane = (slot + 1) / (count + 1);
      anchors.push({
        x: width * (direction === 1 ? depth : 1 - depth),
        y: height * (0.12 + lane * 0.76),
        attackSign,
        line,
        slot,
      });
    }
  }
  return anchors;
}

export function createTeamPlayers(team, side, formation, count, field) {
  const direction = side === 0 ? 1 : -1;
  const anchors = formationAnchors(formation, direction, field.width, field.height);
  const players = [{
    side, number: 1, role: 'GK', x: direction === 1 ? 77 : field.width - 77,
    y: field.height / 2, homeX: direction === 1 ? 77 : field.width - 77,
    homeY: field.height / 2, speed: 0, stamina: 1, facing: direction === 1 ? 0 : Math.PI,
    team, selected: false, cooldown: 0, action: '', actionTime: 0, keeper: true,
  }];
  const outfieldCount = Math.max(1, count - 1);
  for (let i = 0; i < outfieldCount; i += 1) {
    const anchor = anchors[i % anchors.length];
    const x = anchor.x;
    players.push({
      side, number: i + 2, role: 'field', x, y: anchor.y,
      homeX: x, homeY: anchor.y, speed: 0, stamina: 1,
      facing: direction === 1 ? 0 : Math.PI, team, selected: false,
      cooldown: 0, action: '', actionTime: 0, keeper: false,
    });
  }
  return players;
}
