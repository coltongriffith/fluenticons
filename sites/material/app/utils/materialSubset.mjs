const STYLES = ["Outlined", "Rounded", "Sharp"];
export function parseNames(input) {
  return [...new Set(String(input).trim().split(/[\s,]+/).filter(Boolean))].sort();
}

export function buildSubset(input, style, variableFill, catalog) {
  if (!STYLES.includes(style)) throw new Error("Choose Outlined, Rounded, or Sharp.");
  const names = parseNames(input);
  if (!names.length) throw new Error("Choose at least one icon.");
  if (names.length > 50) throw new Error("Use up to 50 icon names for this tool.");
  const invalid = names.filter((name) => !/^[a-z0-9_]+$/.test(name) || !catalog.has(name));
  if (invalid.length) throw new Error(`Unrecognized icon names: ${invalid.map((n) => n.slice(0, 60)).join(", ")}. Check the spelling using icon search.`);
  const family = "Material+Symbols+" + style + (variableFill ? ":FILL@0..1" : "");
  const url = `https://fonts.googleapis.com/css2?family=${family}&icon_names=${names.map(encodeURIComponent).join(",")}&display=block`;
  if (url.length > 1800) throw new Error("This selection produces a very long URL. Choose fewer icons.");
  const cls = "material-symbols-" + style.toLowerCase();
  const html = `<link rel="stylesheet" href="${url.replaceAll("&", "&amp;")}" />\n<span class="${cls}" aria-hidden="true">${names[0]}</span>`;
  const css = `.${cls} {\n  font-size: 24px;\n  color: currentColor;\n${variableFill ? '  font-variation-settings: "FILL" 0;\n' : ""}}${variableFill ? `\n.${cls}.is-selected {\n  font-variation-settings: "FILL" 1;\n}` : ""}`;
  return { names, count: names.length, style, url, html, css };
}
