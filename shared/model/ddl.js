// ---------------------------------------------------------------------------
// Model spec → SQL DDL (PostgreSQL dialect). The model spec is the one
// description of a schema the Data Modeling track uses everywhere: flaw
// drills render it as table cards and as DDL, and the designer (phase 2)
// will edit it.
//
//   { tables: [{ name, note?, unique?: [[col…]], columns: [{ name, type, pk?, nullable?, unique?, ref?: 'table.column' }] }] }
//
// relationsToModel() turns a canvas answer ({ relations: [{ name, attrs, key, unique }] })
// into this shape: a column that is (part of) another table's key becomes a
// foreign key to it.
// ---------------------------------------------------------------------------

const ident = (name) => (/^[a-z_][a-z0-9_]*$/.test(name) ? name : `"${String(name).replace(/"/g, '""')}"`);

export function tableDDL(t) {
  const pk = t.columns.filter((c) => c.pk).map((c) => ident(c.name));
  const lines = t.columns.map((c) => {
    const parts = [`  ${ident(c.name)}`, c.type || 'text'];
    if (!c.nullable && !c.pk) parts.push('NOT NULL');
    if (c.unique) parts.push('UNIQUE');
    if (c.ref) {
      const [rt, rc] = c.ref.split('.');
      parts.push(`REFERENCES ${ident(rt)} (${ident(rc)})`);
    }
    return parts.join(' ');
  });
  if (pk.length) lines.push(`  PRIMARY KEY (${pk.join(', ')})`);
  for (const u of t.unique || []) if (u.length) lines.push(`  UNIQUE (${u.map(ident).join(', ')})`);
  for (const fk of t.foreignKeys || []) lines.push(`  FOREIGN KEY (${fk.cols.map(ident).join(', ')}) REFERENCES ${ident(fk.table)} (${fk.cols.map(ident).join(', ')})`);
  const note = t.note ? `-- ${t.note}\n` : '';
  return `${note}CREATE TABLE ${ident(t.name)} (\n${lines.join(',\n')}\n);`;
}

export const toDDL = (model) => (model?.tables || []).map(tableDDL).join('\n\n');

// Canvas relations → model spec. Composite foreign keys are emitted as table
// constraints; single-column ones inline.
export function relationsToModel(relations = [], types = {}) {
  const rs = relations.filter((r) => r?.attrs?.length);
  return {
    tables: rs.map((r) => {
      const fks = rs.filter((p) => p !== r && p.key?.length && p.key.every((k) => r.attrs.includes(k)));
      const single = Object.fromEntries(fks.filter((p) => p.key.length === 1).map((p) => [p.key[0], `${p.name}.${p.key[0]}`]));
      return {
        name: r.name || 'unnamed',
        columns: r.attrs.map((a) => ({
          name: a, type: types[a] || 'text',
          ...((r.key || []).includes(a) ? { pk: true } : {}),
          ...(single[a] ? { ref: single[a] } : {}),
        })),
        unique: (r.unique || []).filter((u) => u.length),
        foreignKeys: fks.filter((p) => p.key.length > 1).map((p) => ({ table: p.name, cols: p.key })),
      };
    }),
  };
}
