import { describe, expect, it } from "vitest";
import { parseBirthdays } from "../data/birthdays";

describe("birthday import", () => {
  it("reads contacts", () => {
    const vcf = "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Sara Ahmadi\r\nBDAY:1998-05-17\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:No Year\r\nBDAY:--0703\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:No Birthday\r\nEND:VCARD\r\n";
    expect(parseBirthdays(vcf)).toEqual([
      { name: "Sara Ahmadi", year: 1998, month: 5, day: 17 },
      { name: "No Year", year: null, month: 7, day: 3 },
    ]);
  });
  it("reads yearly calendar events", () => {
    const ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Ali's birthday\nDTSTART;VALUE=DATE:20000211\nRRULE:FREQ=YEARLY\nEND:VEVENT\nBEGIN:VEVENT\nSUMMARY:Dentist\nDTSTART:20270110T090000\nEND:VEVENT\nEND:VCALENDAR";
    expect(parseBirthdays(ics)).toEqual([{ name: "Ali", year: 2000, month: 2, day: 11 }]);
  });
});
