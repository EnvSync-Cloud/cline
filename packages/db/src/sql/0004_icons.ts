export const migration0004 = `
ALTER TABLE docs ADD COLUMN icon text;
ALTER TABLE folders ADD COLUMN icon text;
`;
