const HAMMING_ROWS = [
  [1, 0, 0, 0, 0],
  [1, 0, 1, 1, 1],
  [0, 1, 0, 0, 1],
  [0, 1, 1, 1, 0],
];

export function drawArucoMarker(canvas, id, cellSize = 20) {
  const size = 7;
  canvas.width = size * cellSize;
  canvas.height = size * cellSize;

  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000000";
  context.fillRect(0, 0, canvas.width, canvas.height);

  const bits = idToBits(id);

  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      context.fillStyle = bits[row][col] === 1 ? "#ffffff" : "#000000";
      context.fillRect((col + 1) * cellSize, (row + 1) * cellSize, cellSize, cellSize);
    }
  }
}

function idToBits(id) {
  if (!Number.isInteger(id) || id < 0 || id > 1023) {
    throw new Error("纸卡 ID 必须是 0 到 1023 之间的整数。");
  }

  const bits = [];

  for (let row = 4; row >= 0; row -= 1) {
    const pair = (id >> (row * 2)) & 3;
    bits.push(HAMMING_ROWS[pair]);
  }

  return bits;
}
