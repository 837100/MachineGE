const test = require("node:test");
const assert = require("node:assert/strict");
const { validateMember, validateSettings } = require("../dist/shared/validation.js");

const validMember = {
  memberNumber: "0042",
  name: "김회원",
  phone: "010-1234-5678",
  startsOn: "2026-01-01",
  expiresOn: "2026-12-31"
};

test("accepts a zero-padded four-digit member number", () => {
  assert.doesNotThrow(() => validateMember(validMember));
});

test("rejects malformed member numbers and impossible dates", () => {
  assert.throws(() => validateMember({ ...validMember, memberNumber: "42" }), /4자리/);
  assert.throws(() => validateMember({ ...validMember, startsOn: "2026-02-30" }), /시작일/);
  assert.throws(
    () => validateMember({ ...validMember, startsOn: "2026-12-31", expiresOn: "2026-01-01" }),
    /시작일/
  );
});

test("restricts database connections to loopback hosts", () => {
  assert.doesNotThrow(() =>
    validateSettings({
      host: "127.0.0.1",
      port: 5432,
      database: "localcenter",
      user: "localcenter_app",
      password: ""
    })
  );
  assert.throws(
    () =>
      validateSettings({
        host: "192.168.1.25",
        port: 5432,
        database: "localcenter",
        user: "localcenter_app",
        password: ""
      }),
    /이 컴퓨터/
  );
});
