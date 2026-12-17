// Flag uiSurfaceParam (app/utils/uiSurface.js). Run: node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { withUiSurface } from "../app/utils/uiSurface.js";

test("off: parameters are passed through untouched (same object)", () => {
  const params = { icon: "add", format: "svg", source: "editor" };
  assert.equal(withUiSurface(params, false), params);
});

test("on: source becomes source_surface, everything else unchanged", () => {
  const params = { icon: "add", format: "svg", source: "editor", color_mode: "single", search_term: "add" };
  assert.deepEqual(withUiSurface(params, true), { icon: "add", format: "svg", color_mode: "single", search_term: "add", source_surface: "editor" });
  assert.equal(params.source, "editor", "the caller's object isn't modified");
});

test("on: events without source (sponsor events included) are untouched", () => {
  const sponsor = { sponsor: "acme", placement: "icon", ad_id: "acme-1" };
  assert.equal(withUiSurface(sponsor, true), sponsor);
  assert.equal(withUiSurface(undefined, true), undefined);
});

// Every event that sends `source` today, so a new one is a conscious choice.
test("the only `source` values sent by the sites are interface labels", () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (name === "generated" || name === "node_modules" || name === "dist") continue;
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(vue|js|ts)$/.test(name)) files.push(path);
    }
  };
  for (const dir of ["app", "sites/material/app", "sites/lucide/app"]) walk(dir);
  const found = new Set();
  for (const file of files) {
    for (const m of readFileSync(file, "utf8").matchAll(/\bsource:\s*["']([a-z_]+)["']/g)) found.add(m[1]);
  }
  assert.deepEqual([...found].sort(), ["editor", "hero", "icon_page", "toolbar"]);
});
