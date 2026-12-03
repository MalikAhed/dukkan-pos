export function validRetailCheckDigit(value) {
  if (![8, 12, 13, 14].includes(value.length)) return false;
  let sum = 0;
  for (let i = value.length - 1, weight = 1; i >= 0; i--, weight = 4 - weight) {
    sum += Number(value[i]) * weight;
  }
  return sum % 10 === 0;
}

export function expandUpcE(value) {
  if (!/^[01]\d{7}$/.test(value)) return "";
  const [system, a, b, c, d, e, mode, check] = value;
  if (mode <= "2") return system + a + b + mode + "0000" + c + d + e + check;
  if (mode === "3") return system + a + b + c + "00000" + d + e + check;
  if (mode === "4") return system + a + b + c + d + "00000" + e + check;
  return system + a + b + c + d + e + "0000" + mode + check;
}

// ZXing returns the expanded UPC for a UPC-E symbol. Keep the short form for
// catalog entries previously saved by a reader that returned the printed digits.
export function shortUpcE(value) {
  const upc = value.length === 13 && value.startsWith("0") ? value.slice(1) : value;
  if (!/^[01]\d{11}$/.test(upc)) return "";
  const [system, a, b, c, d, e, f, g, h, i, j, check] = upc;
  if (c <= "2" && d + e + f + g === "0000") return system + a + b + h + i + j + c + check;
  if (d + e + f + g + h === "00000") return system + a + b + c + i + j + "3" + check;
  if (e + f + g + h + i === "00000") return system + a + b + c + d + j + "4" + check;
  if (f + g + h + i === "0000" && j >= "5") return system + a + b + c + d + e + j + check;
  return "";
}
