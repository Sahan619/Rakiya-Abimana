import assert from "node:assert/strict";
import { test } from "node:test";
import { maskNic, parseAndValidateNic } from "./nic.service";

test("TC-11: masks old-format Sri Lankan NIC numbers consistently", () => {
  assert.equal(maskNic("991234567V"), "*******67V");
  assert.equal(maskNic(" 991234567x "), "*******67X");
});

test("TC-11: masks new-format 12-digit Sri Lankan NIC numbers consistently", () => {
  assert.equal(maskNic("199912345678"), "*********678");
  assert.equal(maskNic("200012345678"), "*********678");
});

test("TC-11: handles empty and short values safely without throwing", () => {
  assert.equal(maskNic(""), "");
  assert.equal(maskNic(null), "");
  assert.equal(maskNic("12"), "**");
  assert.equal(maskNic("123"), "***");
});

test("preserves existing NIC format and DOB matching validation", () => {
  const validOld = parseAndValidateNic("920841234V", new Date("1992-03-24T00:00:00.000Z"));
  assert.equal(validOld.isValidFormat, true);
  assert.equal(validOld.format, "OLD");
  assert.equal(validOld.dobMatch, true);

  const validNew = parseAndValidateNic("199912345678", new Date("1999-05-03T00:00:00.000Z"));
  assert.equal(validNew.isValidFormat, true);
  assert.equal(validNew.format, "NEW");
});
